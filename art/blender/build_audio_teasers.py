"""Build the two original GX audio concepts and their transparent orbit previews.

Run with blender --background --python art/blender/build_audio_teasers.py
Pass -- --skip-posters to build just the editable scenes and glTF assets.
Pass -- --only-headset to rebuild only the headset and its poster.
Pass -- --only-mic to rebuild only the wireless mic and its poster.
Dimensions in the construction functions are millimetres; Blender and glTF use metres.
"""

import math
from pathlib import Path
import random
import sys

import bmesh
import bpy
from mathutils import Vector


PROJECT = Path(__file__).resolve().parents[2]
MM = 0.001
DIRECTION = Vector((-.65, -1, .32)).normalized()


def material(name, rgb, roughness, metallic=0, sheen=0):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*rgb, 1)
    m.use_nodes = True
    node = m.node_tree.nodes.get('Principled BSDF')
    node.inputs['Base Color'].default_value = (*rgb, 1)
    node.inputs['Metallic'].default_value = metallic
    node.inputs['Roughness'].default_value = roughness
    node.inputs['Sheen Weight'].default_value = sheen
    return m


def object_for(name, data, parent):
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    return obj


def mesh_part(name, vertices, faces, mat, parent, smooth=True):
    data = bpy.data.meshes.new(name)
    data.from_pydata([tuple(axis * MM for axis in point) for point in vertices], [], faces)
    bm = bmesh.new()
    bm.from_mesh(data)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(data)
    bm.free()
    data.materials.append(mat)
    data.update()
    for face in data.polygons:
        face.use_smooth = smooth
    return object_for(name, data, parent)


def loft(name, rings, mat, parent, closed=False):
    n = len(rings[0])
    faces = []
    count = len(rings)
    for i in range(count if closed else count - 1):
        j = (i + 1) % count
        for k in range(n):
            nk = (k + 1) % n
            faces.append((i*n+k, i*n+nk, j*n+nk, j*n+k))
    if not closed:
        faces += [tuple(reversed(range(n))), tuple(range((count-1)*n, count*n))]
    return mesh_part(name, [p for ring in rings for p in ring], faces, mat, parent)


def superellipse(a, b, count, exponent=2.7):
    def signed(t):
        return math.copysign(abs(t) ** (2 / exponent), t)
    return [(a*signed(math.cos(i*math.tau/count)), b*signed(math.sin(i*math.tau/count)))
            for i in range(count)]


def cup(name, sign, rings, mat, parent, closed=False):
    # Local cup axis points laterally. The front edge sweeps down slightly.
    contours = [[(sign*x, y, 54.5+z+.075*y) for y, z in superellipse(w/2, h/2, 64)]
                for x, w, h in rings]
    return loft(name, contours, mat, parent, closed)


def rounded_section(width, depth, radius):
    """A true rounded rectangle keeps large flat faces on the band, shell and clip."""
    a, b = width/2, depth/2
    r = min(a*.97, b*.97, radius)
    points = []
    for cx, cy, start in ((a-r, b-r, 0), (-a+r, b-r, 90),
                          (-a+r, -b+r, 180), (a-r, -b+r, 270)):
        for i in range(5):
            angle = math.radians(start+i*22.5)
            points.append((cx+r*math.cos(angle), cy+r*math.sin(angle)))
    return points


def arch(name, radius, rise, bottom, breadth, thickness, mat, parent):
    rings = []
    for i in range(61):
        t = math.pi*i/60
        x, z = radius*math.cos(t), bottom+rise*math.sin(t)
        normal = Vector((rise*math.cos(t), 0, radius*math.sin(t))).normalized()
        width = breadth*(.71+.29*math.sin(t))
        rings.append([(x+normal.x*h, y, z+normal.z*h)
                      for y, h in rounded_section(width, thickness, thickness*.45)])
    return loft(name, rings, mat, parent)


def cable(name, knots, radius, mat, parent):
    """Editable Bezier curve; the GLB exporter tessellates it."""
    data = bpy.data.curves.new(name, 'CURVE')
    data.dimensions = '3D'
    data.resolution_u = 8
    data.bevel_depth = radius*MM
    data.bevel_resolution = 3
    data.use_fill_caps = True
    spline = data.splines.new('BEZIER')
    spline.bezier_points.add(len(knots)-1)
    for point, coordinates in zip(spline.bezier_points, knots):
        point.co = Vector(coordinates)*MM
        point.handle_left_type = point.handle_right_type = 'AUTO'
    data.materials.append(mat)
    return object_for(name, data, parent)


