import * as T from '/vendor/three.module.js';
import {OrbitControls} from '/vendor/OrbitControls.js';
import {wallEnds,wallJunctions,zoneColors} from './plan-geometry.js';
import {tableSeats} from './seating.js';
import {floorMaps} from './floor-materials.js';

// Cámara ortográfica, render por invalidación y controles táctiles adaptados de Home3D b330a3d.
export function mountRoom3D(host,layout,onPick,onFrame,editor){
  const renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));
  const canvas=renderer.domElement;
  canvas.setAttribute('aria-label','Vista 3D orbitable del salón');
  canvas.tabIndex=0;
  host.replaceChildren(canvas);
  const scene=new T.Scene();
  scene.background=new T.Color(0xf5e8d8);
  const camera=new T.OrthographicCamera(-5,5,5,-5,.05,400);
  const orbit=new OrbitControls(camera,canvas);
  orbit.touches.ONE=T.TOUCH.ROTATE;
  orbit.touches.TWO=T.TOUCH.DOLLY_PAN;
  orbit.zoomToCursor=true;
  orbit.maxPolarAngle=Math.PI/2.03;
  orbit.minZoom=.35;orbit.maxZoom=6;
  orbit.rotateSpeed=.7;
  const world=new T.Group();
  scene.add(world,new T.HemisphereLight(0xfff6df,0x9d816e,2.4));
  const sun=new T.DirectionalLight(0xffead0,2.2);sun.position.set(-8,18,-12);scene.add(sun);
  const palette={linen:0xffefdb,wood:0xae7748,seat:0xf1d9ae,leaf:0x687b47,pink:0xd88b83,rose:0xffd5ad,stone:0xc2a491,glass:0xa7c5c5,light:0xffc06e,soil:0x9c6c4f,floor:0xe7c9a5,dance:0xb58662};
  const mats=Object.fromEntries(Object.entries(palette).map(([key,color])=>[key,new T.MeshStandardMaterial({color,roughness:.82})]));
  for(const [key,color] of Object.entries(zoneColors)) mats['zone-'+key]=new T.MeshStandardMaterial({color,roughness:1});
  let frame=0,disposed=false,span=4;
  function invalidate(){if(!disposed&&!frame) frame=requestAnimationFrame(()=>{frame=0;renderer.render(scene,camera);onFrame?.();});}
  orbit.addEventListener('change',invalidate);
  const textures=[];
  for(const [kind,url] of Object.entries(floorMaps)){
    const map=new T.TextureLoader().load(url,invalidate);
    map.colorSpace=T.SRGBColorSpace;map.wrapS=map.wrapT=T.RepeatWrapping;map.repeat.set(.69,.69);map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
    textures.push(map);mats['zone-'+kind].map=map;mats['zone-'+kind].color.lerp(new T.Color(0xffffff),.68);
  }
  function resize(){
    const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight);
    renderer.setSize(w,h,false);
    camera.left=-span*w/h;camera.right=span*w/h;camera.top=span;camera.bottom=-span;camera.updateProjectionMatrix();
    invalidate();
  }
  const watch=new ResizeObserver(resize);watch.observe(host);
  const geometries=new Map();
  function mesh(group,kind,size,key,x,y,z){
    const id=[kind,...size].join(':');
    if(!geometries.has(id)) geometries.set(id,kind==='box'?new T.BoxGeometry(...size):kind==='ball'?new T.SphereGeometry(size[0],8,5):new T.CylinderGeometry(...size,18));
    const shape=new T.Mesh(geometries.get(id),mats[key]);shape.position.set(x,y,z);group.add(shape);return shape;
  }
  const box=(g,w,h,d,key,x=0,y=h/2,z=0)=>mesh(g,'box',[w,h,d],key,x,y,z);
  const tube=(g,r,s,h,key,x,y,z)=>mesh(g,'tube',[r,s,h],key,x,y,z);
  const ball=(g,r,key,x,y,z)=>mesh(g,'ball',[r],key,x,y,z);
  function chair(g,x,z,angle=0){
    const c=new T.Group();c.position.set(x,0,z);c.rotation.y=angle;g.add(c);
    for(const dx of [-.16,.16]) for(const dz of [-.16,.16]) box(c,.045,.43,.045,'wood',dx,.215,dz);
    box(c,.42,.08,.43,'seat',0,.46);box(c,.42,.36,.065,'wood',0,.66,.18);
  }
  function flowers(g,x,y,z){
    tube(g,.11,.08,.18,'soil',x,y+.09,z);
    for(let i=0;i<5;i++){
      const a=i*2.4,dx=Math.cos(a)*.105,dz=Math.sin(a)*.105;
      ball(g,.072,i%2?'pink':'rose',x+dx,y+.24+(i%3)*.04,z+dz);
      ball(g,.061,'leaf',x+dx*1.35,y+.19,z+dz*1.35);
    }
  }
  function itemId(object){
    for(let node=object;node&&node!==world;node=node.parent) if(node.userData.id) return node.userData.id;
  }
  function batchFurniture(){
    const buckets=new Map();
    world.updateMatrixWorld(true);
    world.traverse(mesh=>{
      if(!mesh.isMesh||!mesh.parent) return;
      const key=mesh.geometry.uuid+':'+mesh.material.uuid;
      if(!buckets.has(key)) buckets.set(key,[]);
      buckets.get(key).push(mesh);
    });
    for(const meshes of buckets.values()){
      if(meshes.length<3) continue;
      const {geometry,material}=meshes[0],batch=new T.InstancedMesh(geometry,material,meshes.length);
      batch.userData.items=meshes.map((mesh,i)=>{batch.setMatrixAt(i,mesh.matrixWorld);return itemId(mesh);});
      for(const mesh of meshes) mesh.removeFromParent();
      batch.computeBoundingSphere();world.add(batch);
    }
  }
  function clear(){
    for(const child of world.children) if(child.isInstancedMesh) child.dispose();
    world.clear();
  }
  function add(sceneLayout){
    clear();
    for(const geometry of geometries.values()) geometry.dispose();
    geometries.clear();
    const {width,length}=sceneLayout.dimensions;
    const doors=sceneLayout.items.filter(item=>item.type==='door'||item.type==='window');
    const ring=sceneLayout.perimeter?.length>=3?sceneLayout.perimeter:[{x:0,y:0},{x:width,y:0},{x:width,y:length},{x:0,y:length}];
    const floor=new T.Shape(ring.map(point=>new T.Vector2(point.x,-point.y)));
    const ground=new T.ShapeGeometry(floor);
    geometries.set('ground',ground);
    const floorMesh=new T.Mesh(ground,mats.floor);floorMesh.rotation.x=-Math.PI/2;world.add(floorMesh);
    for(const [index,zone] of (sceneLayout.zones??[]).entries()){
      const shape=new T.Shape(zone.points.map(point=>new T.Vector2(point.x,-point.y))),geometry=new T.ShapeGeometry(shape);
      geometries.set('zone-'+zone.id,geometry);
      const surface=new T.Mesh(geometry,mats['zone-'+zone.kind]);surface.rotation.x=-Math.PI/2;surface.position.y=.012+index*.0003;surface.userData.id=zone.id;world.add(surface);
    }
    const perimeter=sceneLayout.perimeter?.length>=3?sceneLayout.perimeter:[];
    function wall(g,w,d,cuts){
      let start=-w/2;
      for(const cut of cuts.sort((a,b)=>a.x-b.x)){
        const left=Math.max(start,cut.x-cut.width/2),right=Math.min(w/2,cut.x+cut.width/2),span=right-left;
        if(span<=0) continue;
        if(left>start) box(g,left-start,2.65,d,'stone',(start+left)/2,1.325);
        if(cut.window){box(g,span,.83,d,'stone',(left+right)/2,.415);box(g,span,1.18,.045,'glass',(left+right)/2,1.42);}
        box(g,span,.55,d,'stone',(left+right)/2,2.375);
        start=right;
      }
      if(w/2>start) box(g,w/2-start,2.65,d,'stone',(w/2+start)/2,1.325);
    }
    const cutsFor=(x,y,a,w)=>doors.flatMap(item=>{
      const dx=item.x/50-x,dy=item.y/50-y,lx=Math.cos(a)*dx+Math.sin(a)*dy,ly=-Math.sin(a)*dx+Math.cos(a)*dy;
      return Math.abs(ly)<.48&&Math.abs(lx)<w/2?[{x:lx,width:item.width/50,window:item.type==='window'}]:[];
    });
    for(const [i,p] of perimeter.entries()){
      const q=perimeter[(i+1)%perimeter.length],len=Math.hypot(q.x-p.x,q.y-p.y);
      if(len<.05) continue;
      const g=new T.Group(),x=(p.x+q.x)/2,y=(p.y+q.y)/2,a=Math.atan2(q.y-p.y,q.x-p.x);
      g.position.set(x,0,y);g.rotation.y=-a;wall(g,len,.2,cutsFor(x,y,a,len));world.add(g);
    }
    for(const item of sceneLayout.items){
      const g=new T.Group(),w=item.width/50,d=item.height/50;
      g.rotation.y=-item.angle*Math.PI/180;g.position.set(item.x/50,0,item.y/50);g.userData.id=item.id;world.add(g);
      if(item.type==='table'){
        if(item.shape==='round'){
          const linen=tube(g,w/2,w/2*.96,.70,'linen',0,.43,0);linen.scale.z=d/w;
          const top=tube(g,w/2*1.015,w/2,.045,'linen',0,.80,0);top.scale.z=d/w;
        }else{box(g,w,.69,d,'linen',0,.43);box(g,w*1.025,.045,d*1.025,'linen',0,.79);}

        for(const seat of tableSeats(item)) chair(g,seat.x/50,seat.y/50,-seat.angle*Math.PI/180);
      }else if(item.type==='chair') chair(g,0,0);
      else if(item.type==='floral') flowers(g,0,0,0);
      else if(item.type==='plant'){
        tube(g,.23,.16,.34,'soil',0,.17,0);tube(g,.045,.045,.9,'wood',0,.68,0);
        for(let i=0;i<5;i++) ball(g,.23,'leaf',Math.cos(i*2.4)*.18,1+i*.10,Math.sin(i*2.4)*.17);
      }else if(item.type==='light'){
        tube(g,.043,.055,1.36,'wood',0,.68,0);ball(g,.16,'light',0,1.43,0);
      }else if(item.type==='wall'){
        const points=wallEnds(item),a=Math.atan2(points.end.y-points.start.y,points.end.x-points.start.x);
        g.rotation.y=-a;wall(g,w,d,cutsFor(item.x/50,item.y/50,a,w));
      }
      else if(item.type==='column') box(g,w,2.65,d,'stone');
      else if(item.type==='door'||item.type==='window'){
        box(g,.05,item.type==='door'?2.1:1.45,.06,'wood',-w/2,item.type==='door'?1.05:1.6);
        box(g,.05,item.type==='door'?2.1:1.45,.06,'wood',w/2,item.type==='door'?1.05:1.6);
      }else if(item.type==='dance'||item.type==='floor'||item.type==='stage') box(g,w,item.type==='stage'?.16:.027,d,item.type==='floor'?'floor':'dance');
      else box(g,w,.55,d,'wood');
    }
    for(const joint of wallJunctions(sceneLayout.items)) tube(world,joint.diameter/2,joint.diameter/2,2.65,'stone',joint.x,1.325,joint.y);
    batchFurniture();invalidate();
  }
  function fit(){
    const {width,length}=layout.dimensions;
    span=Math.max(width,length)*.68;
    orbit.target.set(width/2,.15,length/2);
    camera.position.set(width/2+span*1.4,span*1.5,length/2+span*1.8);
    camera.zoom=1;orbit.update();camera.updateMatrixWorld(true);
    const {min,max}=new T.Box3().setFromObject(world);
    const aspect=Math.max(.25,host.clientWidth/Math.max(1,host.clientHeight));
    let frameSpan=0;
    for(const x of [min.x,max.x]) for(const y of [min.y,max.y]) for(const z of [min.z,max.z]){
      const point=new T.Vector3(x,y,z).applyMatrix4(camera.matrixWorldInverse);
      frameSpan=Math.max(frameSpan,Math.abs(point.x)/aspect,Math.abs(point.y));
    }
    if(Number.isFinite(frameSpan)&&frameSpan>0) span=frameSpan*1.14;
    resize();
  }
  const ray=new T.Raycaster(),plane=new T.Plane(new T.Vector3(0,1,0),0);
  function aim(clientX,clientY){
    const rect=canvas.getBoundingClientRect();
    ray.setFromCamera({x:2*(clientX-rect.left)/rect.width-1,y:1-2*(clientY-rect.top)/rect.height},camera);
  }
  function groundPoint(clientX,clientY){
    aim(clientX,clientY);
    const hit=ray.ray.intersectPlane(plane,new T.Vector3());
    return hit?{x:hit.x*50,y:hit.z*50}:null;
  }
  function pick(clientX,clientY){
    aim(clientX,clientY);
    return ray.intersectObjects(world.children).map(entry=>entry.object.userData.items?.[entry.instanceId]??itemId(entry.object)).find(Boolean);
  }
  let start,gesture;
  canvas.addEventListener('pointerdown',event=>{
    if(event.button!==0||!event.isPrimary||gesture) return;
    start=[event.clientX,event.clientY];
    const id=pick(...start);
    if(!id||!editor?.canEdit(id)) return;
    const point=groundPoint(...start);
    if(!point) return;
    onPick(id);
    orbit.enabled=false;
    canvas.setPointerCapture(event.pointerId);
    gesture={id,pointer:event.pointerId,point,moved:false};
  },true);
  canvas.addEventListener('pointermove',event=>{
    if(!gesture||gesture.pointer!==event.pointerId) return;
    if(!gesture.moved&&Math.hypot(event.clientX-start[0],event.clientY-start[1])<5) return;
    const point=groundPoint(event.clientX,event.clientY);
    if(!point) return;
    if(!gesture.moved){gesture.moved=true;editor.start(gesture.id,gesture.point);}
    editor.move(point);
  });
  const finish=event=>{
    if(gesture?.pointer===event.pointerId){
      if(gesture.moved) editor.end();
      gesture=null;start=null;orbit.enabled=true;return;
    }
    if(event.type==='pointerup'&&start&&Math.hypot(event.clientX-start[0],event.clientY-start[1])<8){
      const id=pick(event.clientX,event.clientY);if(id) onPick(id);
    }
    start=null;
  };
  canvas.addEventListener('pointerup',finish);
  canvas.addEventListener('pointercancel',finish);
  canvas.addEventListener('lostpointercapture',finish);
  canvas.addEventListener('keydown',event=>{
    if(event.key==='Home'){event.preventDefault();fit();}
    if(event.key==='+'||event.key==='-'){camera.zoom=T.MathUtils.clamp(camera.zoom*(event.key==='+'?1.2:1/1.2),.35,6);camera.updateProjectionMatrix();invalidate();}
  });
  add(layout);fit();
  return {update:add,fit,groundPoint,project(x,z,height){const p=new T.Vector3(x,height,z).project(camera);return {left:(p.x+1)*host.clientWidth/2,top:(1-p.y)*host.clientHeight/2};},close(){disposed=true;cancelAnimationFrame(frame);watch.disconnect();orbit.dispose();clear();for(const g of geometries.values()) g.dispose();for(const m of Object.values(mats))m.dispose();for(const texture of textures) texture.dispose();renderer.dispose();canvas.remove();}};
}
