"""Original GX MK, in metres. The positive Y axis points away from the typist."""

import math

import bpy


MM = 0.001
PITCH = 19.05
LEFT = -18.25 * PITCH / 2
ROWS_Y = (52, 27, 7.95, -11.1, -30.15, -49.2)
CAP_HEIGHT = (9.8, 10.2, 9.5, 9.0, 9.1, 9.4)
CAP_TILT = (-0.10, -0.10, -0.06, -0.01, 0.045, 0.075)


def layout():
    """(Browser code, printed legend, width in key units, x in mm, row)."""
    keys = []

    def row(index, start, items):
        pos = start
        for item in items:
            code, label, *width = item
            units = width[0] if width else 1
            keys.append((code, label, units, LEFT + (pos + units / 2) * PITCH, index))
            pos += units

    def letters(string):
        return [('Key' + ch, ch) for ch in string]

    row(0, 0, [('Escape', 'ESC')])
    for start, first in ((2, 1), (6.5, 5), (11, 9)):
        row(0, start, [('F' + str(i), 'F' + str(i)) for i in range(first, first + 4)])
    row(0, 15.25, [('PrintScreen', 'PRT SC'), ('ScrollLock', 'SCR LK'), ('Pause', 'PAUSE')])
    row(1, 0, [('Backquote', '~\n`')]
        + [('Digit' + d, s + '\n' + d) for d, s in zip('1234567890', '!@#$%^&*()')]
        + [('Minus', '_\n-'), ('Equal', '+\n='), ('Backspace', 'BACKSPACE', 2)])
    row(1, 15.25, [('Insert', 'INS'), ('Home', 'HOME'), ('PageUp', 'PG UP')])
    row(2, 0, [('Tab', 'TAB', 1.5)] + letters('QWERTYUIOP')
        + [('BracketLeft', '{\n['), ('BracketRight', '}\n]'), ('Backslash', '|\n\\', 1.5)])
    row(2, 15.25, [('Delete', 'DEL'), ('End', 'END'), ('PageDown', 'PG DN')])
    row(3, 0, [('CapsLock', 'CAPS LOCK', 1.75)] + letters('ASDFGHJKL')
        + [('Semicolon', ':\n;'), ('Quote', '"\n\''), ('Enter', 'ENTER', 2.25)])
    row(4, 0, [('ShiftLeft', 'SHIFT', 2.25)] + letters('ZXCVBNM')
        + [('Comma', '<\n,'), ('Period', '>\n.'), ('Slash', '?\n/'), ('ShiftRight', 'SHIFT', 2.75)])
    row(4, 16.25, [('ArrowUp', 'UP')])
    row(5, 0, [('ControlLeft', 'CTRL', 1.25), ('MetaLeft', 'SUPER', 1.25),
        ('AltLeft', 'ALT', 1.25), ('Space', '', 6.25), ('AltRight', 'ALT', 1.25),
        ('MetaRight', 'SUPER', 1.25), ('ContextMenu', 'MENU', 1.25), ('ControlRight', 'CTRL', 1.25)])
    row(5, 15.25, [('ArrowLeft', 'LEFT'), ('ArrowDown', 'DOWN'), ('ArrowRight', 'RIGHT')])
    if len({key[0] for key in keys}) != 87 or len(keys) != 87:
        raise ValueError('Expected an ANSI 87-key layout')
    return keys


