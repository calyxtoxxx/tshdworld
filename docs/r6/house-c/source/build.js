
// R6 House C - production Blender scene builder (Baku Psychoscript / bpy 5.3)
import bpy from 'bpy';
import { Vector } from 'mathutils';
const ROOT = 'F:/tshdworld';
const OUT = ROOT + '/docs/r6/house-c';
const TEX = ROOT + '/public/assets/textures';
const rad = Math.PI/180;
const sin = Math.sin, cos = Math.cos, tan = Math.tan, hypot = Math.hypot;

// ---------- scene reset ----------
if (bpy.data.objects.length) {
  for (const o of Array.from(bpy.data.objects)) bpy.data.objects.remove(o, {do_unlink:true});
}
for (const c of Array.from(bpy.data.collections)) bpy.data.collections.remove(c);
for (const collName of ['meshes','materials','images','lights','cameras','worlds','node_groups','curves','textures']) {
  const col = bpy.data[collName]; if (!col) continue;
  for (const d of Array.from(col)) { try { col.remove(d); } catch(e) {} }
}
const scene = bpy.context.scene;
scene.name = 'HouseC_R6';
scene.unit_settings.system = 'METRIC';
scene.unit_settings.scale_length = 1.0;

// ---------- collections ----------
function coll(name, parent=null){
  const c = bpy.data.collections.new(name);
  if (parent) parent.children.link(c); else scene.collection.children.link(c);
  return c;
}
const cRoot = coll('HouseC');
const cStruct = coll('HC_Structure', cRoot);
const cRoof = coll('HC_Roof', cRoot);
const cOpen = coll('HC_Openings', cRoot);
const cDetail = coll('HC_Details', cRoot);
const cStage = coll('Stage_Preview');
const cRef = coll('Reference_Sources');

// ---------- images / materials ----------
const gltfGroupName = 'glTF Material Output';
let gltfGroup = bpy.data.node_groups.get(gltfGroupName);
if (!gltfGroup) {
  gltfGroup = bpy.data.node_groups.new(gltfGroupName, 'ShaderNodeTree');
  gltfGroup.interface.new_socket({name:'Occlusion', in_out:'INPUT', socket_type:'NodeSocketFloat'});
  const gi = gltfGroup.nodes.new('NodeGroupInput');
  const go = gltfGroup.nodes.new('NodeGroupOutput');
  gltfGroup.links.new(gi.outputs[0], go.inputs[0]);
}
const imgCache = {};
function loadImg(asset, map){
  const key = asset + '/' + map;
  if (imgCache[key]) return imgCache[key];
  const im = bpy.data.images.load(TEX + '/' + asset + '/' + map + '.jpg');
  im.colorspace_settings.name = (map === 'diff') ? 'sRGB' : 'Non-Color';
  im.pack();
  imgCache[key] = im;
  return im;
}
async function tintedImage(asset, name, size, tint){
  const im = bpy.data.images.load(TEX + '/' + asset + '/diff.jpg');
  im.scale(size, size);
  const n = size*size*4; const px = new Float32Array(n); im.pixels.foreach_get(px);
  for (let i=0;i<n;i+=4){ px[i]=Math.min(1,px[i]*tint[0]); px[i+1]=Math.min(1,px[i+1]*tint[1]); px[i+2]=Math.min(1,px[i+2]*tint[2]); }
  im.pixels.foreach_set(px);
  const path = OUT + '/_tex/' + name + '.png';
  await ba.image.save({image: im.name, path: path});
  const out = bpy.data.images.load(path);
  out.name = name; out.colorspace_settings.name = 'sRGB'; out.pack();
  return out;
}
async function makePlasterTexture(name, size, seed){
  function hash(ix,iy){ let h = (ix*374761393 + iy*668265263 + seed*1442695041) | 0; h = (h ^ (h>>>13)) * 1274126177 | 0; h = h ^ (h>>>16); return ((h>>>0) % 100000) / 100000; }
  function vnoise(x,y,per){
    const ix=Math.floor(x), iy=Math.floor(y), fx=x-ix, fy=y-iy;
    const sx=fx*fx*(3-2*fx), sy=fy*fy*(3-2*fy);
    const x0=((ix%per)+per)%per, x1=((ix+1)%per+per)%per, y0=((iy%per)+per)%per, y1=((iy+1)%per+per)%per;
    const a=hash(x0,y0), b=hash(x1,y0), c=hash(x0,y1), d=hash(x1,y1);
    return a*(1-sx)*(1-sy)+b*sx*(1-sy)+c*(1-sx)*sy+d*sx*sy;
  }
  const im = bpy.data.images.new(name, size, size, {alpha:false});
  const px = new Float32Array(size*size*4);
  // tileable fbm at period 4,8,16,32,64 over full texture
  const octs=[[4,0.42],[8,0.25],[16,0.16],[32,0.10],[64,0.07]];
  for (let y=0;y<size;y++) for (let x=0;x<size;x++){
    const u=x/size, v=y/size; let n=0, amp=0;
    for (const [per,w] of octs){ n += w*vnoise(u*per, v*per, per); amp += w; }
    n/=amp; // 0..1
    const fine = (hash(x,y)-0.5)*0.035;
    const t = Math.min(1, Math.max(0, (n-0.22)/0.56));
    // sand -> ochre darker mottles
    let r = 0.80*(1-t) + 0.61*t, g = 0.70*(1-t) + 0.52*t, b = 0.53*(1-t) + 0.37*t;
    // occasional darker damp speckles
    const sp = hash(x*3+7, y*5+11);
    if (sp > 0.9975) { r*=0.80; g*=0.80; b*=0.80; }
    const i=(y*size+x)*4; px[i]=Math.min(1,r+fine); px[i+1]=Math.min(1,g+fine*0.9); px[i+2]=Math.min(1,b+fine*0.7); px[i+3]=1;
  }
  im.pixels.foreach_set(px);
  im.colorspace_settings.name='sRGB';
  const path = OUT + '/_tex/' + name + '.png';
  await ba.image.save({image: im.name, path: path});
  const out = bpy.data.images.load(path); out.name = name; out.colorspace_settings.name='sRGB'; out.pack();
  return out;
}
function texMat(name, asset, opts={}) {
  const m = bpy.data.materials.new(name); m.use_nodes = true;
  const nt = m.node_tree, bs = nt.nodes.get('Principled BSDF');
  bs.location = [0,0];
  const tc = nt.nodes.new('ShaderNodeTexImage'); tc.image = opts.diffImage || loadImg(asset,'diff'); tc.location = [-700,350];
  nt.links.new(tc.outputs.get('Color'), bs.inputs.get('Base Color'));
  const ta = nt.nodes.new('ShaderNodeTexImage'); ta.image = loadImg(asset,'arm'); ta.location = [-700,20];
  const sep = nt.nodes.new('ShaderNodeSeparateColor'); sep.location = [-380,20];
  nt.links.new(ta.outputs.get('Color'), sep.inputs.get('Color'));
  nt.links.new(sep.outputs.get('Green'), bs.inputs.get('Roughness'));
  nt.links.new(sep.outputs.get('Blue'), bs.inputs.get('Metallic'));
  const gn = nt.nodes.new('ShaderNodeGroup'); gn.node_tree = gltfGroup; gn.location = [0,220];
  nt.links.new(sep.outputs.get('Red'), gn.inputs.get('Occlusion'));
  const tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = loadImg(asset,'nor_gl'); tn.location = [-700,-300];
  const nm = nt.nodes.new('ShaderNodeNormalMap'); nm.location = [-380,-300];
  nm.inputs.get('Strength').default_value = opts.normal ?? 1.0;
  nt.links.new(tn.outputs.get('Color'), nm.inputs.get('Color'));
  nt.links.new(nm.outputs.get('Normal'), bs.inputs.get('Normal'));
  if (opts.roughMul !== undefined) {
    const mul = nt.nodes.new('ShaderNodeMath'); mul.operation='MULTIPLY'; mul.location=[-160,20];
    mul.inputs[1].default_value = opts.roughMul;
    nt.links.new(sep.outputs.get('Green'), mul.inputs[0]);
    nt.links.new(mul.outputs[0], bs.inputs.get('Roughness'));
  }
  m['source_asset'] = asset + ' (Poly Haven, CC0-1.0)';
  return m;
}
function plainMat(name, color, rough=0.6, metal=0.0, opts={}) {
  const m = bpy.data.materials.new(name); m.use_nodes = true;
  const bs = m.node_tree.nodes.get('Principled BSDF');
  bs.inputs.get('Base Color').default_value = [color[0],color[1],color[2],1];
  bs.inputs.get('Roughness').default_value = rough;
  bs.inputs.get('Metallic').default_value = metal;
  if (opts.alpha !== undefined) { bs.inputs.get('Alpha').default_value = opts.alpha; }
  if (opts.transmission !== undefined) { bs.inputs.get('Transmission Weight').default_value = opts.transmission; }
  if (opts.ior !== undefined) { bs.inputs.get('IOR').default_value = opts.ior; }
  if (opts.emission !== undefined) { bs.inputs.get('Emission Color').default_value = [color[0],color[1],color[2],1]; bs.inputs.get('Emission Strength').default_value = opts.emission; }
  if (opts.alpha !== undefined) {
    try { m.blend_method = 'BLEND'; } catch(e) {}
    try { m.surface_render_method = 'DITHERED'; } catch(e) {}
  }
  return m;
}

