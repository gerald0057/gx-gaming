"""Render visible emissive surfaces only, registered to the existing RGBA posters.

Requires Blender and ImageMagick (convert/identify). Run from any directory:
  blender -b --factory-startup -noaudio --python art/blender/build_poster_masks.py
Optional product IDs follow `--`. Rebuild matching beauty posters first when
changing a model/camera. No .blend is saved; intermediate renders live in /tmp.
"""

import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

import bpy

ROOT = Path(__file__).resolve().parents[2]
PRODUCTS = ("gx-mouse", "gx-mk", "gx-headset", "gx-mic")


def command(*args):
    return subprocess.check_output([str(arg) for arg in args], text=True).strip()


def bounds(path):
    value = command("convert", path, "-alpha", "extract", "-threshold", "0", "-format", "%@", "info:")
    match = re.fullmatch(r"(\d+)x(\d+)\+(\d+)\+(\d+)", value)
    if not match:
        raise ValueError(f"Missing silhouette alpha: {path}: {value}")
    return tuple(map(int, match.groups()))


def emitting(material):
    if not material or not material.node_tree:
        return False
    for node in material.node_tree.nodes:
        if node.type == "BSDF_PRINCIPLED":
            color, strength = node.inputs.get("Emission Color"), node.inputs.get("Emission Strength")
        elif node.type == "EMISSION":
            color, strength = node.inputs.get("Color"), node.inputs.get("Strength")
        else:
            continue
        if color and strength and strength.default_value > 0 and max(color.default_value[:3]) > 0:
            return True
    return False


def flat_material(name, value):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    material.node_tree.nodes.clear()
    shader = material.node_tree.nodes.new("ShaderNodeEmission")
    shader.inputs["Color"].default_value = (value, value, value, 1)
    output = material.node_tree.nodes.new("ShaderNodeOutputMaterial")
    material.node_tree.links.new(shader.outputs[0], output.inputs["Surface"])
    return material


def build(product, directory):
    poster = ROOT / "web/public/prototypes/orbit" / (product + ".webp")
    bpy.ops.wm.open_mainfile(filepath=str(ROOT / "art/blender" / (product + ".blend")), load_ui=False)
    scene = bpy.context.scene
    scene.frame_set(1)
    # These are the original transparent-poster render settings. Mouse/keyboard
    # were subsequently cropped to alpha and padded; audio posters are full-frame.
    scene.render.resolution_percentage = 140 if product in PRODUCTS[:2] else 100
    scene.render.film_transparent = True
    backdrop = bpy.data.objects.get("Backdrop")
    if backdrop:
        backdrop.visible_camera = False
    classes = {material: emitting(material) for material in bpy.data.materials}
    black, white = flat_material("Mask • opaque occluder", 0), flat_material("Mask • emitter", 1)
    # Repeated instances can share mesh material slots already replaced above.
    classes.update({black: False, white: True})
    for obj in scene.objects:
        if obj.type == "LIGHT":
            obj.hide_render = True
        if obj.type == "MESH":
            for slot in obj.material_slots:
                slot.material = white if classes.get(slot.material, False) else black
    scene.world.use_nodes = True
    scene.world.node_tree.nodes.get("Background").inputs["Strength"].default_value = 0
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 48
    scene.cycles.use_denoising = False
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.max_bounces = 0
    scene.view_settings.view_transform = "Raw"
    scene.view_settings.exposure = 0
    scene.view_settings.gamma = 1
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    # Dither belongs to beauty images; a one-byte black-pixel dither would make
    # the entire product an unintended low-opacity emissive mask.
    scene.render.dither_intensity = 0
    raw = directory / (product + "-surface.png")
    scene.render.filepath = str(raw)
    bpy.ops.render.render(write_still=True)
    rw, rh, rx, ry = bounds(raw)
    pw, ph, px, py = bounds(poster)
    if abs(rw - pw) > 2 or abs(rh - ph) > 2:
        raise ValueError(f"{product}: source camera/model does not match poster alpha: {(rw, rh)} vs {(pw, ph)}")
    width, height = map(int, command("identify", "-format", "%w %h", poster).split())
    crop = directory / (product + "-coverage.png")
    # Black non-emissive geometry still occludes emitters. Flatten alpha over
    # black before extracting intensity, preserving antialiasing at silhouettes.
    command("convert", raw, "-background", "black", "-alpha", "remove", "-alpha", "off",
            "-colorspace", "Gray", "-alpha", "copy", "-channel", "RGB", "-fill", "white",
            "-colorize", "100", "+channel", "-crop", f"{rw}x{rh}+{rx}+{ry}", "+repage", crop)
    target = poster.with_name(product + "-lights.png")
    x, y = px + math.floor((pw - rw) / 2), py + math.floor((ph - rh) / 2)
    command("convert", "-size", f"{width}x{height}", "xc:none", crop, "-geometry", f"+{x}+{y}",
            "-composite", "-strip", "PNG32:" + str(target))
    coverage = float(command("convert", target, "-alpha", "extract", "-format", "%[fx:mean]", "info:"))
    if not 0 < coverage < 0.20:
        raise ValueError(f"{product}: invalid emissive mask coverage {coverage:.4%}")
    print(f"MASK {product}: {width}x{height}, emissive coverage={coverage:.4%}, {target.stat().st_size} bytes", flush=True)


if __name__ == "__main__":
    status = 0
    try:
        if not shutil.which("convert") or not shutil.which("identify"):
            raise RuntimeError("ImageMagick convert and identify are required")
        selected = (sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ()) or PRODUCTS
        with tempfile.TemporaryDirectory(prefix="gx-poster-mask-") as temporary:
            for product in selected:
                if product not in PRODUCTS:
                    raise ValueError(f"Unknown product {product}")
                build(product, Path(temporary))
    except Exception:
        import traceback
        traceback.print_exc()
        status = 1
    sys.stdout.flush()
    sys.stderr.flush()
    # This is a batch tool; avoid the host's sandbox PulseAudio teardown hang.
    os._exit(status)
