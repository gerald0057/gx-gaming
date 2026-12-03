#!/usr/bin/env python3
"""Validate editable sources, then fresh GLB imports; never save either asset.

Run directly with Python, or with:
  blender --background --factory-startup --python-exit-code 1 --python check_models.py
Dimensions are measured from evaluated mesh vertices below the named model root.
"""

import json
import math
import os
from pathlib import Path
import re
import shutil
import struct
import subprocess
import sys


REPO = Path(__file__).resolve().parents[2]
ASSETS = (
    ("GX_Mouse", "art/blender/gx-mouse.blend", "web/public/models/gx-mouse/gx-mouse.glb", 0.124),
    (
        "GX_MK",
        "art/blender/gx-mk.blend",
        "web/public/models/gx-mk/gx-mk.glb",
        0.360,
    ),
)
DISPLAY_NAMES = {"GX_Mouse": "GX Mouse", "GX_MK": "GX MK"}
MOUSE_CONTROLS = {"left", "right", "middle", "back", "forward"}
TKL_CONTROLS = {
    "Escape", "PrintScreen", "ScrollLock", "Pause",
    "Backquote", "Minus", "Equal", "Backspace",
    "Tab", "BracketLeft", "BracketRight", "Backslash",
    "CapsLock", "Semicolon", "Quote", "Enter",
    "ShiftLeft", "Comma", "Period", "Slash", "ShiftRight",
    "ControlLeft", "MetaLeft", "AltLeft", "Space",
    "AltRight", "MetaRight", "ContextMenu", "ControlRight",
    "Insert", "Home", "PageUp", "Delete", "End", "PageDown",
    "ArrowLeft", "ArrowDown", "ArrowRight", "ArrowUp",
    *(f"F{number}" for number in range(1, 13)),
    *(f"Digit{number}" for number in range(10)),
    *(f"Key{letter}" for letter in "ABCDEFGHIJKLMNOPQRSTUVWXYZ"),
}
STAGE_NAME = re.compile(r"(?:^|[_. -])(stage|floor|ground|table|backdrop|pedestal)(?:$|[_. -])", re.I)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def subtree(root):
    return [root, *root.children_recursive]


def check_glb(path, root_name):
    """Inspect the actual container as well as importing it with Blender below."""
    data = path.read_bytes()
    require(len(data) >= 20, "truncated GLB header")
    magic, version, length = struct.unpack_from("<4sII", data)
    require(magic == b"glTF" and version == 2 and length == len(data), "invalid GLB v2 header/length")
    offset = 12
    document = None
    binary_chunks = 0
    while offset < len(data):
        require(offset + 8 <= len(data), "truncated GLB chunk header")
        size, kind = struct.unpack_from("<II", data, offset)
        offset += 8
        require(size % 4 == 0 and offset + size <= len(data), "invalid GLB chunk length")
        if kind == 0x4E4F534A:
            require(document is None and offset == 20, "GLB must start with one JSON chunk")
            document = json.loads(data[offset:offset + size].decode("utf-8"))
        elif kind == 0x004E4942:
            binary_chunks += 1
            require(document is not None and binary_chunks == 1, "invalid GLB BIN chunk order/count")
        else:
            raise ValueError(f"unexpected GLB chunk type {kind:#x}")
        offset += size
    require(document is not None, "missing GLB JSON")
    for field in ("buffers", "images"):
        for item in document.get(field, []):
            uri = item.get("uri")
            require(uri is None or uri.startswith("data:"), f"external {field} resource: {uri}")
    require(not document.get("cameras"), "GLB exports cameras")
    require("KHR_lights_punctual" not in document.get("extensions", {}), "GLB exports stage lights")
    nodes = document.get("nodes", [])
    for node in nodes:
        require("camera" not in node, "GLB exports a camera node")
        require("KHR_lights_punctual" not in node.get("extensions", {}), "GLB exports a light node")
        require(not STAGE_NAME.search(node.get("name", "")), f"GLB exports stage mesh: {node.get('name')}")
    scenes = document.get("scenes", [])
    require(len(scenes) == 1, f"expected one GLB scene, found {len(scenes)}")
    roots = scenes[0].get("nodes", [])
    require(len(roots) == 1 and nodes[roots[0]].get("name") == root_name,
            f"GLB scene must contain only the model root {root_name}")
    require(nodes[roots[0]].get("extras", {}).get("displayName") == DISPLAY_NAMES[root_name],
            f"GLB root displayName must be {DISPLAY_NAMES[root_name]!r}")