const plasterDiff = bpy.data.images.load(OUT + '/source/hc_sand_plaster_diff.png');
plasterDiff.name = 'hc_sand_plaster_diff'; plasterDiff.colorspace_settings.name = 'sRGB'; plasterDiff.pack();
function plasterMat(name, img){
  const m = bpy.data.materials.new(name); m.use_nodes = true;
  const nt = m.node_tree, bs = nt.nodes.get('Principled BSDF');
  const tc = nt.nodes.new('ShaderNodeTexImage'); tc.image = img; tc.location=[-600,200];
  nt.links.new(tc.outputs.get('Color'), bs.inputs.get('Base Color'));
  bs.inputs.get('Roughness').default_value = 0.9;
  const bump = nt.nodes.new('ShaderNodeBump'); bump.inputs.get('Strength').default_value = 0.25; bump.inputs.get('Distance').default_value = 0.02; bump.location=[-250,-250];
  nt.links.new(tc.outputs.get('Color'), bump.inputs.get('Height'));
  nt.links.new(bump.outputs.get('Normal'), bs.inputs.get('Normal'));
  m['source_asset'] = 'Procedurally generated sand plaster (R6), not an external scan';
  return m;
}
const M = {
  plaster: plasterMat('M_Plaster_Sand', plasterDiff),
  concrete: texMat('M_Plinth_Concrete', 'brushed_concrete', {normal:0.8}),
  woodDark: texMat('M_Timber_Dark', 'dark_wooden_planks', {normal:1.0}),
  woodWarm: texMat('M_Timber_Cedar', 'japanese_cedar_planks', {normal:1.0}),
  roofTile: texMat('M_Roof_Kawara', 'roof_tiles_14', {normal:1.15}),
  frame: plainMat('M_Frame_Bronze', [0.085,0.055,0.035], 0.38, 0.75),
  glass: plainMat('M_Glass_Clear', [0.62,0.72,0.74], 0.06, 0.0, {alpha:0.36, transmission:0.85, ior:1.45}),
  glassFrost: plainMat('M_Glass_Frosted', [0.78,0.80,0.78], 0.42, 0.0, {alpha:0.86, transmission:0.25, ior:1.45}),
  interior: plainMat('M_Interior_Dark', [0.045,0.038,0.032], 0.9, 0.0),
  curtain: plainMat('M_Curtain_Cream', [0.62,0.55,0.42], 0.92, 0.0),
  curtainB: plainMat('M_Curtain_Ochre', [0.50,0.41,0.29], 0.92, 0.0),
  metal: plainMat('M_Gutter_Metal', [0.20,0.21,0.21], 0.42, 0.85),
  plate: plainMat('M_Nameplate', [0.72,0.66,0.52], 0.55, 0.0),
  ground: plainMat('M_Stage_Gravel', [0.36,0.34,0.27], 0.95, 0.0),
};
// make two-sided where thin/glass
for (const k of ['glass','glassFrost','curtain','curtainB','interior']) { M[k].use_backface_culling = false; }