def oval(name, pos, size, mat, parent, axis=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=18)
    obj = bpy.context.object
    obj.name = name
    obj.parent = parent
    obj.location = Vector(pos)*MM
    obj.scale = Vector(size)*(MM/2)
    if axis is not None:
        obj.rotation_euler = Vector(axis).to_track_quat('Z','Y').to_euler()
    obj.data.materials.append(mat)
    for face in obj.data.polygons:
        face.use_smooth = True
    return obj


def shield_plate(name, side, outline, layers, mat, parent, rake=.23, yoke=False):
    """Stack crisp, planar chamfers in the Y/Z end view of an earcup.

    The cover leans forward so its facets remain visible from the front.
    Each layer gives the distance from the centre and its profile scale.
    """
    cy = sum(y for y, z in outline) / len(outline)
    cz = sum(z for y, z in outline) / len(outline)
    rings = []
    for distance, scale in layers:
        contour = []
        for y, z in outline:
            y, z = cy + (y - cy) * scale, cz + (z - cz) * scale
            lateral = distance + rake * y
            if yoke:
                lateral -= .38 * max(0, z - 92)
            contour.append((side * lateral, y, z))
        rings.append(contour)
    obj = loft(name, rings, mat, parent)
    for face in obj.data.polygons:
        face.use_smooth = False
    return obj


def boom_section(name, path, mat, root):
    """An octagonal structural spar with separate side walls, lands and endcaps."""
    rings = []
    for i, (position, width, height) in enumerate(path):
        before = Vector(path[max(0, i - 1)][0])
        after = Vector(path[min(len(path) - 1, i + 1)][0])
        tangent = (after - before).normalized()
        across = tangent.cross(Vector((0, 0, 1))).normalized()
        up = across.cross(tangent).normalized()
        w, h = width / 2, height / 2
        cut = min(w, h) * .42
        section = [(-w, -h + cut), (-w + cut, -h), (w - cut, -h), (w, -h + cut),
                   (w, h - cut), (w - cut, h), (-w + cut, h), (-w, h - cut)]
        rings.append([Vector(position) + across * x + up * z for x, z in section])
    obj = loft(name, rings, mat, root)
    for face in obj.data.polygons:
        face.use_smooth = False
    return obj