def emissive(material):
    if not material or not material.node_tree:
        return False
    # Only inspect shaders connected to the active material output.
    pending = [node for node in material.node_tree.nodes
               if node.type == "OUTPUT_MATERIAL" and node.is_active_output]
    visited = set()
    while pending:
        node = pending.pop()
        if node in visited:
            continue
        visited.add(node)
        if node.type in {"BSDF_PRINCIPLED", "EMISSION"}:
            color = node.inputs.get("Emission Color" if node.type == "BSDF_PRINCIPLED" else "Color")
            strength = node.inputs.get("Emission Strength" if node.type == "BSDF_PRINCIPLED" else "Strength")
            if color and strength:
                has_color = color.is_linked or max(color.default_value[:3]) > 0
                has_strength = strength.is_linked or strength.default_value > 0
                if has_color and has_strength:
                    return True
        pending.extend(link.from_node for socket in node.inputs for link in socket.links)
    return False


def check_movement(bpy, control):
    """A translated key/pivot must carry its own mesh and all child meshes."""
    from mathutils import Vector

    meshes = [obj for obj in subtree(control) if obj.type == "MESH" and obj.data.vertices]
    require(meshes, f"control {control.name} has no geometry or child geometry")
    before = [(obj, obj.matrix_world @ obj.data.vertices[0].co) for obj in meshes]
    basis = control.matrix_basis.copy()
    origin = control.matrix_world.translation.copy()
    try:
        control.location += Vector((0, 0, 0.001))
        bpy.context.view_layer.update()
        delta = control.matrix_world.translation - origin
        require(delta.length > 1e-7, f"control {control.name} cannot move")
        for obj, point in before:
            moved = obj.matrix_world @ obj.data.vertices[0].co
            require((moved - point - delta).length < 1e-6,
                    f"child geometry {obj.name} does not follow control {control.name}")
    finally:
        control.matrix_basis = basis
        bpy.context.view_layer.update()


def mesh_tree(bpy, obj):
    from mathutils.bvhtree import BVHTree

    evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = evaluated.to_mesh()
    try:
        mesh.calc_loop_triangles()
        vertices = [evaluated.matrix_world @ vertex.co for vertex in mesh.vertices]
        triangles = [tuple(face.vertices) for face in mesh.loop_triangles]
        require(triangles, f"collision mesh has no triangles: {obj.name}")
        return BVHTree.FromPolygons(vertices, triangles, all_triangles=True, epsilon=0.0)
    finally:
        evaluated.to_mesh_clear()


def check_mouse_clearance(bpy, root, controls):
    """Sample both complete hinge strokes against actual evaluated world triangles.

    AABB proximity alone cannot catch the old shadow defect: the fixed liner was
    physically crossing the caps. Test exact triangle intersections at 5% stroke
    intervals, individually and together, including rest and both full presses.
    """
    from mathutils import Matrix

    objects = subtree(root)
    scene = bpy.context.scene
    frame, subframe = scene.frame_current, scene.frame_subframe
    original_basis = {obj: obj.matrix_basis.copy() for obj in objects}
    animations = [(obj.animation_data, obj.animation_data.action,
                   obj.animation_data.action_slot, obj.animation_data.use_nla)
                  for obj in objects if obj.animation_data]
    left, right = controls["left"], controls["right"]
    for control in (left, right):
        angle = control.get("pressAngleDeg", 0)
        require(math.isfinite(angle) and angle < 0, f"missing downward stroke on {control.name}")
    required_fixed = {"Upper chassis and recessed wheel well", "Lower housing"}
    require(required_fixed <= {obj.name for obj in objects if obj.type == "MESH"},
            "missing fixed liner/housing geometry for the clearance regression")
    try:
        scene.frame_set(1)
        # GLB imports can use quaternion actions/NLA. Disable evaluation while
        # posing matrix_basis, rather than writing an ignored rotation_euler.
        for animation, _, _, _ in animations:
            animation.action = None
            animation.use_nla = False
        rest = {obj: obj.matrix_basis.copy() for obj in (left, right)}
        moving = {identifier: [obj for obj in subtree(controls[identifier]) if obj.type == "MESH"]
                  for identifier in ("left", "right")}
        moving_set = set(moving["left"] + moving["right"])
        fixed = {obj: mesh_tree(bpy, obj) for obj in objects
                 if obj.type == "MESH" and obj not in moving_set}
        require(all(moving.values()) and fixed, "missing moving or fixed collision geometry")
        rest_points = {obj: [obj.matrix_world @ vertex.co for vertex in obj.data.vertices]
                       for obj in moving_set}
        max_travel = {"left": 0.0, "right": 0.0}
        for pressed in (("left",), ("right",), ("left", "right")):
            for step in range(21):
                fraction = step / 20
                for identifier in ("left", "right"):
                    control = controls[identifier]
                    angle = math.radians(control["pressAngleDeg"]) * fraction if identifier in pressed else 0
                    control.matrix_basis = rest[control] @ Matrix.Rotation(angle, 4, "X")
                bpy.context.view_layer.update()
                dynamic = {obj: mesh_tree(bpy, obj) for obj in moving_set}
                for identifier in pressed:
                    for obj in moving[identifier]:
                        for other, tree in {**fixed, **dynamic}.items():
                            if other in moving[identifier]:
                                continue
                            overlaps = dynamic[obj].overlap(tree)
                            require(not overlaps,
                                    f"{identifier} button intersects {other.name!r}: {len(overlaps)} triangle pairs, "
                                    f"pressed={'+'.join(pressed)}, stroke={fraction:.0%}")
                        if step == 20:
                            displacement = max(((obj.matrix_world @ vertex.co) - point).length
                                               for vertex, point in zip(obj.data.vertices, rest_points[obj]))
                            max_travel[identifier] = max(max_travel[identifier], displacement)
        require(all(distance >= 0.0005 for distance in max_travel.values()),
                f"full press did not move actual cap geometry at least 0.5 mm: {max_travel}")
        return {"poses": 63, "stroke_steps": 21,
                "max_vertex_travel_mm": {key: round(value * 1000, 3) for key, value in max_travel.items()}}
    finally:
        for obj, basis in original_basis.items():
            obj.matrix_basis = basis
        for animation, action, slot, use_nla in animations:
            animation.action = action
            if slot is not None:
                animation.action_slot = slot
            animation.use_nla = use_nla
        scene.frame_set(frame, subframe=subframe)
        bpy.context.view_layer.update()


