
// Re-import the exported GLB into an empty scene and measure it (read-only)
await bpy.ops.import_scene.gltf({filepath:"F:/tshdworld/docs/r6/tree/keyaki_r6_lod0.glb"});
const objs=[];
for(const o of D.objects){
  if(o.type!=='MESH')continue;
  const me=o.data; let mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9];
  const M=o.matrix_world; for(const v of me.vertices){const x=v.co[0],y=v.co[1],z=v.co[2];const p=[M[0][0]*x+M[0][1]*y+M[0][2]*z+M[0][3],M[1][0]*x+M[1][1]*y+M[1][2]*z+M[1][3],M[2][0]*x+M[2][1]*y+M[2][2]*z+M[2][3]];for(let k=0;k<3;k++){if(p[k]<mn[k])mn[k]=p[k];if(p[k]>mx[k])mx[k]=p[k];}}
  let tris=0; for(let i=0;i<me.polygons.length;i++){tris+=me.polygons[i].loop_total-2;}
  objs.push({name:o.name,tris,verts:me.vertices.length,materials:me.materials.map(m=>m.name),uvLayers:[...me.uv_layers].map(u=>u.name),colorAttrs:[...me.color_attributes].map(c=>c.name),bounds_world_blender:{min:mn,max:mx}});
}
const mats=[...D.materials].map(m=>m.name);
const imgs=[...D.images].map(i=>({name:i.name,size:[i.size[0],i.size[1]],packed:!!i.packed_file,source:i.source}));
return {objects:objs,materials:mats,images:imgs};