def headset():
    root = object_for('GX_Headset', None, None)
    root['displayName'] = 'GX Headset'
    shell = material('Basalt • armour tub', (.039, .048, .052), .48, .30)
    plate = material('Graphite • cut armour faces', (.075, .087, .091), .43, .42)
    facet = material('Carbon • recessed armour face', (.033, .041, .044), .58, .19)
    trim = material('Gunmetal • chamfer land', (.081, .096, .099), .34, .55)
    rubber = material('Carbon • elastomer', (.015, .021, .023), .70)
    foam = material('Carbon • memory foam', (.026, .030, .033), .66, sheen=.19)
    cloth = material('Graphite • suspension weave', (.036, .043, .046), .79, sheen=.27)
    alloy = material('Titanium • forged split fork', (.102, .117, .120), .37, .65)
    inset = material('Acoustic cloth', (.009, .014, .015), .87, sheen=.14)
    blade = material('Mineral • inset light blade', (.020, .235, .180), .41)
    lens = blade.node_tree.nodes.get('Principled BSDF')
    lens.inputs['Emission Color'].default_value = (.008, .61, .42, 1)
    lens.inputs['Emission Strength'].default_value = 1.08
    arch('Curved spring-steel crown', 84, 84, 123, 25, 4.7, trim, root)
    arch('Suspended textile comfort sling', 74, 77, 107, 30, 5.2, cloth, root)

    # A steep rear brow, slanted lower chin and broad clocked bevels determine
    # the silhouette. The soft cushions remain visually separate behind it.
    shield = [(-43, 68), (-31, 86), (28, 108), (46, 84), (35, 28), (-4, 4), (-38, 22)]
    upper = [(-36, 66), (-27, 81), (26, 100), (37, 84), (25, 73), (-26, 46), (-35, 48)]
    lower = [(-34, 43), (24, 70), (39, 83), (29, 32), (-5, 11), (-31, 26)]
    bracket = [(-5, 132), (5, 132), (6, 115), (12, 108), (31, 96), (36, 89),
               (33, 83), (28, 84), (24, 90), (3, 102), (-1, 102), (-21, 87),
               (-27, 78), (-33, 78), (-35, 83), (-29, 93), (-7, 112)]
    for label, side in (('Left', -1), ('Right', 1)):
        def armour(part, shape, levels, finish, yoke=False):
            return shield_plate(label + ' • ' + part, side, shape, levels, finish, root, yoke=yoke)
        cup(label + ' • cushion', side, [
            (47,54,73),(48,66,87),(51,77,96),(56,80,99),(64,79,98),
            (69,73,91),(69,58,75),(64,44,64),(55,41,60),(49,45,65),
        ], foam, root, True)
        cup(label + ' • driver grille', side, [(65.2,58,70),(67.5,60,72)], inset, root)
        armour('shield enclosure', shield, [(65,.84),(68,.95),(75,1),(83,.985),(87,.918)], shell)
        armour('undercut carrier', shield, [(85,.913),(88.5,.900)], rubber)
        armour('raised strike plate', upper, [(88,1),(89.2,1),(92,.93),(93.8,.82)], plate)
        armour('lower return plate', lower, [(88,1),(89.4,.99),(91.65,.87)], facet)
        # Reveal the long lip just below the upper armour overlap. A dark bezel
        # supports the guide on the lower return; its two tips taper flush.
        slot = [(-29,39.8),(16,60.8),(29,69.0),(27,64.4),(17,57.3),(-24,38.9)]
        armour('blade recess', slot, [(88.4,1.02),(92.0,1.01)], rubber)
        light = armour('light blade', slot, [(92.0,.88),(92.18,.88)], blade)
        light['lightZone'] = label.lower() + '.blade'
        # The stamped fork climbs above the shell before dividing into two
        # discrete bearing lugs. Its stem folds inward to meet the steel crown.
        armour('angular Y suspension fork', bracket,
               [(94.1,1),(97.8,1),(98.7,.96)], alloy, True)
        for y, z in ((-29.3,83.5),(31.0,89.1)):
            hex_bolt = [(y + 3.2*math.cos(t*math.tau/6),
                         z + 3.2*math.sin(t*math.tau/6)) for t in range(6)]
            armour('pivot ' + str(z), hex_bolt, [(98.0,1),(99.2,.86)], rubber, True)
        cable(label+' • suspension anchor',
              [(side*74,0,108),(side*78,0,111),(side*84,0,119)],3.3,rubber,root)

    # A stepped blade-shaped boom has an independent hinge, spar, neck and grille.
    root_joint = [(-33,43),(-23,47),(-17,41),(-18,31),(-27,26),(-35,31)]
    shield_plate('Boom • locking hinge',-1,root_joint,
                 [(88.3,1),(94.7,1),(97,.77)],trim,root)
    boom_section('Boom • articulated heel',[
        ((-89,-28.5,36),10,10),((-96,-49,28.5),10.3,10.8),
        ((-92.5,-67,23.8),8.3,8.0)],facet,root)
    boom_section('Boom • rigid tapered spar',[
        ((-93.2,-64,24.3),7.8,7.1),((-89.5,-74,22.9),7.4,7.2),
        ((-74,-94,23.4),6.1,6.7),((-52,-108,28.8),5.0,5.1)],trim,root)
    boom_section('Boom • capsule neck',[
        ((-56,-105,28),5.7,5.8),((-48.5,-111,30.4),5.9,6.0)],rubber,root)
    boom_section('Boom • directional microphone pod',[
        ((-51,-109.5,29.5),7.1,7.3),((-45,-114,31.8),10.7,12.4),
        ((-33,-122.2,35.7),11.8,12.7),((-28.5,-124.1,37.2),8.8,9.9)],shell,root)
    boom_section('Boom • acoustic grille',[
        ((-29.0,-123.8,37.1),8.3,9.2),((-27.5,-124.9,37.5),7.7,8.8)],inset,root)
    return root


def body_shell(name, rings, mat, parent, center_y=0):
    return loft(name,[[(x, center_y+y, z) for x,y in rounded_section(w,d,r)]
                      for z,w,d,r in rings],mat,parent)


