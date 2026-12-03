"""Rebuild GX product models, studio previews and self-contained web assets in Blender."""
import argparse
import math
import os
from pathlib import Path
import sys

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

HERE = Path(__file__).resolve().parent
PROJECT = HERE.parents[1]
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True


def descendants(root):
    return [root, *root.children_recursive]


def animate_axis(obj, path, axis, values, label):
    member = getattr(obj, path)
    rest = member[axis]
    for frame, delta in values:
        member[axis] = rest + delta
        obj.keyframe_insert(data_path=path, index=axis, frame=frame, group=label)
    obj.animation_data.action.name = label


def press(frames, amount):
    start, end = frames
    return [(1, 0), (start, 0), (start + 3, amount), (end, amount), (end + 4, 0), (97, 0)]


def mechanical_demo(root, keyboard):
    controls = {o["controlId"]: o for o in descendants(root) if "controlId" in o}
    if keyboard:
        for code, timing in (("KeyA", (12, 29)), ("ShiftLeft", (20, 39)), ("Space", (54, 70))):
            animate_axis(controls[code], "location", 2, press(timing, -0.0032), code + " press")
    else:
        for code, path, axis, amount, timing in (
            ("left", "rotation_euler", 0, math.radians(controls["left"]["pressAngleDeg"]), (12, 25)),
            ("right", "rotation_euler", 0, math.radians(controls["right"]["pressAngleDeg"]), (30, 42)),
            ("back", "location", 0, 0.00065, (45, 51)),
            ("forward", "location", 0, 0.00065, (55, 61)),
            ("middle", "location", 2, -0.00065, (72, 80)),
        ):
            animate_axis(controls[code], path, axis, press(timing, amount), code + " press")
        roller = next(o for o in descendants(root) if o.get("motion") == "roll")
        animate_axis(roller, "rotation_euler", 0, [(1, 0), (42, 0), (68, math.pi / 2), (97, math.pi / 2)], "Wheel roll")


def add_breathing(root):
    # The GLB keeps its full-strength PBR emission; this authoring animation belongs to the .blend.
    materials = {s.material for obj in descendants(root) for s in obj.material_slots if s.material}
    animated = []
    for mat in sorted(materials, key=lambda m: m.name):
        if not mat.node_tree:
            continue
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not bsdf:
            continue
        color = bsdf.inputs["Emission Color"]
        strength = bsdf.inputs["Emission Strength"]
        if strength.is_linked or strength.default_value <= 0 or (not color.is_linked and max(color.default_value[:3]) == 0):
            continue
        peak = strength.default_value
        # A sampled cosine keeps the motion periodic in linear-light material space.
        for frame in range(1, 98, 8):
            strength.default_value = peak * (1 + math.cos(math.tau * (frame - 1) / 96)) / 2
            strength.keyframe_insert(data_path="default_value", frame=frame, group="RGB breathing")
        animated.append(mat.name)
    if not animated:
        raise RuntimeError("No emissive material found to animate")
    return animated


