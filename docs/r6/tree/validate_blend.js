
// Inventory the saved asset .blend (read-only)
const objs=[];
for(const o of D.objects){
  if(o.type!=='MESH')continue;
  const me=o.data; let mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9];
  for(const v of me.vertices){const p=v.co;for(let k=0;k<3;k++){if(p[k]<mn[k])mn[k]=p[k];if(p[k]>mx[k])mx[k]=p[k];}}
  let tris=0; for(let i=0;i<me.polygons.length;i++){tris+=me.polygons[i].loop_total-2;}
  objs.push({name:o.name,parentCollection:o.users_collection.map(c=>c.name),tris,verts:me.vertices.length,materials:me.materials.map(m=>m.name),uvLayers:[...me.uv_layers].map(u=>u.name),colorAttrs:[...me.color_attributes].map(c=>c.name),bounds_blender:{min:mn,max:mx}});
}
const mats=[...D.materials].map(m=>m.name);
const imgs=[...D.images].map(i=>({name:i.name,filepath:i.filepath,size:[i.size[0],i.size[1]],packed:!!i.packed_file,source:i.source}));
const cols=[...D.collections].map(c=>c.name);
return {filepath:C.filepath?String(C.filepath):null,blender:bpy.app.version_string,objects:objs,collections:cols,materials:mats,images:imgs,otherDatablocks:{cameras:[...D.cameras].map(c=>c.name),lights:[...D.lights].map(l=>l.name),worlds:[...D.worlds].map(w=>w.name)}};