def check_mouse_timeline(bpy, root, controls):
    """Play the authored clip as loaded; manual poses cannot expose importer overshoot."""
    scene = bpy.context.scene
    frame, subframe = scene.frame_current, scene.frame_subframe
    buttons = [controls[key] for key in ("left", "right")]
    tolerance_deg = 0.02
    try:
        scene.frame_set(0)
        rest = {button: button.matrix_basis.inverted() for button in buttons}
        lowest = {button: 0.0 for button in buttons}
        obstacles = [mesh_tree(bpy, obj) for obj in subtree(root) if obj.name in
                     {"Upper chassis and recessed wheel well", "Lower housing", "Sculpted palm shell"}]
        for sample in range(98):  # includes the lead-in and the loop's closing key
            scene.frame_set(sample)
            for button in buttons:
                delta = rest[button] @ button.matrix_basis
                angle = math.degrees(math.atan2(delta[2][1], delta[1][1]))
                require(button["pressAngleDeg"] - tolerance_deg <= angle <= tolerance_deg,
                        f"{button.name} animation exceeds stroke at frame {sample}: {angle:.3f} degrees")
                lowest[button] = min(lowest[button], angle)
                mesh = mesh_tree(bpy, button)
                require(all(not mesh.overlap(other) for other in obstacles),
                        f"{button.name} animation intersects housing at frame {sample}")
                if sample == 97:
                    require(abs(angle) <= tolerance_deg, f"{button.name} animation did not return to rest")
        for button in buttons:
            require(abs(lowest[button] - button["pressAngleDeg"]) <= tolerance_deg,
                    f"{button.name} animation did not reach its declared stroke")
        return 98
    finally:
        scene.frame_set(frame, subframe=subframe)