// ---------- mesh builder ----------
const parts = {};
function part(name, mat, opts={}) {
  if (!parts[name]) parts[name] = {name, mat, verts:[], faces:[], uvs:[], smooth: !!opts.smooth, coll: opts.coll || cStruct};
  return parts[name];
}
function addPiece(p, verts, faces, fuvs) {
  const off = p.verts.length;
  for (let i=0;i<verts.length;i++) p.verts.push(verts[i]);
  const flatUV = fuvs.length > 0 && typeof fuvs[0][0] === 'number';
  for (let f=0; f<faces.length; f++) {
    p.faces.push(faces[f].map(i=>i+off));
  }
  if (flatUV) { for (const uv of fuvs) p.uvs.push(uv); }
  else { for (let f=0; f<faces.length; f++) for (const uv of fuvs[f]) p.uvs.push(uv); }
}
function worldUV(pt, n, s) {
  const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
  if (ax >= ay && ax >= az) return [pt[1]*s, pt[2]*s];
  if (ay >= ax && ay >= az) return [pt[0]*s, pt[2]*s];
  return [pt[0]*s, pt[1]*s];
}
// axis aligned box from basis (O,U,V,W), local u,v,w intervals
function boxBasis(p, O, U, V, W, u0,u1, v0,v1, w0,w1, uvS=1, smoothUV=false) {
  const pt = (u,v,w)=>[O[0]+U[0]*u+V[0]*v+W[0]*w, O[1]+U[1]*u+V[1]*v+W[1]*w, O[2]+U[2]*u+V[2]*v+W[2]*w];
  const c = [];
  for (const u of [u0,u1]) for (const v of [v0,v1]) for (const w of [w0,w1]) c.push(pt(u,v,w));
  // index = (u?4:0)+(v?2:0)+(w?1:0)
  const quads = [
    {idx:[0,1,3,2], n:[-W[0],-W[1],-W[2]]}, // w0 face normal -W
    {idx:[4,5,7,6], n:[W[0],W[1],W[2]]},    // w1
    {idx:[0,1,5,4], n:[-V[0],-V[1],-V[2]]}, // v0
    {idx:[2,3,7,6], n:[V[0],V[1],V[2]]},    // v1
    {idx:[0,2,6,4], n:[-U[0],-U[1],-U[2]]}, // u0
    {idx:[1,3,7,5], n:[U[0],U[1],U[2]]},    // u1
  ];
  const verts = quads.map(q=>q.idx.map(i=>c[i]));
  const faces = quads.map((q,i)=>[0,1,2,3]);
  const uvs = quads.map(q=> q.idx.map(i=>worldUV(c[i], q.n, uvS)));
  // addPiece expects flat verts + global face indices; easier custom append:
  const off = p.verts.length;
  for (const q of quads) for (const i of q.idx) p.verts.push(c[i]);
  for (let k=0;k<6;k++) { p.faces.push([off+k*4, off+k*4+1, off+k*4+2, off+k*4+3]); for (const uv of uvs[k]) p.uvs.push(uv); }
}
// axis-aligned world box
function box(p, x0,x1,y0,y1,z0,z1, uvS=1) {
  boxBasis(p, [0,0,0], [1,0,0], [0,1,0], [0,0,1], x0,x1,y0,y1,z0,z1, uvS);
}
// oriented box: center, axes ex,ey,ez right-handed, half extents hu,hv,hw
function obox(p, center, ex, ey, ez, hu,hv,hw, uvS=1) {
  const pt=(u,v,w)=>[center[0]+ex[0]*u+ey[0]*v+ez[0]*w, center[1]+ex[1]*u+ey[1]*v+ez[1]*w, center[2]+ex[2]*u+ey[2]*v+ez[2]*w];
  const c=[];
  for (const u of [-hu,hu]) for (const v of [-hv,hv]) for (const w of [-hw,hw]) c.push(pt(u,v,w));
  const quads = [
    {idx:[0,1,3,2], n:[-ez[0],-ez[1],-ez[2]]},
    {idx:[4,5,7,6], n:ez},
    {idx:[0,1,5,4], n:[-ey[0],-ey[1],-ey[2]]},
    {idx:[2,3,7,6], n:ey},
    {idx:[0,2,6,4], n:[-ex[0],-ex[1],-ex[2]]},
    {idx:[1,3,7,5], n:ex},
  ];
  const off = p.verts.length;
  for (let k=0;k<6;k++) {
    const q=quads[k];
    // UV: project local coords scaled
    const luv = [[-hu,-hv],[hu,-hv],[hu,hv],[-hu,hv]];
    const uv2 = (k===0||k===1)?[[-hu,-hv],[hu,-hv],[hu,hv],[-hu,hv]]:(k===2||k===3)?[[-hu,-hw],[hu,-hw],[hu,hw],[-hu,hw]]:[[-hv,-hw],[hv,-hw],[hv,hw],[-hv,hw]];
    for (let j=0;j<4;j++) p.verts.push(c[q.idx[j]]);
    p.faces.push([off+k*4, off+k*4+1, off+k*4+2, off+k*4+3]);
    for (let j=0;j<4;j++) p.uvs.push([uv2[j][0]*uvS, uv2[j][1]*uvS]);
  }
}
function cylinder(p, p0, p1, r, segs=10, uvS=1, caps=true) {
  const ax=[p1[0]-p0[0],p1[1]-p0[1],p1[2]-p0[2]];
  const L=Math.hypot(...ax); const d=ax.map(v=>v/L);
  let up=[0,0,1]; if (Math.abs(d[2])>0.95) up=[0,1,0];
  let e1=[d[1]*up[2]-d[2]*up[1], d[2]*up[0]-d[0]*up[2], d[0]*up[1]-d[1]*up[0]];
  const l1=Math.hypot(...e1); e1=e1.map(v=>v/l1);
  const e2=[d[1]*e1[2]-d[2]*e1[1], d[2]*e1[0]-d[0]*e1[2], d[0]*e1[1]-d[1]*e1[0]];
  const ring=(base)=>Array.from({length:segs},(_,i)=>{const a=i/segs*2*Math.PI; return [base[0]+(e1[0]*cos(a)+e2[0]*sin(a))*r, base[1]+(e1[1]*cos(a)+e2[1]*sin(a))*r, base[2]+(e1[2]*cos(a)+e2[2]*sin(a))*r];});
  const A=ring(p0), B=ring(p1);
  const off=p.verts.length;
  for (const q of A) p.verts.push(q); for (const q of B) p.verts.push(q);
  for (let i=0;i<segs;i++) { const j=(i+1)%segs;
    p.faces.push([off+i, off+j, off+segs+j, off+segs+i]);
    const u0=i/segs, u1=(i+1)/segs;
    p.uvs.push([u0*L*uvS,0],[u1*L*uvS,0],[u1*L*uvS,L*uvS],[u0*L*uvS,L*uvS]);
  }
  if (caps) {
    const addCap=(ringArr, flip)=>{
      const ci=p.verts.length; for (const q of ringArr) p.verts.push(q);
      for (let i=1;i<segs-1;i++) { p.faces.push(flip?[ci,ci+i+1,ci+i]:[ci,ci+i,ci+i+1]); for(let k=0;k<3;k++) p.uvs.push([0.5,0.5]); }
    };
    addCap(A, false); addCap(B, true);
  }
}

// ---------- dimensions ----------
const W=9, D=7.5, hx=W/2, hy=D/2, PL=0.40, topY=3.05, wallT=0.18;
const pitch=25*rad, tp=tan(pitch), cp=cos(pitch), sp=sin(pitch);
const over=0.62, roofW=W+1.1, rhw=roofW/2;
const ridgeTop=3.10 + hy*tp;            // reference deck top at ridge
const run=hy+over, slopeLen=run/cp;
const eaveZ=ridgeTop - run*tp;           // reference surface at eave
const UV = {plaster:1/1.8, concrete:1/2.5, dark:1/2.0, cedar:1/1.13, tile:1/1.5};

// roof slope frame per side (sy=-1 front(-Y), +1 back(+Y))
function roofBasis(sy){
  const T=[0, sy*cp, -sp], N=[0, sy*sp, cp], E=[1,0,0], UY=[-T[0],-T[1],-T[2]];
  return {T,N,E,UY,R:[0,0,ridgeTop]};
}
function roofPt(B, x, s, h){ return [x, B.R[1]+B.T[1]*s+B.N[1]*h, B.R[2]+B.T[2]*s+B.N[2]*h]; }

// ---------- collections/parts ----------
const pPlinth = part('Plinth_Concrete', M.concrete, {coll:cStruct});
const pPlaster = part('Walls_Plaster', M.plaster, {coll:cStruct});
const pTimber = part('Timber_DarkFrame', M.woodDark, {coll:cStruct});
const pTimberW = part('Timber_Cedar', M.woodWarm, {coll:cStruct});
const pSteps = part('Entrance_Steps', M.concrete, {coll:cStruct});
const pDeck = part('Roof_Deck', M.woodDark, {coll:cRoof});
const pRafters = part('Roof_Rafters', M.woodWarm, {coll:cRoof});
const pPan = part('Roof_PanTiles', M.roofTile, {coll:cRoof, smooth:true});
const pCover = part('Roof_CoverTiles', M.roofTile, {coll:cRoof, smooth:true});
const pEaveCaps = part('Roof_EaveCaps', M.roofTile, {coll:cRoof, smooth:true});
const pRidge = part('Roof_Ridge', M.roofTile, {coll:cRoof, smooth:false});
const pBarge = part('Roof_Bargeboards', M.woodDark, {coll:cRoof});
const pFascia = part('Roof_Fascia', M.woodDark, {coll:cRoof});
const pGutter = part('Rain_Gutter', M.metal, {coll:cDetail, smooth:true});
const pFrame = part('Openings_Frames', M.frame, {coll:cOpen});
const pSil = part('Openings_Sills', M.woodDark, {coll:cOpen});
const pGlass = part('Openings_Glass_Clear', M.glass, {coll:cOpen});
const pGlassF = part('Openings_Glass_Frosted', M.glassFrost, {coll:cOpen});
const pInterior = part('Openings_Backing', M.interior, {coll:cOpen});
const pCurtain = part('Openings_Curtains', M.curtain, {coll:cOpen});
const pCurtainB = part('Openings_Curtains_Inner', M.curtainB, {coll:cOpen});
const pPlate = part('Nameplate', M.plate, {coll:cDetail});

// ---------- plinth ----------
box(pPlinth, -hx-0.085, hx+0.085, -hy-0.085, hy+0.085, -0.08, 0.30, UV.concrete);
box(pPlinth, -hx-0.115, hx+0.115, -hy-0.115, hy+0.115, 0.30, 0.40, UV.concrete);