def _material(name, color, roughness, metallic=0, emission=None, strength=0):
    mat = bpy.data.materials.new('TKL.' + name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    if emission is not None:
        bsdf.inputs['Emission Color'].default_value = (*emission, 1)
        bsdf.inputs['Emission Strength'].default_value = strength
    return mat


def _mesh(name, verts, faces, mat):
    mesh = bpy.data.meshes.new('TKL.' + name)
    mesh.from_pydata([tuple(v * MM for v in point) for point in verts], [], faces)
    mesh.materials.append(mat)
    mesh.update()
    return mesh


def _object(name, data, parent, x=0, y=0, z=0):
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.location = (x * MM, y * MM, z * MM)
    return obj


def _outline(width, depth, radius, corner_steps=5):
    # CCW rounded perimeter. Matching side subdivisions also triangulate the key dish.
    hx, hy = width / 2, depth / 2
    radius = min(hx * .95, hy * .95, radius)
    steps = [-math.pi / 2 + math.pi / 2 * i / corner_steps for i in range(corner_steps + 1)]
    right = [(hx - radius + radius * math.cos(t), -hy + radius + radius * math.sin(t))
             for t in steps]
    span = hy - radius
    right.extend((hx, y * span) for y in (-.5, 0, .5))
    right.extend((x, -y) for x, y in reversed(right[:corner_steps + 1]))
    return right + [(-x, y) for x, y in reversed(right)]


def _join_ring(faces, first, second, n):
    faces.extend((first + i, first + (i + 1) % n, second + (i + 1) % n, second + i)
                 for i in range(n))


def _fill_strips(faces, start, n, upward=True):
    for i in range(n // 2 - 1):
        quad = (start + i, start + i + 1, start + n - i - 2, start + n - i - 1)
        faces.append(quad if upward else tuple(reversed(quad)))


def _slab(name, rings, mat, tilt=0):
    verts, faces = [], []
    for width, depth, radius, height in rings:
        outline = _outline(width, depth, radius)
        n = len(outline)
        start = len(verts)
        verts.extend((x, y, height + tilt * y) for x, y in outline)
        if start:
            _join_ring(faces, start - n, start, n)
    _fill_strips(faces, 0, n, False)
    _fill_strips(faces, len(verts) - n, n)
    return _mesh(name, verts, faces, mat)


def _dish(y, row, depth=13):
    return CAP_HEIGHT[row] + CAP_TILT[row] * y + .47 * (y / (depth / 2)) ** 2


def _cap_mesh(width, row, mat, style):
    outer = width * PITCH - .95
    shoulder = outer - 4.15
    top_depth = 13.0
    # Start under the ceiling, descend the cavity, turn around the real skirt lip
    # and climb back over the outer wall. The same mesh is instanced per key size.
    rings = [
        (outer - 5.2, 13.1, 1.6, 6.4, False),
        (outer - 2.35, 15.75, 1.3, .30, False),
        (outer - 1.95, 16.15, 1.35, .05, False),
        (outer - .45, 17.55, 1.7, .05, False),
        (outer, 18, 1.9, .35, False),
        (outer - .15, 17.85, 1.85, 1.05, False),
        (shoulder + 1.5, top_depth + 1.55, 1.9, -.84, True),
        (shoulder + .85, top_depth + .92, 1.72, -.28, True),
        (shoulder, top_depth, 1.52, 0, True),
    ]
    verts, faces = [], []
    for w, d, rad, z, follow_dish in rings:
        outline = _outline(w, d, rad, 3)
        n = len(outline)
        start = len(verts)
        verts.extend((x, y, z + (_dish(y, row) if follow_dish else 0)) for x, y in outline)
        if start:
            _join_ring(faces, start - n, start, n)
    _fill_strips(faces, 0, n, False)
    _fill_strips(faces, len(verts) - n, n)
    return _mesh(f'Cap.{style}.{width:g}u.R{row}', verts, faces, mat)


def _corner_guide(side, mat):
    # The lens follows the case reveal. Its short front return exposes the
    # diffuser at a working angle; the upper chamfer keeps it shielded from above.
    path = [(113, -70.05, 0, -1, .36), (114.1, -70.05, 0, -1, .82),
            (115, -70.05, 0, -1, 1)]
    for i in range(13):
        angle = -math.pi / 2 + math.pi / 2 * i / 12
        nx, ny = math.cos(angle), math.sin(angle)
        path.append((173.1 + 7.4 * nx, -62.65 + 7.4 * ny, nx, ny, 1))
    path.extend([(180.5, 42.9, 1, 0, 1), (180.5, 44.0, 1, 0, .82),
                 (180.5, 45.1, 1, 0, .36)])
    section = [(-.46, -.83), (.18, -.83), (.53, -.50), (.53, .50),
               (.18, .83), (-.46, .83)]
    verts, faces = [], []
    n = len(section)
    for x, y, nx, ny, end_scale in path:
        start = len(verts)
        for radial, z in section:
            vx, vy = x + nx * radial, y + ny * radial
            verts.append((side * vx, vy, 12.34 + .046 * vy + z * end_scale))
        if start:
            _join_ring(faces, start - n, start, n)
    faces += [tuple(reversed(range(n))), tuple(range(len(verts) - n, len(verts)))]
    # The positive-X path runs from the front edge towards the back.
    if side > 0:
        faces = [tuple(reversed(face)) for face in faces]
    return _mesh('CornerDiffuser.' + ('L' if side < 0 else 'R'), verts, faces, mat)


class _Type:
    """Blender's bundled Bfont, converted to triangles before export."""

    def __init__(self):
        self.cache = {}
        self.curve = bpy.data.curves.new('TKL.TemporaryTypography', 'FONT')
        self.curve.size = 1
        self.curve.resolution_u = 3
        self.obj = _object('TKL.TemporaryTypography', self.curve, None)

    def glyphs(self, line):
        if line not in self.cache:
            self.curve.body = line
            depsgraph = bpy.context.evaluated_depsgraph_get()
            evaluated = self.obj.evaluated_get(depsgraph)
            mesh = evaluated.to_mesh()
            try:
                v = [(p.co.x, p.co.y) for p in mesh.vertices]
                faces = [tuple(f.vertices) for f in mesh.polygons]
                if not v:
                    raise ValueError('Missing outline for ' + line)
                self.cache[line] = (v, faces)
            finally:
                evaluated.to_mesh_clear()
        return self.cache[line]

    def line(self, line, size, max_width, left, center_y):
        v, f = self.glyphs(line)
        min_x, max_x = min(x for x, y in v), max(x for x, y in v)
        min_y, max_y = min(y for x, y in v), max(y for x, y in v)
        scale = min(size, max_width / max(1e-6, max_x - min_x))
        x0 = left if left is not None else -(max_x - min_x) * scale / 2
        y0 = (min_y + max_y) / 2
        return [(x0 + (x - min_x) * scale, center_y + (y - y0) * scale) for x, y in v], f

    def close(self):
        bpy.data.objects.remove(self.obj, do_unlink=True)
        bpy.data.curves.remove(self.curve)


def _legend(typography, code, text, width, row, mat):
    verts, faces = [], []

    def append(points, polys):
        start = len(verts)
        verts.extend(points)
        faces.extend(tuple(index + start for index in face) for face in polys)

    if code.startswith('Arrow'):
        angle = {'ArrowUp': 0, 'ArrowRight': -90, 'ArrowDown': 180, 'ArrowLeft': 90}[code]
        a = math.radians(angle)
        arrow = [(-.5, -2.1), (.5, -2.1), (.5, .2), (1.75, .2),
                 (0, 2.25), (-1.75, .2), (-.5, .2)]
        append([(x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a))
                for x, y in arrow], [tuple(range(7))])
    elif code == 'Space':
        # Small light window on the space bar, recessed in the front half.
        append([(-5, -3.15), (5, -3.15), (5, -2.75), (-5, -2.75)], [(0, 1, 2, 3)])
    else:
        lines = text.split('\n')
        left = -(width * PITCH - 5.1) / 2 + 1.75
        for line_idx, line in enumerate(lines):
            if len(lines) == 2:
                # Traditional upper shifted symbol and lower primary legend.
                size = 3.8 if line_idx == 0 else 5.1
                center = 3.25 if line_idx == 0 else -1.65
            elif code.startswith('Key'):
                size, center = 6.8, 1.35
            else:
                size, center = 4.5, .65
            points, polys = typography.line(line, size, width * PITCH - 8.05, left, center)
            append(points, polys)
    # The tops are cylindrical. Each glyph follows the key rather than hovering
    # on a flat billboard. A small offset covers triangulation between surface rows.
    return _mesh('Legend.' + code, [(x, y, _dish(y, row) + .08) for x, y in verts], faces, mat)


def build_keyboard():
    """Create the keyboard under a single GX_MK root and return that root."""
    root = _object('GX_MK', None, None)
    root.empty_display_size = .014
    root['displayName'] = 'GX MK'
    root['layout'] = 'ANSI US TKL 87'
    root['unit'] = 'm'
    body = _material('Anodized graphite', (.039, .048, .059), .38, .55)
    plate = _material('Bead blasted aluminium', (.073, .088, .102), .43, .70)
    lip = _material('Machined edge', (.119, .141, .155), .32, .73)
    rubber = _material('Overmold and rubber', (.012, .016, .020), .71)
    keys = _material('Double shot PBT', (.048, .057, .068), .55)
    mods = _material('Modifier PBT', (.029, .036, .044), .53)
    accent = _material('Mineral teal PBT', (.022, .121, .117), .50)
    legend = _material('Backlit ivory', (.74, .85, .81), .48, emission=(.58, .85, .76), strength=.36)
    housing = _material('Smoked switch housing', (.027, .059, .057), .31, .10)
    glow = _material('Per-key light guide', (.025, .185, .137), .38, emission=(.008, .44, .267), strength=1.45)
    rail = _material('Side diffusers', (.089, .44, .32), .34, emission=(.008, .65, .36), strength=1.20)
    printed = _material('Pad printed silver', (.54, .63, .63), .46, .16)
    tilt = .046

    def part(name, rings, mat, x=0, y=0, z=0, slope=0):
        return _object('TKL.' + name, _slab(name, rings, mat, slope), root, x, y, z)

    # Tapered lower pan, visible gasket, chamfered upper frame and inset metal plate.
    part('LowerPan', [(348, 125, 5.8, 3.1), (357, 134, 7.4, 5.5),
                      (361, 139, 8.1, 12.0), (360, 138, 7.8, 13.0)], body, slope=tilt)
    part('Gasket', [(359.1, 137.4, 7.6, 12.25), (359.1, 137.4, 7.6, 13.75)], rubber, slope=tilt)
    part('UpperBezel', [(359.2, 137.6, 7.8, 13.1), (361.6, 140, 8, 14.25),
                        (361.6, 140, 8, 15.1), (358.1, 136.5, 7.3, 16.65)], body, slope=tilt)
    part('PlateChamfer', [(351.0, 129.4, 4.3, 16.32), (351.0, 129.4, 4.3, 16.60),
                          (350.2, 128.6, 3.9, 16.85)], lip, slope=tilt)
    part('SwitchPlate', [(350, 128.5, 3.9, 16.72), (349.6, 128.1, 3.7, 16.93)], plate, slope=tilt)
    for x in (-151, 151):
        for y in (-50, 50):
            # The rear feet have greater height to support the slight case rake.
            start = 2.5 + tilt * y
            part(f'Foot.{x}.{y}', [(27, 8, 2.7, .12), (29, 10, 3.2, .9), (29, 10, 3.2, max(1.25, start + 1))],
                 rubber, x, y)
    for sign, side in ((-1, 'L'), (1, 'R')):
        guide = _object('TKL.SideDiffuser.' + side, _corner_guide(sign, rail), root)
        guide['lightZone'] = 'side.' + side.lower()
    # A recessed Type-C opening in the rear lip, with a visible contact tongue.
    port = part('UsbC.Socket', [(10, 3.8, 1.6, 0), (10.3, 4.0, 1.65, .25)], rubber,
                -142, 69.13, 17.1)
    port.rotation_euler.x = math.radians(-90)
    tongue = part('UsbC.Tongue', [(7.6, .75, .32, 0), (7.6, .75, .32, .2)], lip,
                  -142, 69.42, 17.1)
    tongue.rotation_euler.x = math.radians(-90)

    switch = _slab('SwitchBody', [(14.7, 14.5, 1.55, 0), (14.7, 14.5, 1.55, 1.0),
                                   (12.7, 12.8, 1.25, 3.4)], housing)
    led = _slab('SwitchLight', [(11.9, 3.3, 1.0, 0), (12.1, 3.5, 1.1, .68),
                                (11.5, 2.9, .95, .95)], glow)
    caps, legends = {}, {}
    sockets = []
    typography = _Type()
    try:
        for code, label, width, x, row in layout():
            y = ROWS_Y[row]
            zplate = 16.94 + tilt * y
            cap_z = zplate + 3.62
            style, cap_mat = 'Main', keys
            if code == 'Escape':
                style, cap_mat = 'Accent', accent
            elif width > 1 or row == 0 or (row > 0 and x > LEFT + PITCH * 15):
                style, cap_mat = 'Modifier', mods
            signature = (width, row, style)
            if signature not in caps:
                caps[signature] = _cap_mesh(width, row, cap_mat, style)
            cap = _object('Key_' + code, caps[signature], root, x, y, cap_z)
            cap['controlId'] = code
            # The fixed light stays on the plate while the cap and legends travel.
            light = _object('Glow_' + code, led, root, x, y - 6.55, zplate + 1.13)
            light['lightZone'] = code
            legend_signature = (label, width, row)
            if legend_signature not in legends:
                legends[legend_signature] = _legend(typography, code, label, width, row, legend)
            imprint = _object('Legend_' + code, legends[legend_signature], cap)
            imprint['lightZone'] = code
            sockets.append((x, y, zplate))
            if width >= 2:
                spread = 47.5 if code == 'Space' else 11.9
                sockets.extend([(x - spread, y, zplate), (x + spread, y, zplate)])
        # The switch housings are static and share one draw call.
        sv, sf = [], []
        for x, y, z in sockets:
            offset = len(sv)
            sv.extend((v.co.x / MM + x, v.co.y / MM + y, v.co.z / MM + z) for v in switch.vertices)
            sf.extend(tuple(offset + i for i in face.vertices) for face in switch.polygons)
        _object('TKL.SwitchHousings', _mesh('SwitchHousings', sv, sf, housing), root)
        bpy.data.meshes.remove(switch)
        # Recessed maker's plate in the empty band below the navigation cluster.
        by = ROWS_Y[3]
        bx = LEFT + 16.75 * PITCH
        part('BadgeInset', [(46, 9.8, 1.6, .01), (45.4, 9.2, 1.3, .32)], body,
             bx, by, 16.94 + tilt * by, tilt)
        # Set the full model name to the left of the arrow cluster sightline.
        points, polys = typography.line('GX MK', 5.8, 18.3, -20.5, 1.5)
        data = _mesh('Badge.GX MK', [(u, v, tilt * v) for u, v in points], polys, printed)
        _object('TKL.Badge.GX MK', data, root, bx, by, 17.35 + tilt * by)
        for i in range(3):
            x = bx + 15.5 + i * 1.8
            part(f'Status.{i}', [(.82, 2.85, .32, 0), (.74, 2.7, .29, .25)],
                 rail if i == 0 else rubber, x, by, 17.28 + tilt * by, tilt)
    finally:
        typography.close()
    return root
