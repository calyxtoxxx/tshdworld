import { Vector } from 'mathutils';
const S = C.scene;
const before = { objects: D.objects.items().map(([k, o]) => ({ name: o.name, verts: o.data ? (o.data.vertices ? o.data.vertices.length : null) : null, polys: o.data ? (o.data.polygons ? o.data.polygons.length : null) : null })), materials: D.materials.items().map(([k, m]) => k) };

// --- presentation stage built by Baku: ground, sun, fill and camera around the Blender-built keyaki ---
bpy.ops.mesh.primitive_plane_add({ size: 60, location: [0, 0, 0] });
const ground = C.object; ground.name = 'R4_StudyGround';
const gm = D.materials.new('R4_StudyGroundMat'); gm.use_nodes = true;
const gb = gm.node_tree.nodes.get('Principled BSDF');
gb.inputs.get('Base Color').default_value = [0.15, 0.20, 0.10, 1.0];
gb.inputs.get('Roughness').default_value = 0.95;
ground.data.materials.append(gm);

const sunData = D.lights.new('R4_Sun', 'SUN');
sunData.energy = 3.4; sunData.angle = Math.PI / 60; sunData.color = [1.0, 0.94, 0.86];
const sun = D.objects.new('R4_Sun', sunData); S.collection.objects.link(sun);
sun.rotation_euler = [42 * Math.PI / 180, 8 * Math.PI / 180, -38 * Math.PI / 180];
const fillData = D.lights.new('R4_Fill', 'AREA');
fillData.energy = 900; fillData.size = 10; fillData.color = [0.72, 0.82, 1.0];
const fill = D.objects.new('R4_Fill', fillData); S.collection.objects.link(fill);
fill.location = [-8, -10, 7];
const aim = new Vector([0, 0, 4.2]).sub(fill.location).to_track_quat('-Z', 'Y').to_euler();
fill.rotation_euler = aim;

const camData = D.cameras.new('R4_StudyCam');
const cam = D.objects.new('R4_StudyCam', camData); S.collection.objects.link(cam); S.camera = cam;
cam.location = [5.4, -10.8, 4.3];
cam.rotation_euler = new Vector([0, 0, 4.2]).sub(cam.location).to_track_quat('-Z', 'Y').to_euler();
camData.lens = 38; camData.clip_start = 0.05; camData.clip_end = 300;

S.render.engine = 'CYCLES';
S.cycles.samples = 24; S.cycles.use_denoising = true;
S.render.resolution_x = 900; S.render.resolution_y = 900; S.render.resolution_percentage = 100;
try { S.view_settings.view_transform = 'AgX'; } catch (e) {}
if (!S.world) S.world = D.worlds.new('R4_World');
S.world.use_nodes = true;
const bg = S.world.node_tree.nodes.get('Background');
if (bg) { bg.inputs[0].default_value = [0.42, 0.60, 0.86, 1.0]; bg.inputs[1].default_value = 0.75; }

await ba.session.save({ path: 'F:/tshdworld/docs/r4/blender/keyaki_showcase_r4.blend' });
const sheet = await ba.render.contact_sheet({
  path: 'F:/tshdworld/docs/r4/studies/keyaki_baku_sheet.png', preset: 'workbench', tile_width: 520, tile_height: 520,
  views: [
    { label: 'Hero', location: [5.4, -10.8, 4.3], target: [0, 0, 4.2], lens: 38 },
    { label: 'Canopy from below', location: [1.0, -2.2, 1.65], target: [0, 0, 4.8], lens: 24 },
    { label: 'Trunk & roots', location: [1.8, -2.6, 1.5], target: [0, 0, 1.2], lens: 40 },
  ],
});
return { before, sheetPath: sheet.path || sheet };