// ---------- wall faces with real openings ----------
const faces = {
  front: {O:[0,-hy,0], U:[1,0,0], V:[0,0,1], W:[0,-1,0], name:'Front(+Z glTF)'},
  back:  {O:[0, hy,0], U:[-1,0,0], V:[0,0,1], W:[0,1,0], name:'Back'},
  xplus: {O:[ hx,0,0], U:[0,1,0], V:[0,0,1], W:[1,0,0], name:'Side+X'},
  xminus:{O:[-hx,0,0], U:[0,-1,0], V:[0,0,1], W:[-1,0,0], name:'Side-X'},
};
// opening definitions in (u,v) wall coordinates
const O_front = [
  {id:'door', u0:-3.1,u1:-0.7, v0:0.40,v1:2.40, kind:'door', panes:3},
  {id:'win_mid', u0:0.60,u1:2.10, v0:1.25,v1:2.40, kind:'window', panes:2, curtain:'mid'},
  {id:'win_right', u0:3.00,u1:3.85, v0:1.25,v1:2.40, kind:'window', panes:2, frosted:true},
];
const O_back = [ {id:'win_back', u0:-2.10,u1:-0.90, v0:1.50,v1:2.50, kind:'window', panes:2, curtain:'back'} ];
const O_xplus = [ {id:'win_xplus', u0:-1.65,u1:-0.35, v0:1.30,v1:2.35, kind:'window', panes:2, curtain:'sidex'} ];
const O_xminus = [ {id:'win_xminus', u0:-1.10,u1:0.10, v0:1.30,v1:2.30, kind:'window', panes:2, frosted:true} ];
const faceOpenings = {front:O_front, back:O_back, xplus:O_xplus, xminus:O_xminus};

function uniqSorted(a){ return Array.from(new Set(a.map(x=>Math.round(x*1e6)/1e6))).sort((p,q)=>p-q); }
function buildWallBoxes(faceKey, aMin, aMax) {
  const F=faces[faceKey], ops=faceOpenings[faceKey];
  const uc=uniqSorted([aMin,aMax, ...ops.flatMap(o=>[o.u0,o.u1])]);
  for (let i=0;i<uc.length-1;i++){
    const ua=uc[i], ub=uc[i+1]; if (ub-ua<1e-5) continue; const um=(ua+ub)/2;
    const vc=uniqSorted([PL, topY, ...ops.filter(o=>um>o.u0 && um<o.u1).flatMap(o=>[o.v0,o.v1])]);
    for (let j=0;j<vc.length-1;j++){
      const va=vc[j], vb=vc[j+1]; if (vb-va<1e-5) continue; const vm=(va+vb)/2;
      const inside = ops.some(o=> um>o.u0-1e-6 && um<o.u1+1e-6 && vm>o.v0-1e-6 && vm<o.v1+1e-6);
      if (inside) continue;
      boxBasis(pPlaster, F.O, F.U, F.V, F.W, ua,ub, va,vb, -wallT, 0, UV.plaster);
    }
  }
}
buildWallBoxes('front', -hx, hx);
buildWallBoxes('back', -hx, hx);
buildWallBoxes('xplus', -hy, hy);
buildWallBoxes('xminus', -hy, hy);

// ---------- gable walls (triangular prisms, plaster) ----------
function gablePrism(sx){
  const xIn = sx>0 ? hx-0.01 : -hx-0.10;
  const xOut = sx>0 ? hx+0.10 : -hx+0.01;
  const apexZ = ridgeTop - 0.065;
  const facesDef = [
    // outer triangle at xOut
    {idx:[[xOut,-hy,topY],[xOut,hy,topY],[xOut,0,apexZ]], n:[sx,0,0]},
    // inner triangle at xIn (reverse)
    {idx:[[xIn,-hy,topY],[xIn,0,apexZ],[xIn,hy,topY]], n:[-sx,0,0]},
  ];
  const off=pPlaster.verts.length;
  let vi=off;
  for (const fd of facesDef){
    for (const pt of fd.idx) pPlaster.verts.push(pt);
    pPlaster.faces.push([vi,vi+1,vi+2]);
    for (const pt of fd.idx) pPlaster.uvs.push([ (pt[1])/1.8, pt[2]/1.8 ]);
    vi+=3;
  }
  // three side quads: bottom and two sloped edges
  const quads=[
    [[xIn,-hy,topY],[xOut,-hy,topY],[xOut,hy,topY],[xIn,hy,topY]],
    [[xIn,hy,topY],[xOut,hy,topY],[xOut,0,apexZ],[xIn,0,apexZ]],
    [[xOut,-hy,topY],[xIn,-hy,topY],[xIn,0,apexZ],[xOut,0,apexZ]],
  ];
  for (const q of quads){ for (const pt of q) pPlaster.verts.push(pt); pPlaster.faces.push([vi,vi+1,vi+2,vi+3]); for (const pt of q) pPlaster.uvs.push([pt[0]/1.8+pt[1]/1.8, pt[2]/1.8]); vi+=4; }
}
gablePrism(1); gablePrism(-1);

// ---------- timber frame ----------
// corner posts
for (const sx of [-1,1]) for (const sy of [-1,1]) {
  const cx=sx*(hx-0.01), cy=sy*(hy-0.01);
  box(pTimber, cx-0.08,cx+0.08, cy-0.08,cy+0.08, PL, topY+0.02, UV.dark);
}
// top plates all around (proud of plaster)
for (const sy of [-1,1]) { const y0=sy*hy; box(pTimber, -hx-0.10, hx+0.10, Math.min(y0-0.04, y0+sy*0.07), Math.max(y0-0.04, y0+sy*0.07), 2.93, 3.05, UV.dark); }
for (const sx of [-1,1]) { const x0=sx*hx; box(pTimber, Math.min(x0-0.04, x0+sx*0.07), Math.max(x0-0.04, x0+sx*0.07), -hy-0.10, hy+0.10, 2.93, 3.05, UV.dark); }
// mid rail z ~ 1.00 (front broken at door)
for (const sy of [-1,1]) {
  const y0=sy*hy;
  const spans = sy<0 ? [[-hx-0.05, -3.18],[-0.62, hx+0.05]] : [[-hx-0.05,hx+0.05]];
  for (const [a,b] of spans) {
    const ya=Math.min(y0, y0+sy*0.045), yb=Math.max(y0, y0+sy*0.045);
    box(pTimber, a,b, ya,yb, 0.97, 1.06, UV.dark);
  }
}
for (const sx of [-1,1]) { const x0=sx*hx; box(pTimber, Math.min(x0,x0+sx*0.045), Math.max(x0,x0+sx*0.045), -hy-0.05, hy+0.05, 0.97,1.06, UV.dark); }
// sill belt z 0.40..0.49 (front broken at door)
for (const sy of [-1,1]) {
  const y0=sy*hy;
  const spans = sy<0 ? [[-hx-0.05, -3.14],[-0.66, hx+0.05]] : [[-hx-0.05,hx+0.05]];
  for (const [a,b] of spans) {
    const ya=Math.min(y0, y0+sy*0.045), yb=Math.max(y0, y0+sy*0.045);
    box(pTimber, a,b, ya,yb, 0.40, 0.49, UV.dark);
  }
}
for (const sx of [-1,1]) { const x0=sx*hx; box(pTimber, Math.min(x0,x0+sx*0.045), Math.max(x0,x0+sx*0.045), -hy-0.05, hy+0.05, 0.40,0.49, UV.dark); }
// exposed quarter posts on faces (avoids openings)
const qposts = {
  front: [-0.56, 0.44, 2.42, 4.08],
  back: [-1.50, 0.42, 2.70],
  xplus: [-2.45, 0.25, 1.95],
  xminus: [-1.55, 1.95],
};
for (const key of Object.keys(qposts)) {
  const F=faces[key];
  for (const u of qposts[key]) {
    boxBasis(pTimber, F.O,F.U,F.V,F.W, u-0.055,u+0.055, PL, 2.93, 0, 0.042, UV.dark);
  }
}