def point_towards(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


def studio(root, keyboard):
    scene = bpy.context.scene
    rig = bpy.data.collections.new("Studio • camera, softboxes and backdrop")
    scene.collection.children.link(rig)

    def link(name, data):
        obj = bpy.data.objects.new(name, data)
        rig.objects.link(obj)
        return obj

    def light(name, location, power, width, height, color):
        data = bpy.data.lights.new(name, "AREA")
        data.shape = "RECTANGLE"
        data.size, data.size_y = width, height
        data.energy, data.color = power, color
        obj = link(name, data)
        obj.location = location
        point_towards(obj, (0, 0, 0.02))
        return obj

    scale = 2.35 if keyboard else 1.0
    def softbox(name, xyz, watts, w, h, color):
        light(name, [a * scale for a in xyz], watts * .23 * scale ** 2, w * scale, h * scale, color)

    softbox("01 Soft key", (-0.11, -0.095, 0.22), 1.9, 0.22, 0.15, (0.90, 0.95, 1.0))
    softbox("02 Long rim", (0.07, 0.14, 0.14), 2.15, 0.21, 0.050, (0.79, 0.89, 1.0))
    softbox("03 Warm fill", (0.17, -0.085, 0.10), 0.85, 0.12, 0.17, (1.0, 0.87, 0.75))
    softbox("04 Edge strip", (-0.16, 0.085, 0.085), 0.28, 0.025, 0.14, (0.71, 1.0, 0.92))
    world = bpy.data.worlds.new("Neutral soft studio")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.32, 0.36, 0.40, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.11
    scene.world = world

    bpy.context.view_layer.update()
    corners = [obj.matrix_world @ Vector(co) for obj in descendants(root) if obj.type in {"MESH", "CURVE", "FONT"} for co in obj.bound_box]
    floor_z = min(p.z for p in corners) - 0.00008
    floor_mat = bpy.data.materials.new("Studio | graphite surface")
    floor_mat.diffuse_color = (0.013, 0.017, 0.021, 1)
    floor_mat.use_nodes = True
    floor_bsdf = floor_mat.node_tree.nodes["Principled BSDF"]
    floor_bsdf.inputs["Base Color"].default_value = floor_mat.diffuse_color
    floor_bsdf.inputs["Roughness"].default_value = 0.84
    floor_bsdf.inputs["Specular IOR Level"].default_value = 0.15
    mesh = bpy.data.meshes.new("Backdrop plane")
    mesh.from_pydata([(-4,-4,floor_z),(4,-4,floor_z),(4,4,floor_z),(-4,4,floor_z)], [], [(0,1,2,3)])
    mesh.materials.append(floor_mat)
    link("Backdrop", mesh)

    cam = link("Product camera", bpy.data.cameras.new("Product lens"))
    cam.data.lens = 58
    cam.data.clip_start = 0.002
    aim = Vector((0, 0, 0.015 if keyboard else 0.021))
    direction = Vector((-0.23, -0.90, 0.86) if keyboard else (-0.96, 1.12, 0.98)).normalized()
    dist = 0.70 if keyboard else 0.3
    for _ in range(5):
        cam.location = aim + direction * dist
        point_towards(cam, aim)
        bpy.context.view_layer.update()
        uv = [world_to_camera_view(scene, cam, p) for p in corners]
        extent = max((max(v.x for v in uv) - min(v.x for v in uv)) / 0.88,
                     (max(v.y for v in uv) - min(v.y for v in uv)) / 0.80)
        dist *= extent
    if not keyboard:
        cam.location = aim + direction * dist * 0.90
        bpy.context.view_layer.update()
    # Frame the actual silhouette rather than an empty object at the assembly origin.
    uv = [world_to_camera_view(scene, cam, p) for p in corners]
    aspect = scene.render.resolution_x / scene.render.resolution_y
    cam.data.shift_x += (max(v.x for v in uv) + min(v.x for v in uv)) / 2 - 0.5
    cam.data.shift_y += ((max(v.y for v in uv) + min(v.y for v in uv)) / 2 - 0.5) / aspect
    scene.camera = cam

    for obj in rig.objects:
        obj.hide_select = True
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                space = area.spaces.active
                space.clip_start = 0.001
                space.region_3d.view_distance = dist
                space.region_3d.view_location = aim
                space.region_3d.view_rotation = cam.rotation_euler.to_quaternion()
                space.overlay.show_overlays = False
                space.shading.type = "MATERIAL"


def make_model(kind, skip_poster):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 40
    scene.cycles.use_denoising = True
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.length_unit = "MILLIMETERS"
    scene.render.fps = 24
    scene.frame_start, scene.frame_end = 1, 96
    scene.render.resolution_x, scene.render.resolution_y = (1500, 880) if kind == "keyboard" else (1280, 880)
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "Khronos PBR Neutral"
    keyboard = kind == "keyboard"
    if keyboard:
        from build_keyboard import build_keyboard
        root, basename = build_keyboard(), "gx-mk"
    else:
        from build_mouse import build_mouse
        root, basename = build_mouse(), "gx-mouse"

    target = PROJECT / "web/public/models" / basename
    target.mkdir(parents=True, exist_ok=True)
    mechanical_demo(root, keyboard)
    scene.frame_set(1)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in descendants(root):
        obj.select_set(True)
    bpy.context.view_layer.objects.active = root
    bpy.ops.export_scene.gltf(
        filepath=str(target / (basename + ".glb")), export_format="GLB", use_selection=True,
        export_extras=True, export_apply=True, export_yup=True, export_animation_mode="ACTIVE_ACTIONS",
        # Bake authored easing so short presses stay within their travel after GLB import.
        export_force_sampling=True, export_cameras=False, export_lights=False,
    )
    animated = add_breathing(root)
    scene.timeline_markers.new("Peak • controls at rest", frame=1)
    scene.timeline_markers.new("Breath minimum", frame=49)
    scene.timeline_markers.new("Press demo", frame=12)
    scene.frame_set(1)
    studio(root, keyboard)
    bpy.ops.object.select_all(action="DESELECT")
    root.select_set(True)
    bpy.context.view_layer.objects.active = root
    preview = target / (basename + ".webp")
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.quality = 93
    scene.render.filepath = "//" + os.path.relpath(preview, HERE)
    bpy.ops.wm.save_as_mainfile(filepath=str(HERE / (basename + ".blend")), compress=True, relative_remap=False)
    if not skip_poster:
        bpy.ops.render.render(write_still=True)
    print("Built", basename, "with breathing on", ", ".join(animated), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", choices=("mouse", "keyboard", "all"))
    parser.add_argument("--skip-poster", action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ["all"])
    for model in (("mouse", "keyboard") if args.model == "all" else (args.model,)):
        make_model(model, args.skip_poster)
    if bpy.app.background:
        # All files are closed by Blender operators. Headless sandbox audio teardown may hang.
        sys.stdout.flush()
        sys.stderr.flush()
        os._exit(0)
