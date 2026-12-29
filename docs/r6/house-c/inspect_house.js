await ba.session.open({path:'F:/tshdworld/docs/r6/house-c/house_c.blend'});
const scene = await ba.scene.inspect({});
const sheet = await ba.render.contact_sheet({path:'F:/tshdworld/docs/r6/house-c/evidence/house_c_review.png',preset:'workbench',views:[{label:'Front three-quarter',location:[14,-18,8],target:[0,2.2,0],lens:50},{label:'Facade elevation',location:[1,-20,4.4],target:[0,2.4,0],lens:52},{label:'Side and eaves',location:[12,-8,7],target:[0,2.5,0],lens:52},{label:'Roof / foundation',location:[8,-12,12],target:[0,1.5,0],lens:58}],tile_width:640,tile_height:480});
return {scene,sheet};
