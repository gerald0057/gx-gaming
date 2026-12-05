"""Build the GX Mouse concept in millimetres, then store all mesh data in metres."""

from math import cos, exp, pi, sin, sqrt

import bmesh
import bpy
from mathutils import Vector


MM = 0.001


def _finish_mesh(name, vertices, faces, material, parent, origin=(0, 0, 0), bevel=0):
    mesh = bpy.data.meshes.new(name)
    pivot = Vector(origin)
    mesh.from_pydata([tuple((Vector(p) - pivot) * MM) for p in vertices], [], faces)
    mesh.update()
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(material)
    for poly in mesh.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = parent
    obj.location = pivot * MM - parent.matrix_world.translation
    if bevel:
        mod = obj.modifiers.new("Molded edge radius", "BEVEL")
        mod.width = bevel * MM
        mod.segments = 3
        mod.limit_method = "ANGLE"
        mod.angle_limit = 0.63
        mod.harden_normals = True
    return obj


def _material(name, color, roughness, metal=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.diffuse_color = (*color, 1)
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metal
    return mat


def _smooth(x):
    x = max(0, min(1, x))
    return x * x * (3 - 2 * x)


def _sample(values, u):
    """Catmull-Rom interpolation on equally spaced longitudinal stations."""
    t = max(0, min(len(values) - 1.00001, (u + 1) * (len(values) - 1) / 2))
    i = int(t)
    a, b, c, d = (values[max(0, min(len(values) - 1, i + j))] for j in (-1, 0, 1, 2))
    f = t - i
    return b + 0.5 * f * (c - a + f * (2*a - 5*b + 4*c - d + f * (3*b - a - 3*c + d)))


def _surface(v, s):
    width = _sample((31.2, 33.2, 33.3, 32.0, 30.6, 30.3, 31.0, 31.8, 31.0), s)
    center = -1.45 * exp(-((s + .22) / .57) ** 2) - .40 * s
    # The two boundary tangents meet at every corner of the rounded deck.
    n = 1.5 + 1.5*_smooth((s+.35)/.7)
    corner = 1/(n+1)
    x = center + width*v*sqrt(1-corner*abs(s)**(2*n))
    y = 62*s*sqrt(1-corner*abs(v)**(2*n))
    crown = _sample((10.4, 29.3, 37.6, 40.2, 38.9, 35.1, 30.3, 25.2, 19.0), s)
    shoulder = _sample((7.8, 17.6, 21.5, 23.7, 23.0, 21.8, 19.6, 17.3, 14.3), s)
    # Relax the right shoulder into the ring-finger grip and dish both front buttons.
    asymmetry = 2.0 * v * (1 - .55 * s * s)
    dish = 1.6 * sin(pi * abs(v)) ** 2 * _smooth((s + .05) / .5)
    z = crown - (crown - shoulder) * abs(v) ** 2.45 - asymmetry - dish
    return Vector((x, y, z))


def _ring_faces(count, rings):
    return [(r*count+i, r*count+(i+1) % count, (r+1)*count+(i+1) % count, (r+1)*count+i)
            for r in range(rings - 1) for i in range(count)]


def _grid(rows, cols):
    return [(r*cols+c, r*cols+c+1, (r+1)*cols+c+1, (r+1)*cols+c)
            for r in range(rows-1) for c in range(cols-1)]


def _border(rows, cols):
    return (list(range(cols)) + [r*cols+cols-1 for r in range(1, rows)]
            + list(range(rows*cols-2, (rows-1)*cols-1, -1))
            + [r*cols for r in range(rows-2, 0, -1)])


def _panel(name, mapping, material, root, origin=(0, 0, 0), depth=1.15, rows=38, cols=29):
    verts = [mapping(i/(cols-1), j/(rows-1)) for j in range(rows) for i in range(cols)]
    faces = _grid(rows, cols)
    rim = _border(rows, cols)
    underside = len(verts)
    verts.extend([verts[i] - Vector((0, 0, depth)) for i in range(underside)])
    for i, idx in enumerate(rim):
        nxt = rim[(i+1) % len(rim)]
        faces.append((idx, nxt, underside+nxt, underside+idx))
    for face in _grid(rows, cols):
        faces.append(tuple(underside+i for i in reversed(face)))
    return _finish_mesh(name, verts, faces, material, root, origin, bevel=.23)


def _outline(steps=48, across=40):
    return ([(1, 1 - 2*i/steps) for i in range(steps)]
            + [(1 - 2*i/across, -1) for i in range(across)]
            + [(-1, -1 + 2*i/steps) for i in range(steps)]
            + [(-1 + 2*i/across, 1) for i in range(across)])


def _hull_point(v, s, height):
    p = _surface(v, s)
    shoulder = p.z - .7
    if height <= 5.6:
        inset = .070 * (1 - _smooth((height - .7) / 4.9))
    else:
        t = min(1, (height - 5.6) / max(1, shoulder - 5.6))
        inset = .022 * (1 - t) + (.052 if v < 0 else .032) * sin(pi*t) * abs(v)**3
    return Vector((p.x*(1-inset), p.y*(1-.55*inset), height))


def _rounded_ray(x, y, half_width, half_height, power):
    """Intersect a direction with a rounded rectangular profile."""
    scale = ((abs(x)/half_width)**power + (abs(y)/half_height)**power)**(-1/power)
    return x*scale, y*scale


def _bridge(faces, a, b):
    for i in range(len(a)):
        j = (i+1) % len(a)
        faces.append((a[i], a[j], b[j], b[i]))


def _port_and_sensor_recesses(edge, verts):
    n = len(edge)
    # Remove the front wall patch and join its existing perimeter to the USB opening.
    front = [i for i, (v,s) in enumerate(edge) if s == 1 and -.301 <= v <= .301]
    first, last = min(front), max(front)
    faces = [face for face in _ring_faces(n, 8)
             if not (4 <= face[0]//n < 6 and first <= face[0]%n < last)]
    width = last-first+1
    patch = [(4+r)*n+first+c for r in range(3) for c in range(width)]
    previous = [patch[i] for i in _border(3, width)]
    directions = [(verts[i].x+.4, verts[i].z-10.15) for i in previous]
    for rx, rz, depth in ((6.65,2.64,None), (5.78,2.44,None), (5.44,2.31,None),
                          (5.28,2.17,60.92), (4.92,1.90,56.8)):
        ring = []
        for dx, dz in directions:
            x, z = _rounded_ray(dx,dz,rx,rz,3.4)
            ring.append(len(verts))
            y = _hull_point(0, 1, z+10.15).y if depth is None else depth
            verts.append(Vector((x-.4, y, z+10.15)))
        _bridge(faces,previous,ring)
        previous=ring
    faces.append(tuple(previous))

    # The underside stays planar around the sensor. Its four bevel loops descend
    # into the enclosure, leaving clearance above the two PTFE contact surfaces.
    previous = list(range(n))
    directions = [(verts[i].x, verts[i].y-3) for i in previous]
    flat_rim = []
    for dx, dy in directions:
        flat_rim.append(len(verts))
        verts.append(Vector((dx*.94,3+dy*.95,.90)))
    _bridge(faces,previous,flat_rim)
    previous=flat_rim
    for rx, ry, z in ((6.5,7.3,.90), (5.9,6.7,1.02), (5.1,5.9,1.72), (4.8,5.6,3.05)):
        ring = []
        for dx, dy in directions:
            x, y = _rounded_ray(dx,dy,rx,ry,3.2)
            ring.append(len(verts))
            verts.append(Vector((x,y+3,z)))
        _bridge(faces, previous, ring)
        previous=ring
    faces.append(tuple(previous))
    return faces


def _connector_and_optics(root, materials):
    def profile_mesh(layers, map_point, power):
        count=64
        verts=[]
        for rx, ry, depth in layers:
            for i in range(count):
                angle=2*pi*i/count
                x,y=_rounded_ray(cos(angle), sin(angle), rx, ry, power)
                verts.append(map_point(x,y,depth))
        faces=_ring_faces(count,len(layers))
        return verts,faces,count

    def connector(x,z,y):
        return (x-.4,y,z+10.15)

    # A rolled metal lip turns into the dark cavity; the innermost ring stays open.
    layers=[(5.29,2.21,60.84),(5.19,2.12,61.32),(5.02,1.98,61.35),
            (4.76,1.70,61.20),(4.72,1.66,60.70)]
    verts,faces,count=profile_mesh(layers,connector,3.4)
    _finish_mesh("USB-C · rolled ferrule",verts,faces,materials["metal"],root)
    tongue=[(3.35,.40,57.0),(3.35,.40,59.98),(3.12,.28,60.17)]
    verts,faces,count=profile_mesh(tongue,connector,4)
    faces.extend((tuple(reversed(range(count))),tuple(range(len(verts)-count,len(verts)))))
    _finish_mesh("USB-C · recessed tongue",verts,faces,materials["button"],root)

    def optic(x,y,z):
        return (x,y+3,z)

    bezel=[(4.66,5.39,2.90),(4.52,5.23,2.41),(3.86,4.69,2.39),(3.60,4.44,2.72)]
    verts,faces,count=profile_mesh(bezel,optic,3)
    _finish_mesh("Optical sensor · baffle",verts,faces,materials["button"],root)
    lens=[(3.58,4.40,2.75),(3.34,4.07,2.44),(2.83,3.48,2.04),(1.93,2.30,1.78),(.88,1.08,1.65)]
    verts,faces,count=profile_mesh(lens,optic,2)
    faces.append(tuple(range(len(verts)-count,len(verts))))
    _finish_mesh("Optical sensor · convex tracking lens",verts,faces,materials["lens"],root)


def _shell(root, materials):
    def split(v):
        # A short, swept hinge line just behind the scroll wheel leaves the hump rigid.
        return .215 + .080*abs(v)**1.65 + .018*v

    def key_clearance(s):
        # In millimetres: shell thickness, assembly clearance, and extra travel
        # at the leading edge of a button sweeping through a two-degree rotation.
        return 1.95 + 2.15*max(0, (s-.15)/.85)

    edge = _outline()
    verts = []
    for level in range(8):
        for v, s in edge:
            p = _surface(v, s)
            # Preserve the palm-side molding; the moving front shell needs a lower rim.
            front = _smooth((s-.04)/.17)
            top = p.z - (1.32 + front*(key_clearance(s)-1.32))
            z = (.9, 1.8, 3.5, 5.6, 7.3, 7.3 + (top-7.3)*.50, top-.55, top)[level]
            verts.append(_hull_point(v, s, z))
    n = len(edge)
    faces = _port_and_sensor_recesses(edge, verts)
    center = len(verts)
    verts.append((0, 0, 4))
    faces.extend((7*n+i, 7*n+(i+1)%n, center) for i in range(n))
    _finish_mesh("Lower housing", verts, faces, materials["body"], root)
    def recessed(u, t):
        v, s = 2*u-1, 2*t-1
        return _surface(v, s) - Vector((0, 0, key_clearance(s)))
    _panel("Upper chassis and recessed wheel well", recessed, materials["core"], root, depth=.8)
    def palm(v, s):
        v = (2*v - 1)*.995
        return _surface(v, -.995 + s*(split(v)+.995-.008))
    _panel("Sculpted palm shell", palm, materials["palm"], root)
    for direction, name, identifier in ((-1, "Primary button", "left"), (1, "Secondary button", "right")):
        def button(u, t):
            s = (1-t)*(split(direction*u)+.009) + t*.993
            gap = .014 + .146*_smooth((s-.228)/.088)*(1-_smooth((s-.649)/.085))
            v = direction*(gap + u*(.995-gap))
            return _surface(v, s)
        pivot = _surface(direction*.55, split(direction*.55))
        obj = _panel(name, button, materials["keys"], root, pivot)
        obj["controlId"] = identifier
        obj["pressAngleDeg"] = -2.0 if identifier == "left" else -1.8


def _swept(name, centers, radii, material, parent, origin=(0, 0, 0), facets=8):
    verts = []
    for i, center in enumerate(centers):
        tangent = centers[min(i+1, len(centers)-1)] - centers[max(0, i-1)]
        outward = Vector((tangent.y, -tangent.x, 0)).normalized()
        vertical = tangent.normalized().cross(outward).normalized()
        for j in range(facets):
            angle = 2*pi*j/facets
            verts.append(center + outward * radii[i][0]*cos(angle) + vertical * radii[i][1]*sin(angle))
    faces = _ring_faces(facets, len(centers))
    faces.extend((tuple(reversed(range(facets))), tuple(range(len(verts)-facets, len(verts)))))
    return _finish_mesh(name, verts, faces, material, parent, origin)


def _guide(root, materials):
    edge = ([(-1, .67 - 1.67*i/64) for i in range(64)]
            + [(-1 + 2*i/53, -1) for i in range(53)]
            + [(1, -1 + 1.67*i/64) for i in range(65)])
    centers = []
    radii = []
    for i, (v, s) in enumerate(edge):
        taper = .16 + .84*_smooth(min(i, len(edge)-1-i)/8)
        z = 5.8 + 1.2*abs(v)*_smooth((s+.32)/1.0)
        p = _hull_point(v, s, z)
        p.x *= 1.008
        p.y *= 1.005
        centers.append(p)
        radii.append((.62*taper, .66*taper))
    _swept("Lightguide · recessed reveal", centers, [(w*1.06,h*1.86) for w,h in radii],
           materials["core"], root)
    # Raise the light core above the dark socket in its local outward direction.
    for p in centers:
        outward = Vector((p.x/(32**2), p.y/(62**2), 0)).normalized()
        p += .40*outward
    obj = _swept("Perimeter diffuser", centers, radii, materials["luminous"], root)
    obj["lightZone"] = "main"


def _wheel(root, materials):
    axis = Vector((_surface(0,.48).x, 29, 29.65))
    press = bpy.data.objects.new("Scroll click carriage", None)
    bpy.context.scene.collection.objects.link(press)
    press.parent = root
    press.location = axis * MM
    press["controlId"] = "middle"
    bpy.context.view_layer.update()
    spin = bpy.data.objects.new("Wheel axle", None)
    bpy.context.scene.collection.objects.link(spin)
    spin.parent = press
    spin["motion"] = "roll"
    bpy.context.view_layer.update()

    def lathe(name, profile, material, tread=False):
        n = 216 if tread else 72
        verts = []
        for x, radius in profile:
            for j in range(n):
                a = 2*pi*j/n
                r = radius
                if tread and abs(x) <= 3.45:
                    phase = max(0, cos(36*a + abs(x)*.48))
                    r -= .60 * phase**2 * _smooth((3.6-abs(x))/.8)
                verts.append(axis+Vector((x,r*cos(a),r*sin(a))))
        faces = _ring_faces(n, len(profile))
        faces.extend((tuple(reversed(range(n))), tuple(range(len(verts)-n, len(verts)))))
        return _finish_mesh(name, verts, faces, material, spin, axis)
    lathe("Scroll wheel · herringbone elastomer",
          [(-3.85,7.5),(-3.72,8.7),(-3.35,9.05),(-2.5,9.28),(-1.4,9.38),(0,9.42),
           (1.4,9.38),(2.5,9.28),(3.35,9.05),(3.72,8.7),(3.85,7.5)], materials["rubber"], True)
    for d in (-1, 1):
        lathe("Scroll wheel · machined rim", [(d*3.81,8.15),(d*4.02,8.0),(d*4.06,7.4),
                                            (d*3.89,7.2)], materials["metal"])
    lathe("Wheel spindle", [(-4.32,3.1),(4.32,3.1)], materials["core"])


def _side_point(direction, s, z, projection):
    p = _hull_point(direction, s, z)
    return p + Vector((direction*projection, 0, 0))


def _grips(root, materials):
    for direction, label in ((-1, "Thumb"), (1, "Finger")):
        start, end = -.66, .66
        def grip(u, t):
            s = start + u*(end-start)
            envelope = sin(pi*u)**.48
            bot = 7.8 + .55 * (1-u)
            top = _surface(direction,s).z - (6.9 if direction < 0 else 2.8)
            middle = (top+bot)/2
            z = middle + (2*t-1)*(top-bot)*.5*(.05+.95*envelope)
            return _side_point(direction, s, z, .27+.11*sin(pi*t)*envelope)
        # The grip's molding has its own edge and a contiguous field of fine diagonal flutes.
        rows, cols = 10, 64
        verts = [grip(c/(cols-1), r/(rows-1)) for r in range(rows) for c in range(cols)]
        faces = _grid(rows, cols)
        idxs = _border(rows, cols)
        first = len(verts)
        verts.extend([verts[i] - Vector((direction*.55, 0, 0)) for i in idxs])
        faces += [(idxs[i],idxs[(i+1)%len(idxs)],first+(i+1)%len(idxs),first+i) for i in range(len(idxs))]
        faces.append(tuple(reversed(range(first,len(verts)))))
        _finish_mesh(label+" grip insert", verts, faces, materials["grip"], root)
        vs, fs = [], []
        for k in range(24):
            u0 = .115 + k*.0315
            ring_count = 6
            for j in range(7):
                t = j/6
                u = u0 + (.039 if direction < 0 else -.039)*(t-.5)
                p = grip(u, .15+.70*t)
                width = .08 + .28*sin(pi*t)**.6
                for a in range(ring_count):
                    angle = 2*pi*a/ring_count
                    vs.append(p+Vector((direction*(.08+.18*cos(angle)), width*sin(angle), 0)))
            offset = len(vs)-7*ring_count
            fs.extend(tuple(offset+i for i in f) for f in _ring_faces(ring_count, 7))
            fs.extend((tuple(range(offset, offset+ring_count)), tuple(range(len(vs)-ring_count,len(vs)))))
        _finish_mesh(label+" grip · diagonal ribs", vs, fs, materials["rubber"], root)

    for name, s0, s1 in (("back",-.16,.115), ("forward",.135,.425)):
        rows, cols = 8, 28
        def button_face(u, t):
            s = s0+(s1-s0)*u
            z = _surface(-1, s).z - 3.65
            roundness = .46 + .54*min(1, sin(pi*u)**.5/.68)
            return _side_point(-1, s, z+(t-.5)*4.0*roundness, .95+.41*sin(pi*t)*sin(pi*u))
        verts = [button_face(c/(cols-1), r/(rows-1)) for r in range(rows) for c in range(cols)]
        faces = _grid(rows, cols)
        idxs = _border(rows, cols)
        first = len(verts)
        verts.extend([verts[i]+Vector((1.65,0,0)) for i in idxs])
        faces += [(idxs[i],idxs[(i+1)%len(idxs)],first+(i+1)%len(idxs),first+i) for i in range(len(idxs))]
        faces.append(tuple(reversed(range(first,len(verts)))))
        control = _finish_mesh("Thumb switch · "+name, verts, faces, materials["button"], root,
                               button_face(.5,.5), bevel=.30)
        control["controlId"] = name


def _skates(root, materials):
    for y0, ax, ay in ((-41,21.5,5.6),(43,21.2,4.7)):
        verts = []
        n = 80
        for scale, z in ((.96,.14),(1,.42),(.98,1.18)):
            for i in range(n):
                a = 2*pi*i/n
                verts.append((scale*ax*cos(a), y0+scale*ay*sin(a) + 2.4*cos(a)**2, z))
        fs = _ring_faces(n,3)
        fs.extend((tuple(reversed(range(n))),tuple(range(2*n,3*n))))
        _finish_mesh("PTFE glide foot", verts, fs, materials["foot"], root)


def _brand(root, material):
    # Screen-printed GX monogram follows the curvature of the palm rather than floating above it.
    strokes = [
        [(3.0,5.4),(-2.0,5.4),(-4.7,2.6),(-4.7,-1.3),(-2.9,-3.0),(.45,-3.0),(2.1,-.6),(0,-.6)],
        [(3.2,2.4),(7.2,-3.0)], [(7.6,2.4),(2.7,-3.0)],
    ]
    def project(x,y):
        s = (y-28)/62
        center = _surface(0,s)
        width = (_surface(1,s)-center).x
        v=(x-1.4-center.x)/width
        p=_surface(v,s)
        p.z += .12
        return p
    verts, faces = [], []
    for stroke in strokes:
        points = []
        for a, b in zip(stroke, stroke[1:]):
            a, b = Vector(a), Vector(b)
            segments = max(1, int((b-a).length/.62))
            points.extend(a.lerp(b,j/segments) for j in range(segments))
        points.append(Vector(stroke[-1]))
        offset=len(verts)
        for i,p in enumerate(points):
            tangent=(points[min(i+1,len(points)-1)]-points[max(0,i-1)]).normalized()
            normal=Vector((-tangent.y,tangent.x))*.48
            for xy in (p+normal,p-normal):
                verts.append(project(xy.x,xy.y))
        for j in range(len(points)-1):
            a=offset+2*j
            faces.append((a,a+1,a+3,a+2))
    _finish_mesh("GX · graphite palm inlay", verts, faces, material, root)


def build_mouse():
    """Create one untransformed model root, and return it without changing the scene rig."""
    root = bpy.data.objects.new("GX_Mouse", None)
    root["displayName"] = "GX Mouse"
    root.empty_display_type = "PLAIN_AXES"
    root.empty_display_size = .008
    bpy.context.scene.collection.objects.link(root)
    specs = {
        "body": ("GXMouse_Graphite_Chassis", (.026,.030,.034), .38, .08),
        "core": ("GXMouse_Recess", (.009,.011,.013), .48, .0),
        "palm": ("GXMouse_Satin_Polycarbonate", (.063,.069,.073), .41, .05),
        "keys": ("GXMouse_Click_Polycarbonate", (.074,.081,.085), .39, .04),
        "rubber": ("GXMouse_Wheel_Rubber", (.023,.026,.027), .72, .0),
        "grip": ("GXMouse_Grip_Elastomer", (.018,.022,.024), .65, .0),
        "button": ("GXMouse_Thumb_Graphite", (.083,.093,.099), .34, .22),
        "metal": ("GXMouse_Wheel_Alloy", (.25,.285,.30), .29, .76),
        "foot": ("GXMouse_PTFE", (.34,.36,.36), .51, .0),
        "lens": ("GXMouse_Optical_Polymer", (.055,.104,.125), .13, .24),
        "logo": ("GXMouse_Graphite_Ink", (.22,.24,.25), .39, .42),
        "luminous": ("GXMouse_Lightguide_Main", (.23,.28,.27), .34, .0),
    }
    mats = {key:_material(*args) for key,args in specs.items()}
    emission = mats["luminous"].node_tree.nodes.get("Principled BSDF")
    emission.inputs["Emission Color"].default_value = (.015,.80,.56,1)
    emission.inputs["Emission Strength"].default_value = 2.0
    _shell(root, mats)
    _connector_and_optics(root, mats)
    _guide(root, mats)
    _wheel(root, mats)
    _grips(root, mats)
    _skates(root, mats)
    _brand(root, mats["logo"])
    bpy.context.view_layer.update()
    return root
