# R4 tree/asset independent Cycles study renderer.
# Usage: blender -b --python tools/r4/blender/render_tree_preview.py -- --glb path.glb --out docs/r4/studies/name.png --view hero --height 11.6 [--samples 32] [--res 900]
import bpy, sys, os, math, json
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
args = {}
i = 0
while i < len(argv):
    if argv[i].startswith('--'): args[argv[i][2:]] = argv[i + 1] if i + 1 < len(argv) else ''; i += 2
    else: i += 1
glb = os.path.abspath(args['glb']); out = os.path.abspath(args['out']); view = args.get('view', 'hero'); H = float(args.get('height', '10'))
samples = int(args.get('samples', '28')); res = int(args.get('res', '900'))
os.makedirs(os.path.dirname(out), exist_ok=True)

# clean scene
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
if scene.world is None: scene.world = bpy.data.worlds.new('World')
world = scene.world; world.use_nodes = True
bg = world.node_tree.nodes.get('Background')
bg.inputs[0].default_value = (0.42, 0.60, 0.86, 1.0); bg.inputs[1].default_value = 0.75

# import
bpy.ops.import_scene.gltf(filepath=glb)
objs = [o for o in bpy.context.selected_objects if o.type == 'MESH']
# ground
bpy.ops.mesh.primitive_plane_add(size=120, location=(0, 0, 0))
ground = bpy.context.active_object; ground.name = 'PreviewGround'
gm = bpy.data.materials.new('PreviewGroundMat'); gm.use_nodes = True
gb = gm.node_tree.nodes.get('Principled BSDF'); gb.inputs['Base Color'].default_value = (0.16, 0.22, 0.10, 1); gb.inputs['Roughness'].default_value = 0.95
ground.data.materials.append(gm)

# sun
sun_data = bpy.data.lights.new('Sun', type='SUN'); sun_data.energy = 3.2; sun_data.angle = math.radians(3.0); sun_data.color = (1.0, 0.94, 0.86)
sun = bpy.data.objects.new('Sun', sun_data); scene.collection.objects.link(sun)
sun.rotation_euler = (math.radians(42), math.radians(8), math.radians(-38))

# fill area light for soft bounce
fill_data = bpy.data.lights.new('Fill', type='AREA'); fill_data.energy = 900; fill_data.size = 10; fill_data.color = (0.72, 0.82, 1.0)
fill = bpy.data.objects.new('Fill', fill_data); scene.collection.objects.link(fill); fill.location = (-8, -10, 7)
fill.rotation_euler = (Vector((0, 0, H * 0.5)) - fill.location).to_track_quat('-Z', 'Y').to_euler()

# camera
cam_data = bpy.data.cameras.new('Cam'); cam = bpy.data.objects.new('Cam', cam_data); scene.collection.objects.link(cam); scene.camera = cam
if view == 'hero':
    cam.location = (H * 0.62, -H * 1.28, H * 0.42); target = (0, 0, H * 0.50); cam_data.lens = 38
elif view == 'under':
    cam.location = (H * 0.14, -H * 0.30, 1.65); target = (0, 0, H * 0.58); cam_data.lens = 26
elif view == 'trunk':
    cam.location = (H * 0.24, -H * 0.42, 1.55); target = (0, 0, 1.25); cam_data.lens = 42
elif view == 'close':
    cam.location = (H * 0.26, -H * 0.42, H * 0.56); target = (H * 0.06, 0, H * 0.62); cam_data.lens = 62
else:
    cam.location = (H * 0.9, -H * 1.2, H * 0.45); target = (0, 0, H * 0.5); cam_data.lens = 35
cam.rotation_euler = (Vector(target) - cam.location).to_track_quat('-Z', 'Y').to_euler()
cam_data.clip_start = 0.05; cam_data.clip_end = 500

# render settings
scene.render.engine = 'CYCLES'
scene.cycles.samples = samples
scene.cycles.use_denoising = True
try: scene.cycles.device = 'CPU'
except Exception: pass
scene.render.resolution_x = res; scene.render.resolution_y = res; scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.view_settings.view_transform = 'AgX'
scene.render.filepath = out
bpy.ops.render.render(write_still=True)
print('RENDERED', out)