// gable timber (tie / king post / collar / struts / louver vent)
for (const sx of [-1,1]) {
  const xo = sx*(hx+0.125);
  // tie beam across gable above plate
  box(pTimber, sx>0?hx+0.09:-hx-0.14, sx>0?hx+0.14:-hx-0.09, -hy-0.04, hy+0.04, 3.06, 3.19, UV.dark);
  // king post
  box(pTimber, sx>0?hx+0.085:-hx-0.155, sx>0?hx+0.155:-hx-0.085, -0.065, 0.065, 3.12, 4.45, UV.dark);
  // collar beam
  box(pTimber, sx>0?hx+0.085:-hx-0.15, sx>0?hx+0.15:-hx-0.085, -1.62, 1.62, 3.86, 3.98, UV.dark);
  // diagonal struts (in YZ plane)
  for (const sy of [-1,1]) {
    const p0=[xo, sy*1.50, 3.19], p1=[xo, sy*0.06, 3.88];
    const dy=p1[1]-p0[1], dz=p1[2]-p0[2], L=Math.hypot(dy,dz);
    const ey=[0,dy/L,dz/L], ex=[1,0,0], ez=[ex[1]*ey[2]-ex[2]*ey[1], ex[2]*ey[0]-ex[0]*ey[2], ex[0]*ey[1]-ex[1]*ey[0]];
    obox(pTimber, [(xo+ (sx>0?0.0:0.0)), (p0[1]+p1[1])/2, (p0[2]+p1[2])/2], ex, ey, ez, 0.035, L/2, 0.05, UV.dark);
  }
  // louver vent frame + slats
  const vx = sx*(hx+0.13);
  box(pInterior, Math.min(vx,vx+sx*0.03), Math.max(vx,vx+sx*0.03), -0.27, 0.27, 4.00, 4.30, 1);
  for (let k=0;k<5;k++) {
    const z=4.03+k*0.055;
    box(pTimberW, Math.min(vx,vx+sx*0.065), Math.max(vx,vx+sx*0.065), -0.255, 0.255, z, z+0.032, UV.cedar);
  }
  box(pTimber, Math.min(vx-0.01,vx+sx*0.075), Math.max(vx-0.01,vx+sx*0.075), -0.30, 0.30, 3.98, 4.015, UV.dark);
  box(pTimber, Math.min(vx-0.01,vx+sx*0.075), Math.max(vx-0.01,vx+sx*0.075), -0.30, 0.30, 4.285, 4.32, UV.dark);
  for (const yy of [-0.30,0.30]) box(pTimber, Math.min(vx-0.01,vx+sx*0.075), Math.max(vx-0.01,vx+sx*0.075), yy-0.02, yy+0.02, 3.98, 4.32, UV.dark);
}

// ---------- openings assemblies ----------
function addOpening(faceKey, o) {
  const F=faces[faceKey];
  const B=(u0,u1,v0,v1,w0,w1,uvS)=>boxBasis(pFrame, F.O,F.U,F.V,F.W, u0,u1,v0,v1,w0,w1, uvS);
  const fw=0.055;
  // outer frame (deep reveal + proud nose)
  B(o.u0, o.u0+fw, o.v0, o.v1, -0.15, 0.014, 1);
  B(o.u1-fw, o.u1, o.v0, o.v1, -0.15, 0.014, 1);
  B(o.u0+fw, o.u1-fw, o.v1-fw, o.v1, -0.15, 0.014, 1);
  B(o.u0+fw, o.u1-fw, o.v0, o.v0+fw, -0.15, 0.014, 1);
  const in0=o.u0+fw, in1=o.u1-fw, inW=in1-in0;
  // mullions
  for (let k=1;k<o.panes;k++) {
    const uc=in0+inW*k/o.panes;
    B(uc-0.024, uc+0.024, o.v0+fw, o.v1-fw, -0.135, -0.03, 1);
  }
  // door kick panel / rails
  let glassV0=o.v0+fw, glassV1=o.v1-fw;
  if (o.kind==='door') {
    glassV0=o.v0+0.60;
    B(in0, in1, o.v0+fw, glassV0, -0.115, -0.055, 1);
    B(in0, in1, glassV0-0.045, glassV0, -0.13, -0.04, 1);
    // threshold
    boxBasis(pSil, F.O,F.U,F.V,F.W, o.u0,o.u1, o.v0,o.v0+0.045, -0.02,0.025, UV.dark);
  } else {
    // exterior timber sill
    boxBasis(pSil, F.O,F.U,F.V,F.W, o.u0-0.09,o.u1+0.09, o.v0-0.05,o.v0, 0,0.085, UV.dark);
  }
  // glass sheet (single plane box in the recess)
  const gp = o.frosted ? pGlassF : pGlass;
  boxBasis(gp, F.O,F.U,F.V,F.W, in0-0.005,in1+0.005, glassV0-0.005,glassV1+0.005, -0.095,-0.085, 1);
  // interior dark backing (deep reveal)
  boxBasis(pInterior, F.O,F.U,F.V,F.W, o.u0-0.03,o.u1+0.03, o.v0-0.03,o.v1+0.03, -0.175,-0.168, 1);
  // curtains just behind the glass
  if (o.curtain) {
    const gv0=glassV0, gv1=glassV1;
    if (o.curtain==='door') {
      const w1=0.34, w2=0.24;
      boxBasis(pCurtain, F.O,F.U,F.V,F.W, in0+0.005,in0+0.005+w1, gv0,gv1, -0.135,-0.122, 1);
      boxBasis(pCurtainB, F.O,F.U,F.V,F.W, in1-0.005-w2,in1-0.005, gv0,gv1, -0.135,-0.122, 1);
    } else if (o.curtain==='mid') {
      const cw=inW*0.62;
      boxBasis(pCurtainB, F.O,F.U,F.V,F.W, in1-0.005-cw,in1-0.005, gv0,gv1, -0.135,-0.122, 1);
    } else if (o.curtain==='back') {
      const cw=0.75;
      boxBasis(pCurtain, F.O,F.U,F.V,F.W, in1-0.005-cw,in1-0.005, gv0,gv1, -0.135,-0.122, 1);
    } else if (o.curtain==='sidex') {
      const cw=inW*0.55;
      boxBasis(pCurtain, F.O,F.U,F.V,F.W, in0+0.005,in0+0.005+cw, gv0,gv1, -0.135,-0.122, 1);
    }
  }
}
for (const o of O_front) addOpening('front', o);
for (const o of O_back) addOpening('back', o);
for (const o of O_xplus) addOpening('xplus', o);
for (const o of O_xminus) addOpening('xminus', o);
// lattice (koshi) over frost-right window on front
{
  const F=faces.front;
  for (let i=0;i<6;i++) {
    const uc = 3.05 + i*0.15;
    boxBasis(pTimberW, F.O,F.U,F.V,F.W, uc-0.017,uc+0.017, 1.25,2.40, 0.025,0.06, UV.cedar);
  }
  for (const vc of [1.23, 2.385]) boxBasis(pTimber, F.O,F.U,F.V,F.W, 2.93,3.92, vc, vc+0.05, 0.02, 0.06, UV.dark);
}

// ---------- concrete entrance steps ----------
box(pSteps, -1.9-1.50, -1.9+1.50, -hy-0.73, -hy, -0.01, 0.16, UV.concrete);
box(pSteps, -1.9-1.30, -1.9+1.30, -hy-0.38, -hy, 0.16, 0.40, UV.concrete);