def faceplate(name, y, z, width, height, radius, thickness, mat, parent):
    rings = [[(x, y+offset, z+v) for x,v in rounded_section(w,h,r)]
             for offset,w,h,r in ((0,width,height,radius),(-thickness*.65,width,height,radius),
                                  (-thickness,width-.5,height-.5,max(.3,radius-.2)))]
    return loft(name,rings,mat,parent)


def windscreen(parent, mat, hair_mat):
    """Short grouped fibres share one mesh and cast a broken silhouette in glTF."""
    rng = random.Random(2718)
    center, radii = Vector((0,-1,46.3)), Vector((19.4,13.3,12.5))
    def surface(phi,theta):
        unit=Vector((math.sin(theta)*math.cos(phi),math.sin(theta)*math.sin(phi),math.cos(theta)))
        broad=1+.036*math.sin(5*phi+theta)*math.sin(theta)**2+.032*math.sin(4*theta-2*phi)*math.sin(theta)
        return center + Vector(tuple(unit[i]*radii[i]*broad for i in range(3)))
    ring_count, sides = 24,80
    contours=[[surface(j*math.tau/sides, math.pi*(i+.09)/(ring_count-1+.18)) for j in range(sides)]
              for i in range(ring_count)]
    base_mesh=loft('Windscreen • pile base',contours,mat,parent).data
    # A packed, tileable normal map keeps the short undercoat tactile at a
    # distance. The silhouette is still geometry on both renderers.
    uv=base_mesh.uv_layers.new(name='Pile UV')
    for face in base_mesh.polygons:
        indices=[base_mesh.loops[i].vertex_index for i in face.loop_indices]
        crosses_seam=max(i%sides for i in indices)-min(i%sides for i in indices)>sides/2
        for loop,i in zip(face.loop_indices,indices):
            u=i%sides/sides
            if crosses_seam and u<.5:
                u+=1
            uv.data[loop].uv=(u*6, (i//sides)/(ring_count-1)*2.8)
    res=128
    grain=[rng.uniform(-1,1) for _ in range(res*res)]
    def height(x,y):
        return grain[(y%res)*res+(x%res)]
    normals=[]
    for y in range(res):
        for x in range(res):
            n=Vector(((height(x+1,y)-height(x-1,y))*.28,
                      (height(x,y+1)-height(x,y-1))*.40,1)).normalized()
            normals.extend((n.x*.5+.5,n.y*.5+.5,n.z*.5+.5,1))
    texture=bpy.data.images.new('Short pile • normal',width=res,height=res,alpha=False)
    texture.colorspace_settings.name='Non-Color'
    texture.pixels.foreach_set(normals)
    texture.pack()
    tex_node=mat.node_tree.nodes.new('ShaderNodeTexImage')
    tex_node.image=texture
    normal_node=mat.node_tree.nodes.new('ShaderNodeNormalMap')
    normal_node.inputs['Strength'].default_value=.46
    links=mat.node_tree.links
    links.new(tex_node.outputs['Color'],normal_node.inputs['Color'])
    links.new(normal_node.outputs['Normal'],mat.node_tree.nodes.get('Principled BSDF').inputs['Normal'])
    verts, faces=[],[]
    for _ in range(3600):
        phi, theta = rng.uniform(0,math.tau),math.acos(rng.uniform(-1,1))
        p = surface(phi,theta)
        normal = Vector(tuple((p[i]-center[i])/radii[i]**2 for i in range(3))).normalized()
        across = normal.cross(Vector((0,0,1)))
        if across.length < .0001:
            across = Vector((1,0,0))
        across.normalize()
        along = normal.cross(across).normalized()
        half_width = rng.uniform(.065,.17)
        length = rng.uniform(.9,2.10)
        direction=(normal*.48 + across*.85 + along*rng.uniform(-.48,.48)).normalized()
        base=p-normal*.10
        mid=p+direction*length*.52+normal*.13
        tip=p+direction*length+across*.28
        ix=len(verts)
        verts.extend([base-along*half_width,base+along*half_width,mid+along*half_width*.56,
                      tip,mid-along*half_width*.56])
        faces.extend([(ix,ix+1,ix+2,ix+4),(ix+4,ix+2,ix+3)])
    # Hair cards have no shared edges across clumps and remain thin from side views.
    hair=mesh_part('Windscreen • short fibres',verts,faces,hair_mat,parent,False)
    hair.data.materials[0].use_backface_culling=False


def clip_mic():
    root=object_for('GX_Mic',None,None)
    root['displayName']='GX Mic'
    pan=material('Smoke • transmitter shell',(.050,.060,.064),.47,.23)
    lip=material('Graphite • chassis rim',(.089,.098,.100),.42,.47)
    face=material('Carbon • front inset',(.030,.038,.040),.52,.19)
    soft=material('Soft black • controls',(.015,.022,.023),.68)
    fabric=material('Smoke • windscreen base',(.029,.034,.036),.87,sheen=.30)
    fibre=material('Graphite • short synthetic pile',(.043,.049,.050),.92,sheen=.21)
    bezel=material('GXMic_Graphite_Indicator_Seat',(.012,.017,.018),.39,.22)
    status=material('GXMic_Mint_Status_Lightguide',(.043,.077,.072),.34)
    lens=status.node_tree.nodes.get('Principled BSDF')
    lens.inputs['Emission Color'].default_value=(.008,.61,.42,1)
    lens.inputs['Emission Strength'].default_value=1.08
    body_shell('Transmitter • lower enclosure',[
        (0,29.0,17.4,4.3),(.7,32.5,20,4.9),(2.9,35,21.5,5.3),
        (35.5,35,21.5,5.3),(37.8,33.7,20.9,5.0),(38.1,32,20.2,4.7)],pan,root)
    faceplate('Transmitter • recessed bezel',-10.4,19.4,29.2,32.3,4.3,.49,lip,root)
    faceplate('Transmitter • matte face',-10.86,19.4,28.55,31.5,4.0,.37,face,root)
    faceplate('Transmitter • graphite indicator seat',-11.18,19.4,8.8,2.45,1.15,.31,bezel,root)
    indicator=faceplate('Transmitter • front status light',-11.44,19.4,7.45,1.60,.78,.22,status,root)
    indicator['lightZone']='main'
    indicator.data.polygons[-1].use_smooth=False
    body_shell('Transmitter • windscreen shoe',[
        (36.8,30,17.9,4.0),(38.9,31.4,19.1,4.2),(40.1,29,18.2,4.0)],soft,root)
    # A folded spring clip leaves a visible open loop behind the transmitter.
    # Cross-section is built along a continuous U bend, with a rolled lower tip.
    path=[(9.6,31.2),(10.1,34),(13.0,35.5),(17.5,35.4),(20.4,34),
          (21.1,31.6),(20.6,26),(19.2,14),(18.0,6.1),(16.7,4.7),
          (14.6,4.1),(13.0,4.8)]
    rings=[]
    for i,(y,z) in enumerate(path):
        previous=Vector(path[max(0,i-1)])
        following=Vector(path[min(len(path)-1,i+1)])
        tangent=(following-previous).normalized()
        ny,nz=-tangent.y,tangent.x
        w=25.4 if i < len(path)-2 else 23
        rings.append([(x,y+ny*d,z+nz*d) for x,d in rounded_section(w,2.1,.78)])
    loft('Transmitter • spring clothing clip',rings,lip,root)
    for y,z,name in ((-2,22,'record'),(1.2,13,'power')):
        oval('Transmitter • '+name,(-17.45,y,z),(6.3,3.4,1.0),soft,root,axis=(-1,0,0))
    windscreen(root,fabric,fibre)
    return root


def evaluated_points(root):
    dg=bpy.context.evaluated_depsgraph_get()
    points=[]
    for obj in root.children_recursive:
        evaluated=obj.evaluated_get(dg)
        mesh=evaluated.to_mesh()
        try:
            points.extend(evaluated.matrix_world@v.co for v in mesh.vertices)
        finally:
            evaluated.to_mesh_clear()
    return points


def studio(root, direction=DIRECTION):
    scene=bpy.context.scene
    camera_rotation=(-direction).to_track_quat('-Z','Y')
    right=camera_rotation@Vector((1,0,0))
    up=camera_rotation@Vector((0,1,0))
    bpy.context.view_layer.update()
    points=evaluated_points(root)
    center=Vector((0,0,0))
    extents=[]
    for axis in (right,up,direction):
        projected=[p.dot(axis) for p in points]
        lo,hi=min(projected),max(projected)
        center+=axis*((lo+hi)/2)
        extents.append(hi-lo)
    w,h=extents[:2]
    span=max(w,h)
    collection=bpy.data.collections.new('Studio • orthographic camera and softboxes')
    scene.collection.children.link(collection)

    def stage_obj(name,data):
        obj=bpy.data.objects.new(name,data)
        collection.objects.link(obj)
        return obj

    camera=stage_obj('Product camera',bpy.data.cameras.new('Product camera'))
    camera.rotation_euler=camera_rotation.to_euler()
    camera.location=center+direction*span*3
    camera.data.type='ORTHO'
    camera.data.ortho_scale=span/.905
    camera.data.clip_start=.0005
    scene.camera=camera
    pixels=1250
    scene.render.resolution_x=round(pixels*w/span)
    scene.render.resolution_y=round(pixels*h/span)
    scene.render.resolution_percentage=100
    for name,offset,power,width,height,color in [
        ('01 • broad front key',(-.95,-1.05,1.48),1.10,1.65,1.0,(.89,.96,1)),
        ('02 • rear silhouette',(.9,.70,1.05),2.45,.82,1.38,(.77,.91,.96)),
        ('03 • left vertical strip',(-1.18,.58,.40),.96,.25,1.6,(.86,.96,.95)),
        ('04 • warm front fill',(.84,-1.30,.14),.48,1.1,.75,(1,.92,.83)),
    ]:
        light=bpy.data.lights.new(name,'AREA')
        light.shape='RECTANGLE'
        light.size=span*width
        light.size_y=span*height
        light.energy=power*(span/.15)**2
        light.color=color
        obj=stage_obj(name,light)
        obj.location=center+Vector(offset)*span
        obj.rotation_euler=(center-obj.location).to_track_quat('-Z','Y').to_euler()
    world=bpy.data.worlds.new('Graphite studio')
    world.use_nodes=True
    world.node_tree.nodes['Background'].inputs[0].default_value=(.33,.38,.40,1)
    world.node_tree.nodes['Background'].inputs[1].default_value=.18
    scene.world=world
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                space=area.spaces.active
                space.clip_start=.0001
                space.overlay.show_overlays=False
                space.region_3d.view_perspective='CAMERA'
    return scene


def build(name,constructor):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version=0
    parent=constructor()
    parent.empty_display_size=.01
    bpy.ops.object.select_all(action='DESELECT')
    for obj in (parent,*parent.children_recursive):
        obj.select_set(True)
    bpy.context.view_layer.objects.active=parent
    folder=PROJECT/'web/public/models'/name
    folder.mkdir(parents=True,exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(folder/(name+'.glb')),export_format='GLB',
                              use_selection=True,export_extras=True,export_apply=True,
                              export_yup=True,export_cameras=False,export_lights=False,
                              export_animations=False)
    if name == 'gx-headset':
        scene=studio(parent, Vector((-1.11,-1,.345)).normalized())
    else:
        scene=studio(parent)
    scene.render.engine='CYCLES'
    scene.cycles.samples=48
    scene.cycles.use_denoising=True
    scene.unit_settings.system='METRIC'
    scene.unit_settings.length_unit='MILLIMETERS'
    scene.view_settings.view_transform='Khronos PBR Neutral'
    scene.render.film_transparent=True
    scene.render.image_settings.file_format='WEBP'
    scene.render.image_settings.color_mode='RGBA'
    scene.render.image_settings.quality=94
    target=PROJECT/'web/public/prototypes/orbit'
    target.mkdir(parents=True,exist_ok=True)
    # Relative to the editable .blend stored beside this generator.
    scene.render.filepath='//../../web/public/prototypes/orbit/'+name+'.webp'
    blend=Path(__file__).parent/(name+'.blend')
    bpy.ops.object.select_all(action='DESELECT')
    parent.select_set(True)
    bpy.context.view_layer.objects.active=parent
    bpy.ops.wm.save_as_mainfile(filepath=str(blend),compress=True,relative_remap=False)
    print('Built',name,scene.render.resolution_x,scene.render.resolution_y,flush=True)
    return blend


if __name__=='__main__':
    built=[]
    if '--only-mic' not in sys.argv:
        built.append(build('gx-headset',headset))
    if '--only-headset' not in sys.argv:
        built.append(build('gx-mic',clip_mic))
    if '--skip-posters' not in sys.argv:
        for path in built:
            bpy.ops.wm.open_mainfile(filepath=str(path))
            bpy.ops.render.render(write_still=True)
