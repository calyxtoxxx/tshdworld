
// Studio render of the saved keyaki_r6 asset (NOT saved into the asset .blend).
import {Vector} from 'mathutils';
const ABS="F:/tshdworld/docs/r6/tree";
const sc=C.scene;
sc.render.engine='BLENDER_EEVEE';
sc.eevee.taa_render_samples=64;
sc.render.resolution_x=1400; sc.render.resolution_y=1050; sc.render.resolution_percentage=100;
sc.render.film_transparent=false;
sc.render.image_settings.file_format='PNG';
try{sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast';}catch(e){}
sc.view_settings.exposure=0.05;

// world
if(!D.worlds.get("R6_World")){const w=D.worlds.new("R6_World");sc.world=w;w.use_nodes=true;const nt=w.node_tree;let bg=null;for(const n of nt.nodes){if(n.type==='BACKGROUND')bg=n;} if(bg){bg.inputs['Color'].default_value=[0.50,0.64,0.86,1];bg.inputs['Strength'].default_value=0.75;}}
// ground
if(!D.objects.get("R6_Ground")){
  await bpy.ops.mesh.primitive_plane_add({size:160,location:[0,0,0]});
  const g=C.view_layer.objects.active; g.name="R6_Ground";
  const gm=D.materials.new("R6_GroundMat"); gm.use_nodes=true; for(const n of gm.node_tree.nodes){if(n.type==='BSDF_PRINCIPLED'){n.inputs['Base Color'].default_value=[0.19,0.21,0.11,1];n.inputs['Roughness'].default_value=0.95;}}
  g.data.materials.append(gm);
}
// key light
if(!D.objects.get("R6_Sun")){
  const sd=D.lights.new("R6_Sun",'SUN'); sd.energy=2.9; sd.angle=0.05;
  const so=D.objects.new("R6_Sun",sd); sc.collection.objects.link(so);
  so.rotation_euler=Vector([0.42,0.55,-0.72]).to_track_quat('-Z','Y').to_euler();
}
// fill
if(!D.objects.get("R6_Fill")){
  const ld=D.lights.new("R6_Fill",'AREA'); ld.energy=650; ld.size=8.0; ld.color=[0.82,0.90,1.0];
  const lo=D.objects.new("R6_Fill",ld); sc.collection.objects.link(lo); lo.location=[-7,-7,7];
  lo.rotation_euler=Vector([7,7,-5]).to_track_quat('-Z','Y').to_euler();
}
if(!D.objects.get("R6_Cam")){
  const cd=D.cameras.new("R6_Cam"); const co=D.objects.new("R6_Cam",cd); sc.collection.objects.link(co); sc.camera=co;
}
const cam=D.objects.get("R6_Cam");
const views=[
  {name:"hero", loc:[6.6,-16.8,5.1], tgt:[0.1,0,4.72], lens:42},
  {name:"canopy_branch", loc:[4.6,-7.6,4.5], tgt:[1.2,0,6.05], lens:44},
  {name:"roots", loc:[3.2,-5.3,1.15], tgt:[0.15,0,0.55], lens:42},
];
const out=[];
for(const v of views){
  cam.location=v.loc; cam.rotation_euler=Vector(v.tgt).sub(Vector(v.loc)).to_track_quat('-Z','Y').to_euler(); cam.data.lens=v.lens;
  const r=await ba.render.frame({path:ABS+"/evidence/"+v.name+".png"});
  out.push({name:v.name,path:r.path,ms:r.elapsed_ms});
}
return out;