// ---------- roof deck / rafters / fascia / bargeboards ----------
for (const sy of [-1,1]) {
  const B=roofBasis(sy);
  // deck (thickness 0.045, top at h=0)
  obox(pDeck, roofPt(B, 0, slopeLen/2, -0.0225), B.E, B.UY, B.N, roofW/2, slopeLen/2, 0.0225, UV.dark);
  // rafters
  const nRaft = 22;
  for (let i=0;i<nRaft;i++) {
    const x = -rhw + 0.24 + i*(roofW-0.48)/(nRaft-1);
    obox(pRafters, roofPt(B, x, slopeLen/2, -0.045-0.05), B.E, B.UY, B.N, 0.034, slopeLen/2-0.01, 0.05, UV.cedar);
  }
  // fascia at eave
  const fy = sy*(hy+over+0.025);
  box(pFascia, -rhw-0.015, rhw+0.015, Math.min(fy-0.025,fy+0.025), Math.max(fy-0.025,fy+0.025), eaveZ-0.15, eaveZ+0.005, UV.dark);
  // bargeboards on both gable edges
  for (const sx of [-1,1]) {
    const bx = sx*(rhw+0.005);
    obox(pBarge, roofPt(B, bx, slopeLen/2, -0.055), B.E, B.UY, B.N, 0.028, slopeLen/2+0.02, 0.085, UV.dark);
  }
  // eave blocking between wall and fascia under deck at top of wall (soffit board)
  box(pDeck, -rhw+0.05, rhw-0.05, Math.min(sy*hy, sy*(hy+over)), Math.max(sy*hy, sy*(hy+over)), 3.055, 3.085, UV.dark);
}

// ---------- kawara tiles ----------
const panRows = 34, panPitch = roofW/panRows, panW=0.292;
const panCourses = 14, courseL = slopeLen/panCourses, panL=0.35, panTh=0.016, panN=5;
const coverSeams = panRows+1, rCov=0.060, covTh=0.014, covL=0.36, covN=5;

function buildPanTiles() {
  for (const sy of [-1,1]) {
    const B=roofBasis(sy);
    for (let i=0;i<panRows;i++) {
      const xc=-rhw+(i+0.5)*panPitch;
      for (let k=0;k<panCourses;k++) {
        const sA=k*courseL, sB=sA+panL;
        const hA=0.010+0.006, hB=0.010+0.026;
        const top=[], bot=[];
        for (let j=0;j<=panN;j++) {
          const t=j/panN, u=(t-0.5)*panW;
          const hp=0.002 + 0.026*Math.pow(Math.abs(u)/(panW/2), 2.0);
          for (const [s,hBase] of [[sA,hA],[sB,hB]]) {
            top.push(roofPt(B, xc+u, s, hBase+hp));
            bot.push(roofPt(B, xc+u, s, hBase+hp-panTh));
          }
        }
        const n=panN+1; const verts=[]; const faces=[]; const uvs=[];
        const idxT=(j,si)=>si*n+j, idxB=(j,si)=>2*n+si*n+j;
        for (const q of top) verts.push(q); for (const q of bot) verts.push(q);
        // top surface quads (si 0->1 along s; j along x)
        for (let j=0;j<panN;j++) {
          faces.push([idxT(j,1), idxT(j+1,1), idxT(j+1,0), idxT(j,0)]);
          const uux=[xc+(j/panN-0.5)*panW, xc+((j+1)/panN-0.5)*panW];
          uvs.push([uux[0]/1.5, sB/1.5],[uux[1]/1.5, sB/1.5],[uux[1]/1.5, sA/1.5],[uux[0]/1.5, sA/1.5]);
        }
        // bottom surface
        for (let j=0;j<panN;j++) {
          faces.push([idxB(j,1), idxB(j+1,1), idxB(j+1,0), idxB(j,0)]);
          uvs.push([0.05,0.05],[0.15,0.05],[0.15,0.15],[0.05,0.15]);
        }
        // front (lower) lip and back lip
        for (let j=0;j<panN;j++) {
          faces.push([idxT(j,1), idxT(j+1,1), idxB(j+1,1), idxB(j,1)]);
          uvs.push([0.05,0.05],[0.1,0.05],[0.1,0.1],[0.05,0.1]);
          faces.push([idxB(j,0), idxB(j+1,0), idxT(j+1,0), idxT(j,0)]);
          uvs.push([0.05,0.05],[0.1,0.05],[0.1,0.1],[0.05,0.1]);
        }
        // side lips (left j=0 and right j=panN)
        faces.push([idxT(0,0), idxT(0,1), idxB(0,1), idxB(0,0)]); uvs.push([0.02,0.02],[0.02,0.06],[0.04,0.06],[0.04,0.02]);
        faces.push([idxT(panN,1), idxT(panN,0), idxB(panN,0), idxB(panN,1)]); uvs.push([0.02,0.02],[0.02,0.06],[0.04,0.06],[0.04,0.02]);
        addPiece(pPan, verts, faces, uvs);
      }
    }
  }
}
function buildCoverTiles() {
  for (const sy of [-1,1]) {
    const B=roofBasis(sy);
    for (let i=0;i<coverSeams;i++) {
      const seam=-rhw+i*panPitch;
      const courses=15;
      for (let k=0;k<courses;k++) {
        const sA=-courseL/2 + k*courseL, sB=sA+covL;
        const hA=0.012+0.028+0.004, hB=hA+0.012;
        const verts=[], faces=[], uvs=[];
        const n=covN+1;
        // outer ring si=0(A),1(B); inner ring si=2(A),3(B)
        const ringIdx=(si,j)=>si*n+j;
        for (let si=0; si<2; si++) {
          const s=si===0?sA:sB, hC=hA+(hB-hA)*si;
          for (let j=0;j<n;j++){
            const a=Math.PI*j/covN; // 0..pi
            const u=seam+rCov*cos(a), h=hC+rCov*sin(a);
            const p=roofPt(B,u,s,h); verts.push(p);
          }
        }
        for (let si=0; si<2; si++) {
          const s=si===0?sA:sB, hC=hA+(hB-hA)*si;
          for (let j=0;j<n;j++){
            const a=Math.PI*j/covN;
            const u=seam+(rCov-covTh)*cos(a), h=hC+(rCov-covTh)*sin(a);
            const p=roofPt(B,u,s,h); verts.push(p);
          }
        }
        const uvOf=(j,si)=>{ const s=si===0?sA:sB; const a=Math.PI*j/covN; return [(seam+rCov*cos(a))/1.5, s/1.5]; };
        // outer surface
        for (let j=0;j<covN;j++) {
          const a=[ringIdx(0,j), ringIdx(0,j+1), ringIdx(1,j+1), ringIdx(1,j)];
          faces.push(a); uvs.push([uvOf(j,0),uvOf(j+1,0),uvOf(j+1,1),uvOf(j,1)]);
        }
        // inner surface (reverse)
        for (let j=0;j<covN;j++) {
          const a=[ringIdx(3,j), ringIdx(3,j+1), ringIdx(2,j+1), ringIdx(2,j)];
          faces.push(a); uvs.push([uvOf(j,1),uvOf(j+1,1),uvOf(j+1,0),uvOf(j,0)]);
        }
        // end annuli at sB (outer si1 with inner si3) and sA (outer si0 with inner si2)
        for (let j=0;j<covN;j++) {
          faces.push([ringIdx(1,j), ringIdx(1,j+1), ringIdx(3,j+1), ringIdx(3,j)]);
          uvs.push([uvOf(j,1),uvOf(j+1,1),uvOf(j+1,1),uvOf(j,1)]);
          faces.push([ringIdx(2,j), ringIdx(2,j+1), ringIdx(0,j+1), ringIdx(0,j)]);
          uvs.push([uvOf(j,0),uvOf(j+1,0),uvOf(j+1,0),uvOf(j,0)]);
        }
        addPiece(pCover, verts, faces, uvs);
      }
    }
  }
}
function buildEaveCaps() {
  for (const sy of [-1,1]) {
    const B=roofBasis(sy);
    for (let i=0;i<coverSeams;i++) {
      const seam=-rhw+i*panPitch;
      const r=0.078, th=0.028, segs=10, sC=slopeLen+0.005;
      const hC=0.012+0.028+0.022;
      // cylinder along slope tangent T (outward toward eave); ring in (E,N) plane
      const center=roofPt(B, seam, sC, hC);
      const verts=[], faces=[], uvs=[];
      const n=segs;
      for (const ds of [-th/2, th/2]) for (let j=0;j<n;j++){
        const a=2*Math.PI*j/n;
        verts.push([center[0]+r*cos(a)*B.E[0]+r*sin(a)*B.N[0]+ds*B.T[0], center[1]+r*cos(a)*B.E[1]+r*sin(a)*B.N[1]+ds*B.T[1], center[2]+r*cos(a)*B.E[2]+r*sin(a)*B.N[2]+ds*B.T[2]]);
      }
      // side
      for (let j=0;j<n;j++){ const j2=(j+1)%n; faces.push([j,j2,n+j2,n+j]); uvs.push([[0.1,0.1],[0.14,0.1],[0.14,0.14],[0.1,0.14]][0],[0.14,0.1],[0.14,0.14],[0.1,0.14]); }
      // outer cap at +th/2 (ring starts at n)
      const ci=verts.length; for (let j=0;j<n;j++) verts.push(verts[n+j]);
      for (let j=1;j<n-1;j++){ faces.push([ci,ci+j,ci+j+1]); uvs.push([0.05,0.05],[0.09,0.05],[0.09,0.09]); }
      // inner cap
      const cj=verts.length; for (let j=0;j<n;j++) verts.push(verts[j]);
      for (let j=1;j<n-1;j++){ faces.push([cj,cj+j+1,cj+j]); uvs.push([0.05,0.05],[0.09,0.05],[0.09,0.09]); }
      addPiece(pEaveCaps, verts, faces, uvs);
    }
  }
}
buildPanTiles(); buildCoverTiles(); buildEaveCaps();

