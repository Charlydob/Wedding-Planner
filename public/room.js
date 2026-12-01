import {roomTypes,roomObjects,normalizeAngle,toLocal,clamp,tableSummary,weddingRoster} from './room-data.js';
import {roomPainter,sceneOrder,storyRoom} from './room-art.js';
import {confirmAction,fileControl,presentDialog,uploadPrivatePhoto} from './interface.js';
import {snapPoint,ringArea,projectPoint} from './plan-geometry.js';
import {touchDown,touchUp,isTap,resizeTable,bbox} from './plan-gestures.js';
import {guestColumns,exportCsv} from './guest-data.js';
export {weddingAttendance} from './room-data.js';

export async function bindRoom({current,api,base,esc,flash,writable}) {
  const root=document.querySelector('#room-editor');
  const guests=current.records.filter(record=>record.kind==='guest');
  let roster=weddingRoster(guests);
  const portraits=new Map();
  const menus=guestColumns(current.guestColumns).find(col=>col.id==='menu')?.options??[];
  let collection=await api(base+'/rooms');
  const lastPlanKey='wp-room:'+current.wedding.id;
  let layoutId=collection.plans.find(item=>item.id===localStorage.getItem(lastPlanKey))?.id??collection.active;
  const getLayout=()=>api(base+'/room/'+layoutId);
  const layout=upgrade(await getLayout());
  async function selectLayout(id){
    layoutId=id;localStorage.setItem(lastPlanKey,id);
    Object.assign(layout,{referenceBox:null},upgrade(await getLayout()));saved=saveMark();
    venue=layout.venue??'';resetCamera();updateStatus();
    history.length=0;future.length=0;adding=false;selected='';picked.clear();inspector=true;
    root.querySelector('[data-room-caption]').textContent=layout.name;
    drawSelector();image();panels();viewer?.update(layout);viewer?.fit();
  }
  if(!root.isConnected) return;
  let venue=layout.venue??'', viewer, sceneMode='2d', fit={x:0,y:0,w:1000,h:650}, camera={...fit}, saveTimer, saving, persistenceError='', outline=[], calibration=[], tool='', lock=false, activeExport=false;
  const places=current.records.filter(record=>record.kind==='supplier'&&record.category==='Pazo');
  for(const item of collection.plans) if(item.venue&&!places.some(place=>place.id===item.venue)) places.push({id:item.venue,name:'Establecimiento archivado'});
  const templateCache=new Map();
  async function loadTemplates(){
    const catalogId=places.find(place=>place.id===venue)?.catalogId;
    if(!catalogId||templateCache.has(catalogId)) return;
    try{
      const plans=(await api('/api/catalog/'+catalogId+'/posts')).filter(item=>item.type==='layout');
      templateCache.set(catalogId,plans);if(roomDialog.open&&places.find(place=>place.id===venue)?.catalogId===catalogId) drawSelector();
    }catch(error){flash(error.message);}
  }
  function upgrade(plan){
    plan.dimensions??={width:20,length:13};
    if(!plan.metric){
      const x=plan.dimensions.width/20,y=plan.dimensions.length/13;
      plan.items=plan.items.map(item=>({...item,x:item.x*x,y:item.y*y,width:Math.max(6,item.width*x),height:Math.max(6,item.height*y)}));
    }
    plan.metric=true;plan.perimeter??=[];
    return plan;
  }
  let seatEditor='',selected='',drag=null,background=null,zoom=1,search='',mode='organize',adding=false,view='photos',wallMode=false,inspector=true,rangeStart=null;
  const history=[], future=[];
  const drawing=()=>({items:layout.items,assignments:layout.assignments,dimensions:layout.dimensions,perimeter:layout.perimeter,referenceBox:layout.referenceBox});
  const snapshot=()=>({...structuredClone(drawing()),reference:layout.reference});
  const saveMark=()=>({key:JSON.stringify({...drawing(),name:layout.name}),reference:layout.reference});
  const isSaved=()=>layout.reference===saved.reference&&saveMark().key===saved.key;
  let saved=saveMark();
  function remember(){history.push(snapshot());if(history.length>40) history.shift();future.length=0;}
  function restore(from,to){
    if(!from.length) return;
    to.push(snapshot());Object.assign(layout,from.pop());selected='';panels();draw();
  }
  const picked=new Set();
  const options=(items,value,label)=>'<option value="">'+esc(label)+'</option>'+items.map(([id,name])=>
    '<option value="'+esc(id)+'"'+(id===value?' selected':'')+'>'+esc(name)+'</option>').join('');
  const create=(type,x=layout.dimensions.width*25,y=layout.dimensions.length*25)=>({id:crypto.randomUUID(),type,name:roomTypes[type]+' '+(Math.max(0,...layout.items.filter(item=>item.type===type).map(item=>Number(item.name.match(/^Mesa (\\d+)$/)?.[1])||0))+1),
    x,y,width:roomObjects[type].size[0],height:roomObjects[type].size[1],angle:0,...(type==='table'?{shape:'round',capacity:8}:{})});
  const tables=()=>layout.items.filter(item=>item.type==='table');
  const currentItem=()=>layout.items.find(item=>item.id===selected);
  root.innerHTML='<div class="room-top"><div><h1>Planos y mesas</h1><p class="sub">'+esc(current.wedding.place||current.wedding.name)+' · <span data-room-caption>'+esc(layout.name)+'</span></p></div><div class="actions">'+
    '<button type="button" data-picture>Exportar plano</button><small class="room-save-status" aria-live="polite"></small>'+
    (writable?'<button type="button" class="primary" data-save>Guardar plano</button>':'')+'</div></div>'+
    '<nav class="room-tabs" aria-label="Herramientas del salón"><button type="button" data-mode="organize" aria-pressed="true">Organización</button>'+
    (writable?'<button type="button" data-mode="design" aria-pressed="false">Diseño</button>':'')+'<button type="button" data-focus-options>Distribuciones</button></nav>'+
    '<div class="room-resource-bar"><div class="room-view-tabs" aria-label="Vista del plano"><button type="button" data-view="2d" aria-pressed="true">Plano 2D</button><button type="button" data-view="3d" aria-pressed="false">Vista 3D</button></div><span data-current-plan></span></div><div class="room-library-host"></div><div class="room-workbench"><div class="room-main"><div class="room-stage" data-zoom="1"><div class="room-viewport">'+
    '<canvas width="1000" height="650" class="room-canvas" aria-label="Plano de distribución. También puedes elegir elementos en la lista." tabindex="0"></canvas><div class="room-3d" hidden></div></div>'+
    '<div class="room-stage-tools"><button type="button" class="icon-control" data-zoom-in aria-label="Ampliar plano">+</button><button type="button" class="icon-control" data-zoom-out aria-label="Reducir plano">−</button><button type="button" class="icon-control" data-zoom-reset aria-label="Restablecer escala">⛶</button></div><div class="room-stage-tools room-tools-3d"><button type="button" class="icon-control" data-fit-3d aria-label="Centrar vista 3D">⛶</button></div>'+
    '</div></div><aside class="room-rail"><section class="panel room-object-options"><div class="room-properties"></div>'+
    (writable?'<details class="room-library"><summary>Mobiliario y paredes</summary><div class="actions"><button type="button" data-wall aria-pressed="false">Dibujar pared</button><button type="button" data-outline>Perímetro irregular</button><button type="button" data-finish-outline hidden>Cerrar perímetro</button><button type="button" data-circle>Salón circular</button><button type="button" data-rectangle>Salón rectangular</button><button type="button" data-undo>Deshacer</button><button type="button" data-redo>Rehacer</button></div><div class="object-library">'+
      [['round-table','Mesa redonda'],['rect-table','Mesa rectangular'],['presidential','Mesa presidencial'],...Object.entries(roomTypes).filter(([type])=>!['table','floor'].includes(type))].map(([type,label])=>'<button draggable="true" type="button" data-type="'+type+'"><span data-object="'+type+'" aria-hidden="true"></span>'+label+'</button>').join('')+
      '</div></details>':'')+'</section>'+
    '<section class="panel assignment-panel" tabindex="-1"><label class="room-search">Buscar invitado<input type="search" id="room-search" placeholder="Nombre o grupo"></label><div class="room-seats"></div></section>'+
    '<details class="room-venue-photos" hidden><summary>Fotos del espacio</summary><div class="cover-gallery"></div></details></aside></div><details class="room-organize-extras"><summary>Mesas y resumen de menús</summary><div data-table-list></div><div data-menu-summary></div><label>Mostrar en el plano<select id="room-display"><option value="photos">Fotos y nombres</option><option value="names">Solo nombres</option><option value="count">Solo ocupación</option></select></label><button type="button" data-catering>Exportar lista para catering</button></details>'+
    '<dialog class="room-options"></dialog>';
  const roomDialog=root.querySelector('.room-options');
  const roomLibrary=root.querySelector('.room-library');
  if(roomLibrary){root.querySelector('.room-library-host').append(roomLibrary);roomLibrary.open=true;}
  const canvas=root.querySelector('canvas'),art=roomPainter(canvas,draw);
  const place=root.querySelector('.room-properties'),seating=root.querySelector('.room-seats');
  if(writable&&current.wedding.demo&&!layout.items.length&&!layout.rev) {
    layout.items=storyRoom(create);
    const exampleTable=layout.items.find(item=>item.name==='Mesa 3').id;
    if(matchMedia('(min-width:660px)').matches) selected=exampleTable;
    layout.assignments=roster.filter(person=>person.rsvp==='Confirmado').slice(0,4).map((person,index)=>({guest:person.id,table:exampleTable,seat:index+1}));
  }
  function thumbnail(plan){
    const {width,length}=plan.dimensions??{width:20,length:13},w=plan.metric?width*50:1000,h=plan.metric?length*50:650;
    return '<svg viewBox="0 0 '+w+' '+h+'" aria-hidden="true"><rect width="'+w+'" height="'+h+'" rx="12" fill="#e4c5a3"/>'+plan.preview.map(item=>item.shape==='round'?'<circle cx="'+item.x+'" cy="'+item.y+'" r="24" fill="#fff6e7" stroke="#82513b" stroke-width="4"/>':'<rect x="'+(item.x-30)+'" y="'+(item.y-17)+'" width="60" height="34" fill="#fff6e7" stroke="#82513b" stroke-width="4"/>').join('')+'</svg>';
  }
  function updateStatus(text){
    const status=root.querySelector('.room-save-status');
    if(status) status.textContent=text??(layout.updated?'Guardado a las '+new Date(layout.updated).toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'}):'');
  }
  function scheduleSave(){
    if(!writable||drag||rangeStart||roomResize||persistenceError||isSaved()) return;
    clearTimeout(saveTimer);
    updateStatus('Cambios pendientes');
    saveTimer=setTimeout(()=>savePlan(),680);
  }
  async function savePlan(){
    clearTimeout(saveTimer);
    if(!writable) return true;
    if(saving&&!await saving) return false;
    if(isSaved()) return true;
    const mark=saveMark(), snapshot=structuredClone(layout), id=layoutId;
    persistenceError='';updateStatus('Guardando…');
    saving=(async()=>{
      try{
        const result=await api(base+'/room/'+id,'PUT',snapshot);
        if(id===layoutId){layout.rev=result.rev;layout.updated=result.updated;saved=mark;updateStatus();}
        const plan=collection.plans.find(item=>item.id===id);
        if(plan) Object.assign(plan,{name:result.name,updated:result.updated,metric:result.metric,dimensions:result.dimensions,preview:result.items.filter(item=>item.type==='table').slice(0,35)});
        return true;
      }catch(error){persistenceError=error.message;updateStatus('Cambios sin guardar');flash(error.message);return false;}
      finally{saving=null;}
    })();
    const done=await saving;
    if(done&&!isSaved()) scheduleSave();
    return done;
  }
  let sceneFrame=0,lastScene='';
  function queueSceneUpdate(){
    if(sceneFrame) return;
    sceneFrame=requestAnimationFrame(()=>{
      sceneFrame=0;
      const key=JSON.stringify([layout.items,layout.dimensions,layout.perimeter]);
      if(viewer&&key!==lastScene){lastScene=key;viewer.update(layout);}
    });
  }
  async function switchView(next){
    if(next===sceneMode) return;
    const host=root.querySelector('.room-3d');
    if(next==='3d'){
      host.hidden=false;
      try{const {mountRoom3D}=await import('./room-3d.js');if(!root.isConnected) return;viewer=mountRoom3D(host,layout,id=>{selected=id;panels();draw();});}
      catch(error){console.warn('Vista 3D no disponible',error);host.hidden=true;flash('No se pudo iniciar la vista 3D. Puedes seguir trabajando en el plano 2D.');return;}
    }else{viewer?.close();viewer=null;host.hidden=true;}
    sceneMode=next;canvas.hidden=next==='3d';root.dataset.roomView=next;
    root.querySelectorAll('[data-view]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.view===next)));
    panels();draw();
  }
  const detach=new MutationObserver(()=>{
    if(root.isConnected) return;
    detach.disconnect();viewer?.close();viewer=null;
  });
  detach.observe(document.querySelector('#root'),{childList:true,subtree:true});
  function wallSegments(){
    const fromItems=layout.items.filter(item=>item.type==='wall').map(item=>{
      const angle=item.angle*Math.PI/180,dx=Math.cos(angle)*item.width/100,dy=Math.sin(angle)*item.width/100;
      return {id:item.id,start:{x:item.x/50-dx,y:item.y/50-dy},end:{x:item.x/50+dx,y:item.y/50+dy}};
    });
    return [...fromItems,...layout.perimeter.map((point,index)=>({id:'perimeter-'+index,start:point,end:layout.perimeter[(index+1)%layout.perimeter.length]}))];
  }
  function attachOpening(item){
    const point={x:item.x/50,y:item.y/50};
    const nearest=wallSegments().map(wall=>({wall,...projectPoint(point,wall)})).sort((a,b)=>a.dist-b.dist)[0];
    if(!nearest||nearest.dist>.85) return;
    const {wall,t}=nearest,dx=wall.end.x-wall.start.x,dy=wall.end.y-wall.start.y;
    item.x=(wall.start.x+dx*t)*50;item.y=(wall.start.y+dy*t)*50;item.angle=normalizeAngle(Math.atan2(dy,dx)*180/Math.PI);
  }
  let roomResize;
  function resizeRoom(input){
    if(!roomResize){remember();roomResize={dimensions:{...layout.dimensions},perimeter:structuredClone(layout.perimeter),walls:structuredClone(layout.items.filter(item=>['wall','door','window','column'].includes(item.type)))};}
    const value=Number(input.value),{width,length}=roomResize.dimensions;
    const next=input.dataset.dimension?{...roomResize.dimensions,[input.dataset.dimension]:value}:{width:value,length:clamp(length*value/width,3,60)};
    const bounds=roomResize.perimeter.length?bbox(roomResize.perimeter):null;
    layout.perimeter=bounds?roomResize.perimeter.map(point=>({x:point.x*next.width/width,y:point.y*next.length/length})):[];layout.dimensions=next;
    for(const source of roomResize.walls){
      const item=layout.items.find(item=>item.id===source.id),scaleX=next.width/width,scaleY=next.length/length;
      item.x=source.x*scaleX;item.y=source.y*scaleY;
      if(item.type==='wall'){
        const angle=source.angle*Math.PI/180,x=Math.cos(angle)*scaleX,y=Math.sin(angle)*scaleY;
        item.width=clamp(source.width*Math.hypot(x,y),6,3000);item.angle=normalizeAngle(Math.atan2(y,x)*180/Math.PI);
      }
    }
    input.closest('label')?.querySelector('output')?.replaceChildren(value.toFixed(1)+' m');
    resetCamera();draw();
  }
  function endRoomResize(){roomResize=null;panels();draw();}
  function baseReference(){
    const {width,length}=layout.dimensions, ratio=Math.min(width/background.naturalWidth,length/background.naturalHeight);
    const w=background.naturalWidth*ratio,h=background.naturalHeight*ratio;
    return layout.referenceBox??{x:(width-w)/2,y:(length-h)/2,width:w,height:h};
  }
  function calibrate(){
    if(!background?.naturalWidth){calibration=[];flash('Espera a que aparezca el plano de referencia.');return;}
    const [from,to]=calibration, measured=Math.hypot(to.x-from.x,to.y-from.y);
    if(measured<.05){calibration=[];draw();return;}
    const modal=document.createElement('dialog');root.append(modal);
    presentDialog(modal,{id:'calibrate-title',text:'Calibrar escala'},'<label>Distancia real en metros<input name="distance" type="number" min="0.1" max="60" step="0.01" required></label>','<button type="button" data-dialog-close>Cancelar</button><button class="primary">Aplicar escala</button>','data-calibrate-form');
    modal.querySelector('form').addEventListener('submit',event=>{
      event.preventDefault();const factor=Number(event.target.elements.distance.value)/measured,reference=baseReference();
      const box={x:from.x+(reference.x-from.x)*factor,y:from.y+(reference.y-from.y)*factor,width:reference.width*factor,height:reference.height*factor};
      if(Object.values(box).some(value=>Math.abs(value)>180)){modal.querySelector('.error').textContent='Escoge dos puntos más separados.';return;}
      remember();layout.referenceBox=box;modal.close();
    });
    modal.addEventListener('close',()=>{modal.remove();calibration=[];tool='';draw();},{once:true});
  }
  async function importPlan(file,pageNo){
    if(file.size>20*1024*1024) throw Error('Selecciona un archivo de hasta 20 MB.');
    let image;
    if(file.type==='application/pdf'||file.name.toLowerCase().endsWith('.pdf')){
      const pdf=await import('/vendor/pdf.min.mjs');pdf.GlobalWorkerOptions.workerSrc='/vendor/pdf.worker.min.mjs';
      const loading=pdf.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,useWasm:false,useSystemFonts:true,enableXfa:false});
      try{
        const doc=await loading.promise;
        if(pageNo>doc.numPages) throw Error('El PDF solo tiene '+doc.numPages+' páginas.');
        const page=await doc.getPage(pageNo);
        const first=page.getViewport({scale:1}),viewport=page.getViewport({scale:1800/Math.max(first.width,first.height)});
        image=document.createElement('canvas');image.width=Math.ceil(viewport.width);image.height=Math.ceil(viewport.height);
        await page.render({canvas:image,canvasContext:image.getContext('2d'),viewport}).promise;
      }finally{await loading.destroy();}
    }else{
      const bitmap=await createImageBitmap(file);
      try{
        const ratio=Math.min(1,1800/Math.max(bitmap.width,bitmap.height));
        image=document.createElement('canvas');image.width=Math.max(1,Math.floor(bitmap.width*ratio));image.height=Math.max(1,Math.floor(bitmap.height*ratio));
        image.getContext('2d').drawImage(bitmap,0,0,image.width,image.height);
      }finally{bitmap.close();}
    }
    for(const quality of [.9,.72,.55,.36]){
      const value=image.toDataURL('image/webp',quality);if(value.length<1390000) return value;
    }
    throw Error('La página es demasiado grande. Prueba a recortarla antes de importar.');
  }
  function drawSelector(){
    if(!roomDialog.open) return;
    const plan=collection.plans.find(item=>item.id===layoutId);
    const available=collection.plans.filter(item=>(item.venue??'')===venue);
    const chosen=available.find(item=>item.id===layoutId);
    const provider=places.find(place=>place.id===venue);
    const templates=templateCache.get(provider?.catalogId);
    presentDialog(roomDialog,{id:'room-options-title',text:'Salones y distribuciones'},
      '<div class="compact-modal"><label>Establecimiento<select id="room-venue">'+options(places.map(place=>[place.id,place.name]),venue,'Salón personalizado')+'</select></label>'+
      (available.length?'<div class="saved-plans">'+available.map(item=>'<button type="button" data-open-plan="'+esc(item.id)+'" aria-pressed="'+(item.id===layoutId)+'">'+thumbnail(item)+'<strong>'+esc(item.name)+'</strong><small>'+esc(item.room)+(item.updated?' · '+new Date(item.updated).toLocaleDateString('es-ES'):'')+'</small></button>').join('')+'</div>':'<p>Este establecimiento todavía no tiene planos. Crea aquí su primera distribución.</p>')+
      (provider?.catalogId?'<details><summary>Plantillas del establecimiento</summary>'+(templates?.length?templates.map(item=>'<div class="room-template-choice"><p><strong>'+esc(item.room??'Salón')+'</strong> · '+esc(item.confidence)+(item.count==null?'':' · '+item.count+' aportaciones')+'</p>'+(writable?'<button type="button" data-import-template="'+esc(item.id)+'">Crear copia editable</button>':'')+'</div>').join(''):'<p>Sin plantillas publicadas con permiso de uso.</p>')+'</details>':'')+
      (writable?'<details><summary>Crear salón</summary><div class="compact-modal"><label>Nombre del salón<input id="variant-room" placeholder="Ej. Terraza" maxlength="100"></label><button type="button" data-variant="create">Crear salón</button></div></details>'+
      (chosen?'<details><summary>Gestionar distribuciones</summary><div class="compact-modal"><label>Nombre de esta distribución<input id="room-name" value="'+esc(layout.name)+'"></label><button type="button" data-variant="rename">Renombrar</button><label>Nombre de la alternativa<input id="variant-name" placeholder="Ej. Banquete" maxlength="100"></label><button type="button" data-variant="copy">Duplicar distribución</button>'+
      (!collection.activePlans.includes(layoutId)?'<div class="actions"><button type="button" data-variant="activate">Activar</button><button type="button" data-variant="delete">Eliminar distribución</button></div>':'')+'</div></details>':'')+
      (mode==='design'&&chosen?'<details><summary>Plantilla e imagen de referencia</summary><div class="compact-modal"><label>Plantilla<select id="room-template"><option value="">Selecciona</option><option value="banquet">Banquete ilustrado</option><option value="imperial">Mesas imperiales</option><option value="blank">Sala vacía</option></select></label><button type="button" data-template>Aplicar plantilla</button>'+
      fileControl('id="room-image" accept="image/png,image/jpeg,image/webp,application/pdf"','Importar imagen o PDF')+'<label>Página del PDF<input id="room-pdf-page" type="number" min="1" value="1"></label>'+(layout.reference?'<div class="actions"><button type="button" data-calibrate-reference>Calibrar referencia</button><button type="button" data-clear-image>Quitar referencia</button></div>':'')+'</div></details>':''):'')+
      '</div>','<button type="button" data-dialog-close>Volver al plano</button>');
    if(provider?.catalogId&&!templates) loadTemplates();
  }
  function handles(item){
    const w=item.width/2,h=item.height/2;
    return [{x:0,y:-h-34,kind:'rotate'},{x:w,y:h,kind:'scale'},
      ...(item.type!=='table'||item.shape==='rectangle'?[{x:-w,y:0,kind:'width'},{x:0,y:h,kind:'height'}]:[])];
  }
  const initials=name=>name.split(/\s+/).slice(0,2).map(part=>part[0]).join('');
  function draw(){
    scheduleSave();
    const ctx=canvas.getContext('2d');
    ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#eee0ce';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.setTransform(canvas.width/camera.w,0,0,canvas.height/camera.h,-camera.x*canvas.width/camera.w,-camera.y*canvas.height/camera.h);
    art.ground(activeExport?null:background,layout);
    if(outline.length||calibration.length){
      const points=calibration.length?calibration:outline;
      ctx.beginPath();ctx.lineWidth=3;ctx.strokeStyle='#a35842';
      points.forEach((p,i)=>i?ctx.lineTo(p.x*50,p.y*50):ctx.moveTo(p.x*50,p.y*50));ctx.stroke();
      for(const p of points){ctx.beginPath();ctx.arc(p.x*50,p.y*50,7,0,Math.PI*2);ctx.fillStyle='#a35842';ctx.fill();}
    }
    if(viewer&&!activeExport&&sceneMode==='3d') queueSceneUpdate();
    for(const object of sceneOrder(layout)){
      if(background?.naturalWidth&&object.type==='floor'&&object.id!==selected) continue;
      const used=object.type==='table'?tableSummary(object,layout.assignments,guests).used:0;
      art.item(object,!activeExport&&object.id===selected,used);
    }
    const item=currentItem();
    if(!item||activeExport) return;
    if(mode==='design'){
      ctx.save();ctx.translate(item.x,item.y);ctx.rotate(item.angle*Math.PI/180);ctx.fillStyle='#fffaf3';ctx.strokeStyle='#9c4d36';ctx.lineWidth=3;
      const radius=canvas.clientWidth<600?13:8;
      ctx.strokeRect(-item.width/2,-item.height/2,item.width,item.height);
      ctx.beginPath();ctx.moveTo(0,-item.height/2);ctx.lineTo(0,-item.height/2-34);ctx.stroke();
      for(const {x,y,kind} of handles(item)){
        ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);ctx.fill();ctx.stroke();
        if(kind==='rotate'){ctx.font='bold 18px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#753b2b';ctx.fillText('↻',x,y);ctx.fillStyle='#fffaf3';}
      }
      ctx.restore();
    }else if(item.type==='table'&&view!=='count'){
      const people=tableSummary(item,layout.assignments,guests).occupants;
      for(const [index,entry] of people.entries()){
        const a=(entry.seat?entry.seat-1:index)*2*Math.PI/(entry.seat?Math.max(item.capacity,people.length):people.length)-Math.PI/2+item.angle*Math.PI/180;
        const x=clamp(item.x+Math.cos(a)*(item.width/2+38),54,layout.dimensions.width*50-42),y=clamp(item.y+Math.sin(a)*(item.height/2+31),15,layout.dimensions.length*50-15);
        const name=entry.guest.name.split(' · ')[0];
        ctx.font=(canvas.clientWidth<550?'600 22px':'600 15px')+' system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
        const width=Math.min(canvas.clientWidth<550?145:120,ctx.measureText(name).width+12);
        if(view==='photos'&&entry.guest.photoId){
          if(!portraits.has(entry.guest.photoId)){
            const picture=new Image();picture.onload=draw;picture.src=base+'/invitation-media/'+encodeURIComponent(entry.guest.photoId);
            portraits.set(entry.guest.photoId,picture);
          }
          const picture=portraits.get(entry.guest.photoId);
          if(picture.complete&&picture.naturalWidth){
            ctx.save();ctx.beginPath();ctx.arc(x,y-22,13,0,Math.PI*2);ctx.clip();ctx.drawImage(picture,x-13,y-35,26,26);ctx.restore();
          }
        }
        ctx.fillStyle='#fffaf3';ctx.fillRect(x-width/2,y-12,width,24);
        ctx.fillStyle='#3e281d';ctx.fillText(name,x,y,width-6);
      }
    }
  }
  function image(){
    background=null;
    if(layout.reference){
      background=new Image();background.onload=draw;background.src=layout.reference;
    }
    draw();
  }
  const scaleOf=item=>Math.round(item.width/roomObjects[item.type].size[0]*100);
  const inspectorTitle=(name,action)=>'<div class="room-table-heading"><strong>'+esc(name)+'</strong><button type="button" class="icon-control" '+action+' aria-label="Cerrar inspector">×</button></div>';
  function panels(){
    root.dataset.roomMode=mode;
    const item=currentItem(), roomSize=layout.dimensions??{width:20,length:13}, chosen=tables().find(table=>table.id===selected);
    const library=root.querySelector('.room-library');
    if(library) library.hidden=mode!=='design'||sceneMode==='3d';
    root.querySelector('[data-current-plan]').textContent='Plano privado · '+(places.find(place=>place.id===(layout.venue??''))?.name??'Salón personalizado')+' · '+layout.name;
    const photos=root.querySelector('.room-venue-photos'), venueKey=layout.venue??'';
    if(photos.dataset.venue!==venueKey){
      photos.dataset.venue=venueKey;
      const items=(current.coverGallery??[]).filter(photo=>photo.supplier&&photo.supplier===venueKey);
      photos.hidden=!items.length;
      photos.querySelector('.cover-gallery').innerHTML=items.map(photo=>'<a target="_blank" rel="noopener" href="'+base+'/invitation-media/'+photo.id+'"><img width="90" height="67" src="'+base+'/invitation-media/'+photo.id+'" alt="Fotografía autorizada del espacio"></a>').join('');
    }
    const range=(key,label,min,max,value,unit='')=>'<label class="room-range"><span>'+label+'</span><input type="range" data-prop="'+key+'" min="'+min+'" max="'+max+'" value="'+value+'"><output>'+(unit===' m'?(value/50).toFixed(2):value)+unit+'</output></label>';
    if(mode==='design'){
      place.innerHTML=item?(inspector&&writable?inspectorTitle(item.name,'data-close-inspector')+
        '<div class="inspector-fields"><label>Nombre<input data-prop="name" value="'+esc(item.name)+'"></label>'+
        (item.type==='table'?'<label>Capacidad<input type="number" data-prop="capacity" min="1" max="100" value="'+item.capacity+'"></label><label>Forma<select data-prop="shape">'+options([['round','Redonda'],['rectangle','Rectangular']],item.shape,'Elegir')+'</select></label>':'')+
        '</div><label class="inline-check"><input type="checkbox" data-lock-size'+(lock?' checked':'')+'> Mantener proporciones</label>'+range('scale','Escala',6,Math.max(300,scaleOf(item)),scaleOf(item),' %')+
        (item.type!=='table'||item.shape==='rectangle'?range('width','Ancho',6,1000,item.width,' m')+range('height','Largo',6,1000,item.height,' m'):'')+
        range('angle','Giro',0,359,item.angle,'°')+
        '<div class="actions"><button type="button" data-select-room aria-label="Volver a herramientas del salón">Herramientas del salón</button><button type="button" class="icon-control danger-icon" data-delete-item aria-label="Eliminar elemento">⌫</button></div>':
        '<button type="button" data-open-inspector>Propiedades · '+esc(item.name)+'</button><button type="button" data-select-room>Herramientas del salón</button>'):
        '<div class="room-table-heading"><strong>Diseño del salón</strong></div><div class="inspector-fields">'+[['width','Ancho'],['length','Largo']].map(([key,label])=>'<label>'+label+' · '+roomSize[key]+' m<input data-dimension="'+key+'" type="range" min="3" max="60" value="'+roomSize[key]+'"><output>'+roomSize[key]+' m</output></label>').join('')+
        '</div><label>Escala del salón<input data-room-scale type="range" min="3" max="60" value="'+roomSize.width+'"></label><label>Elegir elemento del plano<select id="room-item">'+options(layout.items.filter(x=>x.type!=='floor').map(x=>[x.id,x.name]),selected,'Selecciona')+'</select></label>';
      return;
    }
    const data=chosen&&tableSummary(chosen,layout.assignments,guests);
    const assigned=new Set(layout.assignments.map(row=>row.guest)), term=search.trim().toLocaleLowerCase('es');
    const available=roster.filter(person=>!assigned.has(person.id)&&(person.name+' '+(person.group??'')).toLocaleLowerCase('es').includes(term));
    root.querySelector('.room-search').hidden=!adding||!chosen;
    const row=({guest,seat})=>{
      const name=esc(guest.name), portrait=guest.photoId?'<img src="'+base+'/invitation-media/'+esc(guest.photoId)+'" alt="">':esc(initials(guest.name));
      const avatar=current.role==='owner'?fileControl('data-person-photo="'+esc(guest.id)+'" aria-label="Cambiar foto de '+name+'" accept="image/jpeg,image/png,image/webp"',portrait,'seat-avatar'):'<span class="seat-avatar">'+portrait+'</span>';
      const occupied=new Set(layout.assignments.filter(row=>row.table===chosen.id&&row.guest!==guest.id).map(row=>row.seat));
      const seatLabel=seat?'Asiento '+seat:'Elegir asiento';
      const seatControl=writable?(seatEditor===guest.id?'<select class="seat-position" aria-label="Asiento de '+name+'" data-person-seat="'+esc(guest.id)+'">'+options(Array.from({length:chosen.capacity},(_,i)=>i+1).filter(number=>!occupied.has(number)).map(number=>[String(number),'Asiento '+number]),String(seat??''),'Sin asiento fijo')+'</select>':'<button type="button" class="seat-position-link" data-edit-seat="'+esc(guest.id)+'" aria-label="Cambiar asiento de '+name+'">'+seatLabel+'</button>'):(seat?' · '+seatLabel:'');
      return '<li class="occupant-row">'+avatar+'<span><strong>'+name+'</strong><small>'+esc(guest.group??'')+seatControl+'</small></span>'+
        (writable?'<select class="seat-menu" aria-label="Menú de '+name+'" data-person-menu="'+esc(guest.id)+'">'+options([...new Set([...menus,...(guest.menu?[guest.menu]:[])])].map(menu=>[menu,menu]),guest.menu,'Sin menú')+'</select><button type="button" class="icon-control danger-icon" data-unassign="'+esc(guest.id)+'" aria-label="Retirar a '+name+' de la mesa">×</button>':'<small>'+esc(guest.menu??'Sin menú')+'</small>')+'</li>';
    };
    seating.innerHTML=chosen?inspectorTitle(chosen.name+' · '+data.used+'/'+chosen.capacity,'data-close-table')+
      (adding?'<div class="guest-queue">'+(available.length?available.map(person=>'<label><input type="checkbox" data-pick="'+esc(person.id)+'"'+(picked.has(person.id)?' checked':'')+'><span>'+esc(person.name)+'</span><small>'+esc(person.group??'')+'</small></label>').join(''):'<p class="sub">Sin comensales disponibles.</p>')+'</div><div class="actions"><button type="button" data-cancel-picks>Volver</button><button type="button" class="primary" data-assign-selected>Asignar a '+esc(chosen.name)+'</button></div>':
      (writable?'<button type="button" data-add-people>＋ Añadir invitados</button>':'')+
      (data.occupants.length?'<ul class="occupants">'+data.occupants.map(row).join('')+'</ul>':'<p class="sub">Mesa vacía.</p>')):
      (tables().length?'<p class="sub">Selecciona una mesa en el plano o en el listado.</p>':'<p class="sub">Aún no hay mesas.</p>'+(writable?'<button type="button" class="room-design-start" data-mode="design">Diseñar salón</button>':''));
    const menuTotals=new Map();
    const list=tables().map(table=>{
      const summary=tableSummary(table,layout.assignments,guests);
      for(const [menu,count] of Object.entries(summary.menus)) menuTotals.set(menu,(menuTotals.get(menu)??0)+count);
      return '<li><button type="button" data-show-table="'+esc(table.id)+'">'+esc(table.name)+'</button><span>'+summary.used+'/'+table.capacity+'</span>'+
        (writable?'<button type="button" class="icon-control" data-add-to-table="'+esc(table.id)+'" aria-label="Añadir invitados a '+esc(table.name)+'">＋</button>':'')+'</li>';
    });
    root.querySelector('[data-table-list]').innerHTML=list.length?'<ul class="room-table-list">'+list.join('')+'</ul>':'<p class="sub">Aún no hay mesas.</p>';
    const total=[...menuTotals.values()].reduce((sum,count)=>sum+count,0);
    root.querySelector('[data-menu-summary]').innerHTML=total?'<ul class="room-menu-breakdown">'+
      [...menuTotals].map(([menu,count])=>'<li><span>'+esc(menu)+'</span><progress max="'+total+'" value="'+count+'" aria-label="'+esc(menu)+'"></progress><strong>'+count+'</strong></li>').join('')+'</ul>':'<p class="sub">Sin menús asignados a las mesas.</p>';
  }
  function setScale(item,start,value){
    const factor=clamp(value,Math.max(6/start.width,6/start.height),Math.min(1000/start.width,1000/start.height));
    item.width=Math.round(start.width*factor);item.height=Math.round(start.height*factor);
  }
  const point=event=>{
    const bounds=canvas.getBoundingClientRect();
    return {x:camera.x+(event.clientX-bounds.left)*camera.w/bounds.width,y:camera.y+(event.clientY-bounds.top)*camera.h/bounds.height};
  };
  const viewport=root.querySelector('.room-viewport'),pointers=new Map();
  function resetCamera(){
    const w=Math.max(layout.dimensions.width*50,layout.dimensions.length*50*1000/650)*1.10,h=w*650/1000;
    fit={x:(layout.dimensions.width*50-w)/2,y:(layout.dimensions.length*50-h)/2,w,h};camera={...fit};zoom=1;
  }
  function zoomTo(value,x=viewport.clientWidth/2,y=viewport.clientHeight/2){
    const next=clamp(value,.6,6),scale=zoom/next;
    const rx=x/Math.max(1,viewport.clientWidth),ry=y/Math.max(1,viewport.clientHeight);
    camera={x:camera.x+rx*camera.w*(1-scale),y:camera.y+ry*camera.h*(1-scale),w:camera.w*scale,h:camera.h*scale};
    zoom=next;draw();
  }
  function pair(){
    const [a,b]=pointers.values();
    return b?{distance:Math.hypot(b.x-a.x,b.y-a.y),x:(a.x+b.x)/2,y:(a.y+b.y)/2}:null;
  }
  canvas.addEventListener('wheel',event=>{
    event.preventDefault();const bounds=viewport.getBoundingClientRect();
    zoomTo(zoom*Math.exp(-event.deltaY*.0014),event.clientX-bounds.left,event.clientY-bounds.top);
  },{passive:false});
  canvas.addEventListener('pointerdown',event=>{
    if(event.button!==0) return;
    touchDown(pointers,event);
    canvas.setPointerCapture(event.pointerId);
    if(pointers.size>1){drag=null;return;}
    const p=point(event);
    if(mode==='design'&&writable&&tool){
      const physical=snapPoint({x:clamp(p.x/50,0,60),y:clamp(p.y/50,0,60)},wallSegments(),{grid:.05});
      if(tool==='outline'){outline.push(physical);draw();return;}
      if(tool==='calibrate'){
        calibration.push(physical);draw();
        if(calibration.length===2) calibrate();
        return;
      }
    }
    if(mode==='design'&&writable&&wallMode){
      const first=snapPoint({x:p.x/50,y:p.y/50},wallSegments());
      remember();const item=create('wall',clamp(first.x*50,0,3000),clamp(first.y*50,0,3000));item.width=6;layout.items.push(item);selected=item.id;
      drag={kind:'wall',item,start:{x:item.x,y:item.y}};draw();return;
    }
    const current=currentItem();
    if(mode==='design'&&writable&&current){
      const local=toLocal(p,current);
      const hit=handles(current).find(handle=>Math.hypot(local.x-handle.x,local.y-handle.y)<(event.pointerType==='touch'?34:18));
      if(hit){
        remember();drag={kind:hit.kind,item:current,width:current.width,height:current.height,distance:Math.hypot(local.x,local.y),first:local,initial:{...current,x:current.x/50,y:current.y/50,w:current.width/50,d:current.height/50}};
        return;
      }
    }
    const item=sceneOrder(layout).reverse().find(item=>{
      if(item.type==='floor'||mode==='organize'&&item.type!=='table') return false;
      const local=toLocal(p,item);return Math.abs(local.x)<=item.width/2&&Math.abs(local.y)<=item.height/2;
    });
    if(item?.id!==selected){adding=false;seatEditor='';picked.clear();}
    selected=item?.id??'';inspector=true;panels();draw();
    if(mode==='design'&&writable&&item){remember();drag={kind:'move',item,dx:item.x-p.x,dy:item.y-p.y};}
    else if(!item) drag={kind:'pan',x:event.clientX,y:event.clientY,view:{...camera}};
  });
  canvas.addEventListener('pointermove',event=>{
    if(!pointers.has(event.pointerId)) return;
    const before=pair();pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    if(before?.distance>0){
      const after=pair(),bounds=viewport.getBoundingClientRect();
      zoomTo(zoom*after.distance/before.distance,before.x-bounds.left,before.y-bounds.top);
      camera.x-=(after.x-before.x)*camera.w/viewport.clientWidth;camera.y-=(after.y-before.y)*camera.h/viewport.clientHeight;draw();return;
    }
    if(!drag) return;
    if(drag.kind==='pan'){
      if(isTap(drag.x-event.clientX,drag.y-event.clientY,event.pointerType)) return;
      camera.x=drag.view.x+(drag.x-event.clientX)*camera.w/viewport.clientWidth;camera.y=drag.view.y+(drag.y-event.clientY)*camera.h/viewport.clientHeight;draw();return;
    }
    const p=point(event),item=drag.item;
    if(drag.kind==='move'){item.x=clamp(Math.round(p.x+drag.dx),0,3000);item.y=clamp(Math.round(p.y+drag.dy),0,3000);}
    if(drag.kind==='wall'){
      const end=snapPoint({x:clamp(p.x/50,0,60),y:clamp(p.y/50,0,60)},wallSegments().filter(wall=>wall.id!==item.id)),x=end.x*50,y=end.y*50;
      item.x=(drag.start.x+x)/2;item.y=(drag.start.y+y)/2;
      item.width=clamp(Math.hypot(x-drag.start.x,y-drag.start.y),6,3000);
      item.angle=normalizeAngle(Math.atan2(y-drag.start.y,x-drag.start.x)*180/Math.PI);
    }
    if(drag.kind==='scale') setScale(item,drag,Math.hypot(p.x-item.x,p.y-item.y)/drag.distance);
    if(drag.kind==='rotate') item.angle=normalizeAngle(Math.atan2(p.y-item.y,p.x-item.x)*180/Math.PI+90);
    if(drag.kind==='width'||drag.kind==='height'){
      const local=toLocal(p,item),width=drag.kind==='width';
      const sized=resizeTable(drag.initial,width?'w':'d',(width?drag.first.x-local.x:local.y-drag.first.y)/50);
      if(lock) setScale(item,drag,(width?sized.w*50/drag.width:sized.d*50/drag.height));
      else {item.width=sized.w*50;item.height=sized.d*50;item.x=clamp((width?2*drag.initial.x-sized.x:sized.x)*50,0,3000);item.y=clamp((width?2*drag.initial.y-sized.y:sized.y)*50,0,3000);}
    }
    draw();
  });
  canvas.addEventListener('lostpointercapture',event=>{
    touchUp(pointers,event);
    if(drag?.kind==='move'&&['door','window'].includes(drag.item.type)) attachOpening(drag.item);
    drag=null;panels();draw();
  });
  canvas.addEventListener('keydown',event=>{
    const item=currentItem();
    const delta={ArrowLeft:[-5,0],ArrowRight:[5,0],ArrowUp:[0,-5],ArrowDown:[0,5]}[event.key];
    if(mode!=='design'||!writable||!item||!delta) return;
    event.preventDefault();remember();
    item.x=clamp(item.x+delta[0],0,3000);item.y=clamp(item.y+delta[1],0,3000);panels();draw();
  });
  function insert(preset,p){
    const isTable=['round-table','rect-table','presidential'].includes(preset);
    if(!isTable&&!Object.hasOwn(roomObjects,preset)||preset==='floor') return;
    const item=create(isTable?'table':preset,clamp(p.x,0,3000),clamp(p.y,0,3000));
    if(preset==='round-table') Object.assign(item,{width:90,height:90});
    if(preset==='door'||preset==='window') attachOpening(item);
    if(preset==='rect-table') Object.assign(item,{shape:'rectangle',width:140,height:90});
    if(preset==='presidential') Object.assign(item,{shape:'rectangle',style:'presidential',width:220,height:65,name:'Mesa presidencial'});
    remember();layout.items.push(item);selected=item.id;panels();draw();
  }
  let touchObject=null,dropAt=0;
  const library=root.querySelector('.room-library');
  library?.addEventListener('pointerdown',event=>{
    const button=event.target.closest('[data-type]');
    if(mode!=='design'||event.pointerType==='mouse'||!button) return;
    touchObject={id:event.pointerId,type:button.dataset.type,x:event.clientX,y:event.clientY};
    button.setPointerCapture(event.pointerId);
  });
  library?.addEventListener('pointerup',event=>{
    const object=touchObject;touchObject=null;
    if(!object||object.id!==event.pointerId||Math.hypot(event.clientX-object.x,event.clientY-object.y)<10) return;
    dropAt=Date.now();
    const box=viewport.getBoundingClientRect();
    if(event.clientX>=box.left&&event.clientX<=box.right&&event.clientY>=box.top&&event.clientY<=box.bottom) insert(object.type,point(event));
  });
  library?.addEventListener('pointercancel',()=>{touchObject=null;});
  root.addEventListener('dragstart',event=>{
    if(mode==='design'&&event.target.dataset.type) event.dataTransfer.setData('text/plain',event.target.dataset.type);
  });
  canvas.addEventListener('dragover',event=>{if(mode==='design'&&writable)event.preventDefault();});
  canvas.addEventListener('drop',event=>{
    if(mode!=='design'||!writable) return;
    event.preventDefault();insert(event.dataTransfer.getData('text/plain'),point(event));
  });

  root.addEventListener('input',event=>{
    if(event.target.id==='room-search'){search=event.target.value;panels();}
    if(event.target.matches('input[type=range][data-prop]')&&currentItem()) applyRange(event.target);
    if(event.target.matches('[data-dimension],[data-room-scale]')) resizeRoom(event.target);
  });
  function applyRange(input){
    const item=currentItem(), key=input.dataset.prop;
    if(rangeStart?.input!==input){remember();rangeStart={input,width:item.width,height:item.height,scale:scaleOf(item)};}
    if(key==='scale') setScale(item,rangeStart,Number(input.value)/rangeStart.scale);
    else if(lock&&['width','height'].includes(key)) setScale(item,rangeStart,Number(input.value)/rangeStart[key]);
    else item[key]=Number(input.value);
    input.parentElement.querySelector('output').textContent=key==='scale'?scaleOf(item)+' %':key==='angle'?input.value+'°':(Number(input.value)/50).toFixed(2)+' m';
    for(const field of ['width','height','scale']) if(field!==key){
      const sibling=place.querySelector('[data-prop="'+field+'"]');
      if(sibling){sibling.value=field==='scale'?scaleOf(item):item[field];sibling.parentElement.querySelector('output').textContent=(field==='scale'?sibling.value+' %':(Number(sibling.value)/50).toFixed(2)+' m');}
    }
    draw();
  }
  root.addEventListener('change',async event=>{
    const input=event.target;
    try{
      if(input.id==='room-venue'){venue=input.value;drawSelector();return;}
      if(input.matches('[data-lock-size]')){lock=input.checked;return;}
      if(input.id==='room-display'){view=input.value;draw();return;}
      if(input.dataset.dimension||input.matches('[data-room-scale]')){endRoomResize();return;}
      if(input.dataset.personPhoto&&input.files[0]){
        const photoId=await uploadPrivatePhoto(base,input.files[0]);
        let data;
        try{data=await api(base+'/room-photo/'+input.dataset.personPhoto,'PUT',{photoId});}
        catch(error){await api(base+'/private-media/'+photoId,'DELETE').catch(()=>{});throw error;}
        Object.assign(guests.find(item=>item.id===data.id),data);roster=weddingRoster(guests);
        Object.assign(current.records.find(item=>item.id===data.id),data);
        panels();draw();return;
      }
      if(input.dataset.personSeat){
        const row=layout.assignments.find(row=>row.guest===input.dataset.personSeat&&row.table===selected),seat=input.value?Number(input.value):null;
        if(row&&(!seat||!layout.assignments.some(other=>other!==row&&other.table===selected&&other.seat===seat))) row.seat=seat;
        seatEditor='';panels();draw();return;
      }
      if(input.dataset.personMenu){
        const person=input.dataset.personMenu;
        const data=await api(base+'/room-menu/'+encodeURIComponent(person).replace('%3A',':'),'PUT',{menu:input.value});
        const stored=guests.find(item=>item.id===data.id);
        Object.assign(stored,data);roster=weddingRoster(guests);
        Object.assign(current.records.find(item=>item.id===data.id),data);
        panels();draw();return;
      }
      if(input.id==='room-item'){selected=input.value;panels();draw();}
      if(input.dataset.pick){if(input.checked)picked.add(input.dataset.pick);else picked.delete(input.dataset.pick);}

      if(input.dataset.prop&&currentItem()){
        if(input.type==='range'){if(rangeStart?.input!==input) applyRange(input);rangeStart=null;scheduleSave();return;}
        remember();
        const key=input.dataset.prop;
        if(key==='shape'&&input.value==='round') delete currentItem().style;
        currentItem()[key]=['number','range'].includes(input.type)?(key==='angle'?normalizeAngle(Number(input.value)):clamp(Number(input.value),Number(input.min),Number(input.max))):input.value;
        panels();draw();
      }
      if(input.id==='room-image'&&input.files[0]){
        remember();layout.reference=await importPlan(input.files[0],Number(root.querySelector('#room-pdf-page')?.value)||1);
        layout.referenceBox=null;image();roomDialog.close();if(sceneMode==='3d') await switchView('2d');tool='calibrate';calibration=[];
        flash('Toca los dos extremos de una distancia conocida en el plano.');
      }
    }catch(error){flash(error.message);}
  });
  const download=(url,name)=>{const link=document.createElement('a');link.href=url;link.download=name;link.click();};
  root.addEventListener('click',async event=>{
    const button=event.target.closest('button');
    if(!button||button.closest('.select-ui')) return;
    try{
      const field=id=>root.querySelector('#'+id)?.value;
      if(button.dataset.importTemplate){
        if(!await savePlan()) return;
        const provider=places.find(place=>place.id===venue),template=templateCache.get(provider.catalogId).find(item=>item.id===button.dataset.importTemplate);
        if(!await confirmAction('Se creará una copia editable sin cambiar tus distribuciones. ¿Continuar?')) return;
        collection=await api(base+'/rooms','POST',{action:'import',provider:provider.catalogId,template:template.id,room:template.room??'Salón',venue,name:('Plantilla · '+(template.room??provider.name)).slice(0,100)});
        await selectLayout(collection.created);roomDialog.close();return;
      }
      if(button.dataset.openPlan){if(await savePlan()) {await selectLayout(button.dataset.openPlan);roomDialog.close();}return;}
      if(button.dataset.view){await switchView(button.dataset.view);return;}
      if(button.matches('[data-fit-3d]')){viewer?.fit();return;}
      if(button.dataset.variant){
        const action=button.dataset.variant;
        if(!await savePlan()) return;
        if(action==='delete'&&!await confirmAction('¿Eliminar la distribución seleccionada?')) return;
        if(action==='activate'&&!await confirmAction('¿Usar esta distribución para las mesas activas de la boda?')) return;
        const activePlan=collection.plans.find(item=>item.id===layoutId);
        const body={action,id:layoutId,venue,name:action==='create'?'Distribución inicial':action==='rename'?field('room-name'):field('variant-name'),room:action==='copy'?activePlan.room:field('variant-room')};
        collection=await api(base+'/rooms','POST',body);
        await selectLayout(collection.created??(action==='delete'?collection.active:layoutId));return;
      }
      if(button.matches('[data-focus-options]')){roomDialog.showModal();drawSelector();roomDialog.querySelector('.select-trigger')?.focus();return;}
      if(button.matches('[data-close-inspector]')){inspector=false;panels();return;}
      if(button.matches('[data-open-inspector]')){inspector=true;panels();return;}
      if(button.matches('[data-select-room]')){selected='';panels();draw();return;}
      if(button.dataset.showTable||button.dataset.addToTable){
        selected=button.dataset.showTable||button.dataset.addToTable;search='';picked.clear();adding=!!button.dataset.addToTable;
        root.querySelector('#room-search').value='';panels();draw();
        root.querySelector('.room-workbench').scrollIntoView({block:'nearest'});
        if(adding&&!matchMedia('(pointer: coarse)').matches) root.querySelector('#room-search').focus({preventScroll:true});
        return;
      }
      if(button.dataset.mode){
        mode=button.dataset.mode;selected='';adding=false;wallMode=false;
        root.querySelectorAll('.room-tabs [data-mode]').forEach(item=>item.setAttribute('aria-pressed',String(item.dataset.mode===mode)));
        if(mode==='design') root.querySelector('.room-library').open=true;
        panels();draw();return;
      }
      if(button.matches('[data-close-table]')){selected='';adding=false;seatEditor='';panels();draw();return;}
      if(button.dataset.editSeat){seatEditor=seatEditor===button.dataset.editSeat?'':button.dataset.editSeat;panels();seating.querySelector('[data-person-seat]')?.focus();return;}
      if(button.matches('[data-add-people]')){adding=true;search='';picked.clear();root.querySelector('#room-search').value='';panels();if(!matchMedia('(pointer: coarse)').matches) root.querySelector('#room-search').focus({preventScroll:true});return;}
      if(button.matches('[data-cancel-picks]')){adding=false;picked.clear();panels();return;}
      if(button.matches('[data-wall]')){tool='';wallMode=!wallMode;button.setAttribute('aria-pressed',String(wallMode));return;}
      if(button.matches('[data-outline]')){wallMode=false;tool='outline';outline=[];root.querySelector('[data-finish-outline]').hidden=false;flash('Toca los vértices del salón y pulsa Cerrar perímetro.');draw();return;}
      if(button.matches('[data-finish-outline]')){if(outline.length<3||ringArea(outline)<1) throw Error('Marca al menos tres vértices de un perímetro de más de 1 m².');remember();layout.perimeter=outline;outline=[];tool='';button.hidden=true;panels();draw();return;}
      if(button.matches('[data-circle],[data-rectangle]')){
        remember();const {width,length}=layout.dimensions;
        if(button.matches('[data-circle]')){const radius=Math.min(width,length)/2;layout.perimeter=Array.from({length:24},(_,i)=>({x:width/2+radius*Math.cos(i*Math.PI/12),y:length/2+radius*Math.sin(i*Math.PI/12)}));}
        else layout.perimeter=[{x:0,y:0},{x:width,y:0},{x:width,y:length},{x:0,y:length}];
        outline=[];tool='';root.querySelector('[data-finish-outline]').hidden=true;draw();return;
      }
      if(button.matches('[data-undo]')) {restore(history,future);return;}
      if(button.matches('[data-redo]')) {restore(future,history);return;}

      if(button.matches('[data-zoom-in],[data-zoom-out],[data-zoom-reset]')){
        if(button.matches('[data-zoom-reset]')){resetCamera();draw();}else zoomTo(zoom*(button.matches('[data-zoom-in]')?1.3:1/1.3));return;
      }
      if(button.dataset.type&&mode==='design'){
        if(Date.now()-dropAt<300) return;
        const bounds=viewport.getBoundingClientRect();
        insert(button.dataset.type,point({clientX:bounds.left+viewport.clientWidth/2,clientY:bounds.top+viewport.clientHeight/2}));return;
      }
      if(button.matches('[data-template]')){
        const template=field('room-template');
        if(!template||layout.items.length&&!await confirmAction('¿Reemplazar el mobiliario y las asignaciones de esta distribución?')) return;
        remember();layout.items=template==='blank'?[]:storyRoom(create,template==='imperial');
        layout.assignments=[];selected='';roomDialog.close();
      }
      if(button.matches('[data-delete-item]')&&selected&&await confirmAction('¿Quitar el elemento y sus asignaciones?')){
        remember();layout.items=layout.items.filter(item=>item.id!==selected);layout.assignments=layout.assignments.filter(row=>row.table!==selected);selected='';
      }
      if(button.matches('[data-calibrate-reference]')){roomDialog.close();await switchView('2d');tool='calibrate';calibration=[];flash('Toca los dos extremos de una distancia conocida en el plano.');return;}
      if(button.matches('[data-clear-image]')){remember();layout.reference='';layout.referenceBox=null;image();}
      if(button.matches('[data-assign-selected]')){
        const table=tables().find(item=>item.id===selected);
        const available=roster.filter(person=>picked.has(person.id)&&!layout.assignments.some(entry=>entry.guest===person.id));
        if(!table||!available.length) throw Error('Selecciona una mesa en el plano y marca a los comensales.');
        const occupied=new Set(layout.assignments.filter(row=>row.table===table.id).map(row=>row.seat));
        const free=Array.from({length:table.capacity},(_,index)=>index+1).filter(seat=>!occupied.has(seat));
        const assignments=[...layout.assignments,...available.map((person,index)=>({guest:person.id,table:table.id,seat:free[index]??null}))];
        if(tableSummary(table,assignments,guests).used>table.capacity) throw Error('La mesa no tiene capacidad suficiente.');
        layout.assignments=assignments;picked.clear();adding=false;
      }

      if(button.dataset.unassign) layout.assignments=layout.assignments.filter(row=>row.guest!==button.dataset.unassign);
      if(button.matches('[data-save]')){if(await savePlan()) flash('Plano guardado.');return;}
      if(button.matches('[data-picture]')){
        if(!await confirmAction('Se descargará el archivo plano-boda.png, con mobiliario y ocupación. ¿Continuar?',{title:'Exportar plano PNG',label:'Descargar PNG'})) return;
        const before=view,oldCamera=camera,oldZoom=zoom;view='count';activeExport=true;resetCamera();draw();
        try{download(canvas.toDataURL('image/png'),'plano-boda.png');}finally{view=before;camera=oldCamera;zoom=oldZoom;activeExport=false;draw();}
      }
      if(button.matches('[data-catering]')){
        const rows=tables().flatMap(table=>tableSummary(table,layout.assignments,guests).occupants.flatMap(({guest,seat})=>
          [{table:table.name,seat,name:guest.name,menu:guest.menu,allergies:guest.allergies}]));
        const columns=[['table','Mesa'],['seat','Asiento'],['name','Nombre'],['menu','Menú'],['allergies','Alergias']].map(([id,label])=>({id,label}));
        const url=URL.createObjectURL(new Blob([exportCsv(columns,rows)],{type:'text/csv;charset=utf-8'}));
        download(url,'catering-privado.csv');setTimeout(()=>URL.revokeObjectURL(url),1000);
      }
      panels();draw();
    }catch(error){flash(error.message);}
  });
  resetCamera();updateStatus();drawSelector();image();panels();
}