def check_scene(bpy, root_name, expected_length, imported):
    root = bpy.data.objects.get(root_name)
    require(root is not None, f"missing root {root_name}")
    require(root.parent is None, f"{root_name} is not a top-level model root")
    require(root.get("displayName") == DISPLAY_NAMES[root_name],
            f"root displayName must be {DISPLAY_NAMES[root_name]!r}")
    objects = subtree(root)
    require(math.isclose(bpy.context.scene.unit_settings.scale_length, 1.0),
            "scene units must use metres (scale_length=1)")
    for obj in objects:
        require(obj.type not in {"CAMERA", "LIGHT"}, f"model root contains camera/light {obj.name}")
        require(not STAGE_NAME.search(obj.name), f"model root contains stage object {obj.name}")
        require(all(math.isfinite(value) for row in obj.matrix_world for value in row),
                f"nonfinite object transform: {obj.name}")
    if imported:
        require(all(obj in objects for obj in bpy.context.scene.objects), "GLB contains objects outside model root")

    minimum = [math.inf] * 3
    maximum = [-math.inf] * 3
    triangles = 0
    mesh_count = 0
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for obj in objects:
        if obj.type != "MESH":
            continue
        evaluated = obj.evaluated_get(depsgraph)
        mesh = evaluated.to_mesh()
        try:
            require(mesh is not None and len(mesh.vertices) > 0 and len(mesh.polygons) > 0,
                    f"empty or non-surface mesh {obj.name}")
            mesh_count += 1
            mesh.calc_loop_triangles()
            triangles += len(mesh.loop_triangles)
            for vertex in mesh.vertices:
                point = evaluated.matrix_world @ vertex.co
                require(all(math.isfinite(value) and abs(value) < 10 for value in (*vertex.co, *point)),
                        f"nonfinite or excessive model coordinates: {obj.name}")
                for axis in range(3):
                    minimum[axis] = min(minimum[axis], point[axis])
                    maximum[axis] = max(maximum[axis], point[axis])
        finally:
            evaluated.to_mesh_clear()
    require(mesh_count > 0, "model root has no meshes")
    dimensions = [high - low for low, high in zip(minimum, maximum)]
    require(all(size > 0.001 for size in dimensions), f"collapsed model bounds: {dimensions}")
    require(math.isclose(max(dimensions), expected_length, rel_tol=0.10),
            f"model bounds {[round(size * 1000, 2) for size in dimensions]} mm; "
            f"expected longest dimension about {expected_length * 1000:g} mm (±10%)")

    controls = {}
    for obj in objects:
        if "controlId" not in obj:
            continue
        identifier = obj["controlId"]
        require(isinstance(identifier, str) and identifier, f"invalid controlId on {obj.name}")
        identifier = "ContextMenu" if identifier == "Menu" else identifier
        require(identifier not in controls, f"duplicate controlId {identifier}")
        controls[identifier] = obj
        ancestor = obj.parent
        while ancestor is not None:
            require("controlId" not in ancestor, f"control {identifier} is nested in another control")
            ancestor = ancestor.parent
    expected = MOUSE_CONTROLS if root_name == "GX_Mouse" else TKL_CONTROLS
    require(set(controls) == expected,
            f"controlId mismatch: missing={sorted(expected - controls.keys())}, "
            f"unexpected={sorted(controls.keys() - expected)}; count={len(controls)}")
    for control in controls.values():
        check_movement(bpy, control)
    clearance = check_mouse_clearance(bpy, root, controls) if root_name == "GX_Mouse" else None
    if clearance:
        clearance["animation_frames"] = check_mouse_timeline(bpy, root, controls)

    zones = [obj for obj in objects if "lightZone" in obj]
    require(zones, "missing lightZone node")
    for zone in zones:
        require(isinstance(zone["lightZone"], (str, int)) and str(zone["lightZone"]) != "",
                f"invalid lightZone on {zone.name}")
        require(any(emissive(obj.material_slots[index].material)
                    for obj in subtree(zone) if obj.type == "MESH"
                    for index in {face.material_index for face in obj.data.polygons}
                    if index < len(obj.material_slots)),
                f"lightZone {zone.name} has no emissive geometry")
    return {"root": root_name, "bounds_mm": [round(size * 1000, 2) for size in dimensions],
            "meshes": mesh_count, "triangles": triangles, "controls": len(controls),
            "light_zone_nodes": len(zones), "light_zone_ids": len({str(zone["lightZone"]) for zone in zones}),
            **({"button_clearance": clearance} if clearance else {})}


def main():
    missing = [REPO / relative for _, blend, glb, _ in ASSETS for relative in (blend, glb)
               if not (REPO / relative).is_file()]
    if missing:
        for path in missing:
            print(f"[FAIL] missing input: {path}")
        return 1
    try:
        import bpy
    except ImportError:
        blender = shutil.which("blender") or str(Path.home() / "opt/blender/blender")
        if not Path(blender).is_file():
            print("[FAIL] Blender is required; put blender on PATH or run this script inside Blender")
            return 1
        return subprocess.run([blender, "--background", "--factory-startup", "-noaudio", "--python-exit-code", "1",
                               "--python", str(Path(__file__).resolve())], check=False).returncode

    failures = []
    # Open both editable sources first; import each GLB into its own empty scene next.
    for imported in (False, True):
        for root_name, blend, glb, length in ASSETS:
            relative = glb if imported else blend
            try:
                if imported:
                    check_glb(REPO / relative, root_name)
                    bpy.ops.wm.read_factory_settings(use_empty=True)
                    bpy.ops.import_scene.gltf(filepath=str(REPO / relative))
                else:
                    bpy.ops.wm.open_mainfile(filepath=str(REPO / relative), load_ui=False)
                report = check_scene(bpy, root_name, length, imported)
                print(f"[PASS] {relative}: {json.dumps(report, ensure_ascii=False)}", flush=True)
            except Exception as error:
                failures.append(relative)
                print(f"[FAIL] {relative}: {type(error).__name__}: {error}", flush=True)
    print(f"{'FAIL' if failures else 'PASS'}: {4 - len(failures)}/4 assets validated; no files saved", flush=True)
    return bool(failures)


if __name__ == "__main__":
    status = int(main())
    if "bpy" in sys.modules:
        # Batch-only checker: avoid a known PulseAudio teardown hang in the sandbox.
        # All transforms were restored; neither source nor exported assets are saved.
        sys.stdout.flush()
        sys.stderr.flush()
        os._exit(status)
    sys.exit(status)