// ---------- ridge assembly ----------
function ridgeZ(h){ return ridgeTop - 0.025 + h; }
{
  const nSeg=29, segL=roofW/nSeg;
  for (let i=0;i<nSeg;i++){
    const xc=-rhw+(i+0.5)*segL;
    const u0=xc-segL/2, u1=xc+segL/2;
    // base course
    box(pRidge, u0,u1, -0.175,0.175, ridgeZ(0), ridgeZ(0.085), UV.tile);
    // second course
    box(pRidge, u0+0.01,u1-0.01, -0.12,0.12, ridgeZ(0.08), ridgeZ(0.155), UV.tile);
    // top rounded cap (arched prism, 6 points across)
    const pts=[[-0.085,0],[-0.075,0.04],[-0.045,0.066],[0,0.074],[0.045,0.066],[0.075,0.04],[0.085,0]];
    const baseZ=ridgeZ(0.15); const yc=0;
    const verts=[],faces=[],uvs=[];
    for (const u of [u0+0.015,u1-0.015]) for (const pt of pts) verts.push([u, yc+pt[0], baseZ+pt[1]]);
    const m=pts.length;
    for (let j=0;j<m-1;j++){ faces.push([j,j+1,m+j+1,m+j]); uvs.push([(u0+0.015)/1.5,(j)/10],[(u0+0.015)/1.5,(j+1)/10],[(u1-0.015)/1.5,(j+1)/10],[(u1-0.015)/1.5,(j)/10]); }
    // end faces fan
    for (const [start, flip] of [[0,false],[m,true]]) {
      const ci=verts.length; for (let j=0;j<m;j++) verts.push(verts[start+j]);
      for (let j=1;j<m-1;j++){ faces.push(flip?[ci,ci+j+1,ci+j]:[ci,ci+j,ci+j+1]); uvs.push([0.05,0.05],[0.1,0.05],[0.1,0.1]); }
    }
    addPiece(pRidge, verts, faces, uvs);
  }
  // onigawara end blocks + crests
  for (const sx of [-1,1]) {
    const x0=Math.min(sx*(rhw+0.005), sx*(rhw+0.115)), x1=Math.max(sx*(rhw+0.005), sx*(rhw+0.115));
    box(pRidge, x0,x1, -0.215,0.215, ridgeZ(-0.20), ridgeZ(0.27), UV.tile);
    box(pRidge, x0-0.01,x1+0.01, -0.085,0.085, ridgeZ(0.26), ridgeZ(0.36), UV.tile);
  }
}

// ---------- gutter + downpipe ----------
{
  const gLen=roofW-0.04, gR=0.070, gy=-(hy+over)-0.055, gz=eaveZ-0.09, th=0.009, segs=8;
  const verts=[],gfaces=[],uvs=[];
  const ringPts=(x,r,lower)=>Array.from({length:segs+1},(_,j)=>{ const a=Math.PI*j/segs; return [x, gy + r*cos(a), gz - r*sin(a)]; });
  // outer and inner strips along x
  for (const r of [gR, gR-th]) {
    for (const x of [-gLen/2, gLen/2]) for (const p of ringPts(x,r,true)) verts.push(p);
  }
  const n=segs+1;
  // layout: [rOuter@x0(n), rOuter@x1(n), rInner@x0(n), rInner@x1(n)]
  for (let j=0;j<segs;j++){
    // outer
    gfaces.push([j, j+1, n+j+1, n+j]); uvs.push([j/segs*1,0],[(j+1)/segs,0],[(j+1)/segs,gLen/1.5],[j/segs,gLen/1.5]);
    // inner
    gfaces.push([2*n+j, 3*n+j, 3*n+j+1, 2*n+j+1]); uvs.push([0,0],[0,1],[0.1,1],[0.1,0]);
    // rims at x0 and x1
    gfaces.push([j, 2*n+j, 2*n+j+1, j+1]); uvs.push([0,0],[0.05,0],[0.05,0.05],[0,0.05]);
    gfaces.push([n+j, n+j+1, 3*n+j+1, 3*n+j]); uvs.push([0,0],[0.05,0],[0.05,0.05],[0,0.05]);
  }
  // end caps at x=-gLen/2 and x=+gLen/2 (between outer and inner)
  for (let j=0;j<segs;j++){
    gfaces.push([j, j+1, 2*n+j+1, 2*n+j]); uvs.push([0,0],[0.1,0],[0.1,0.05],[0,0.05]);
    gfaces.push([n+j, 3*n+j, 3*n+j+1, n+j+1]); uvs.push([0,0],[0,0.05],[0.1,0.05],[0.1,0]);
  }
  addPiece(pGutter, verts, gfaces, uvs);
  // brackets
  for (let i=0;i<=10;i++){
    const x=-gLen/2+0.35 + i*(gLen-0.7)/10;
    box(pGutter, x-0.018,x+0.018, gy-0.02, gy+0.02, gz-gR-0.018, gz+0.004, 1);
  }
  // downpipe on front wall near +X
  const px=4.20, py=-hy-0.115, topZ=gz-0.06, botZ=0.10;
  cylinder(pGutter, [px,py,botZ], [px,py,topZ], 0.040, 12, 1, true);
  // elbow from vertical top to gutter outlet
  const pR=[px, gy+0.02, gz-gR+0.015];
  cylinder(pGutter, [px,py,topZ-0.01], pR, 0.040, 12, 1, false);
  // pipe brackets to wall
  for (const bz of [0.65, 1.55, 2.25]) boxBasis(pGutter, faces.front.O, faces.front.U, faces.front.V, faces.front.W, px-0.05,px+0.05, bz-0.022,bz+0.022, 0.0, 0.115, 1);
  // outlet shoe at bottom
  cylinder(pGutter, [px,py,botZ], [px,py-0.09,botZ-0.055], 0.040, 10, 1, true);
}

// ---------- nameplate + meter box (identity details) ----------
{
  const F=faces.front;
  boxBasis(pTimber, F.O,F.U,F.V,F.W, -0.165,0.005, 1.425,1.895, 0.0,0.038, UV.dark);
  boxBasis(pPlate, F.O,F.U,F.V,F.W, -0.142,-0.018, 1.45,1.87, 0.038,0.044, 1);
  boxBasis(pFrame, F.O,F.U,F.V,F.W, -4.16,-3.88, 2.19,2.57, 0.0,0.115, 1);
  boxBasis(pPlate, F.O,F.U,F.V,F.W, -4.145,-3.895, 2.205,2.555, 0.115,0.123, 1);
  const pipe=[-4.02+0.0, -hy-0.035, 2.57]; cylinder(pGutter, pipe, [-4.02,-hy-0.035,3.02], 0.018, 8, 1, true);
}

// ---------- finalize mesh objects ----------
const exportObjs = [];
function finalizePart(p){
  const me = bpy.data.meshes.new(p.name + '_mesh');
  me.from_pydata(p.verts, [], p.faces);
  me.update();
  const uvl = me.uv_layers.new({name:'UVMap'});
  const flat = new Float32Array(p.uvs.length*2);
  let badI=-1; for (let q=0;q<p.uvs.length;q++){ if (!Number.isFinite(p.uvs[q][0]) || !Number.isFinite(p.uvs[q][1])) { badI=q; break; } }
  let corners=0; for (const f of p.faces) corners += f.length;
  if (badI>=0 || corners !== p.uvs.length) throw new Error(p.name + ': corners=' + corners + ' uvs=' + p.uvs.length + ' badUV=' + badI);
  for (let q=0;q<p.uvs.length;q++){ flat[q*2]=p.uvs[q][0]; flat[q*2+1]=p.uvs[q][1]; }
  uvl.data.foreach_set('uv', flat);
  if (p.smooth) { for (const poly of me.polygons) poly.use_smooth = true; }
  me.materials.append(p.mat);
  const ob = bpy.data.objects.new(p.name, me);
  p.coll.objects.link(ob);
  ob['r6_part'] = p.name;
  if (p.coll !== cStage) exportObjs.push(ob);
  return ob;
}

// site/stage objects (not exported)
const pGround = part('Stage_Ground', M.ground, {coll:cStage});
box(pGround, -30,30, -30,30, -0.30, -0.02, 1/3);
const pPath = part('Stage_Forecourt', M.concrete, {coll:cStage});
box(pPath, -2.6, 2.6, -11.5, -4.45, -0.02, 0.005, 1/2.5);

for (const key of Object.keys(parts)) finalizePart(parts[key]);

// render the freshly made meshes
bpy.context.view_layer.update();

// verify bounds of export objects (Blender coords)
let mn=[1e9,1e9,1e9], mx=[-1e9,-1e9,-1e9]; let tris=0, verts=0;
for (const ob of exportObjs){
  const me=ob.data; tris += me.polygons.length; verts += me.vertices.length; // polygons count (tri+quad); compute real tris below
  for (const v of me.vertices){ for(let k=0;k<3;k++){ mn[k]=Math.min(mn[k],v.co[k]); mx[k]=Math.max(mx[k],v.co[k]); } }
}
let triCount=0; for (const ob of exportObjs){ for (const pl of ob.data.polygons) triCount += pl.loop_total-2; }

// ---------- lighting / camera / world ----------
const world = bpy.data.worlds.new('HC_World_Overcast'); scene.world = world; world.use_nodes = true;
const wnt = world.node_tree; const bg = wnt.nodes.get('Background');
bg.inputs.get('Color').default_value = [0.55,0.66,0.80,1]; bg.inputs.get('Strength').default_value = 0.85;

function addLight(name, type, loc, energy, color, size=1.0, rot=[0,0,0]){
  const ld = bpy.data.lights.new(name, type); ld.energy = energy; ld.color = color;
  if (type==='AREA') { ld.shape='DISK'; ld.size = size; }
  if (type==='SUN') { ld.angle = 6*rad; }
  const ob = bpy.data.objects.new(name, ld); cStage.objects.link(ob); ob.location = loc; ob.rotation_euler = rot; return ob;
}
// sun: soft late-morning from front-left-above, direction computed via track
function aim(ob, target){ const d = new Vector(target).sub(new Vector(ob.location)); ob.rotation_euler = d.to_track_quat('-Z','Y').to_euler(); }
const sun = addLight('Sun_SoftMorning', 'SUN', [-9,-11,12], 3.2, [1.0,0.93,0.82]);
aim(sun, [0,0,2.2]);
const fill = addLight('Sky_Fill', 'AREA', [10,-8,7], 900, [0.78,0.86,1.0], 9.0);
aim(fill, [0,0,2.5]);
const warm = addLight('Bounce_Warm', 'AREA', [-12,2,2.2], 260, [1.0,0.86,0.68], 7.0);
aim(warm, [0,0,2.0]);

// camera
const camD = bpy.data.cameras.new('Cam_Hero'); camD.lens = 40; camD.sensor_width = 36; camD.clip_start=0.1; camD.clip_end=200;
const cam = bpy.data.objects.new('Cam_Hero', camD); cStage.objects.link(cam);
cam.location = [-12.4, -15.8, 7.2]; aim(cam, [-0.1, 0.0, 2.15]);
scene.camera = cam;
const cam2D = bpy.data.cameras.new('Cam_RoofClose'); cam2D.lens = 58; cam2D.sensor_width=36;
const cam2 = bpy.data.objects.new('Cam_RoofClose', cam2D); cStage.objects.link(cam2);
cam2.location = [-5.4,-6.8,5.3]; aim(cam2, [-1.2,-1.6,4.15]);

// render settings
scene.render.engine = 'CYCLES';
scene.cycles.samples = 64;
scene.cycles.use_denoising = true;
try { scene.cycles.device = 'GPU'; } catch(e) {}
scene.render.resolution_x = 1600; scene.render.resolution_y = 1000; scene.render.resolution_percentage = 100;
scene.render.image_settings.file_format = 'PNG';
scene.render.film_transparent = false;
try { scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - Medium High Contrast'; } catch(e) {}
scene.view_settings.exposure = 0.15;

// reference board empties (documentation only, non-export)
function refEmpty(name, imgRel, loc){
  const im = bpy.data.images.load(imgRel, {check_existing:true}); im.pack();
  const e = bpy.data.objects.new(name, null); e.empty_display_type='IMAGE'; e.data = im; e.empty_display_size = 4.0; e.location = loc; e.rotation_euler=[90*rad,0,0]; e.hide_render=true; cRef.objects.link(e);
}
refEmpty('REF_HouseC_R5_Facade', ROOT + '/docs/r5/final/houseC_facade.png', [-14, 0, 3]);
refEmpty('REF_Satoyama', ROOT + '/docs/r4/references/satoyama.jpg', [-14, 8, 3]);

// store notes as custom properties
scene['r6_house'] = 'House C architectural reconstruction prototype';
scene['r6_axis_note'] = 'Blender Z-up; front facade at -Y (exports to glTF +Z, +Y up)';
scene['r6_source_refs'] = 'buildHouseC in src/world/buildings.js (read-only); docs/r5/realism-correction.md; docs/r5/references-used.md';

const stats = {parts: exportObjs.map(o=>({name:o.name, mat:o.data.materials[0].name, polys:o.data.polygons.length, verts:o.data.vertices.length})), tris: triCount, verts, bounds_blender:{min:mn,max:mx}};

// save blend + export GLB
await ba.session.save({path: OUT + '/house_c.blend'});
// select export objects only
for (const o of Array.from(bpy.data.objects)) o.select_set(false);
for (const o of exportObjs) o.select_set(true);
bpy.context.view_layer.objects.active = exportObjs[0];
const glbTmp = OUT + '/house_c.glb';
bpy.ops.export_scene.gltf({filepath: glbTmp, export_format: 'GLB', use_selection: true, export_apply: true, export_yup: true, export_cameras: false, export_lights: false, export_image_format: 'AUTO', export_texcoords: true, export_normals: true, export_materials: 'EXPORT'});
// deselect
for (const o of exportObjs) o.select_set(false);
await ba.session.save({path: OUT + '/house_c.blend'});
return stats;