import {roomTypes,roomObjects,normalizeAngle,toLocal,clamp,tableSummary,weddingRoster} from './room-data.js';
import {roomPainter,sceneOrder,storyRoom} from './room-art.js';
import {fileControl,presentDialog,uploadPrivatePhoto} from './interface.js';
import {guestColumns,exportCsv} from './guest-data.js';
export {weddingAttendance} from './room-data.js';

export async function bindRoom({current,api,base,esc,flash,writable}) {
  const root=document.querySelector('#room-editor');
  const guests=current.records.filter(record=>record.kind==='guest');
  let roster=weddingRoster(guests);
  const portraits=new Map();
  const menus=guestColumns(current.guestColumns).find(col=>col.id==='menu')?.options??[];
  let collection=await api(base+'/rooms');
  let layoutId=collection.active;
  const getLayout=()=>api(base+'/room/'+layoutId);
  const layout=await getLayout();
  async function selectLayout(id){
    layoutId=id;
    Object.assign(layout,await getLayout());saved=saveMark();
    history.length=0;future.length=0;adding=false;selected='';picked.clear();inspector=true;
    root.querySelector('[data-room-caption]').textContent=layout.name;
    drawSelector();image();panels();
  }
  if(!root.isConnected) return;
  let seatEditor='',selected='',drag=null,background=null,zoom=1,search='',mode='organize',adding=false,view='photos',wallMode=false,inspector=true,rangeStart=null;
  const history=[], future=[];
  const snapshot=()=>JSON.stringify({items:layout.items,assignments:layout.assignments,dimensions:layout.dimensions});
  const saveMark=()=>JSON.stringify({state:snapshot(),name:layout.name,reference:layout.reference});
  let saved=saveMark();
  function remember(){history.push(snapshot());if(history.length>40) history.shift();future.length=0;}
  function restore(from,to){
    if(!from.length) return;
    to.push(snapshot());Object.assign(layout,JSON.parse(from.pop()));selected='';panels();draw();
  }
  const picked=new Set();
  const options=(items,value,label)=>'<option value="">'+esc(label)+'</option>'+items.map(([id,name])=>
    '<option value="'+esc(id)+'"'+(id===value?' selected':'')+'>'+esc(name)+'</option>').join('');
  const create=(type,x=500,y=325)=>({id:crypto.randomUUID(),type,name:roomTypes[type]+' '+(layout.items.filter(item=>item.type===type).length+1),
    x,y,width:roomObjects[type].size[0],height:roomObjects[type].size[1],angle:0,...(type==='table'?{shape:'round',capacity:8}:{})});
  const tables=()=>layout.items.filter(item=>item.type==='table');
  const currentItem=()=>layout.items.find(item=>item.id===selected);
  root.innerHTML='<div class="room-top"><div><h1>Planos y mesas</h1><p class="sub">'+esc(current.wedding.place||current.wedding.name)+' · <span data-room-caption>'+esc(layout.name)+'</span></p></div><div class="actions">'+
    '<button type="button" class="icon-control" data-picture aria-label="Exportar plano PNG" title="Exportar plano PNG">⇩</button>'+
    (writable?'<button type="button" class="primary" data-save>Guardar plano</button>':'')+'</div></div>'+
    '<nav class="room-tabs" aria-label="Herramientas del salón"><button type="button" data-mode="organize" aria-pressed="true">Organización</button>'+
    (writable?'<button type="button" data-mode="design" aria-pressed="false">Diseño</button>':'')+'<button type="button" data-focus-options>Salones</button></nav>'+
    '<div class="room-workbench"><div class="room-main"><div class="room-stage" data-zoom="1"><div class="room-viewport">'+
    '<canvas width="1000" height="650" class="room-canvas" aria-label="Plano de distribución. También puedes elegir elementos en la lista." tabindex="0"></canvas></div>'+
    '<div class="room-stage-tools"><button type="button" class="icon-control" data-zoom-in aria-label="Ampliar plano">+</button><button type="button" class="icon-control" data-zoom-out aria-label="Reducir plano">−</button><button type="button" class="icon-control" data-zoom-reset aria-label="Restablecer escala">⛶</button></div>'+
    '</div></div><aside class="room-rail"><section class="panel room-object-options"><div class="room-properties"></div>'+
    (writable?'<details class="room-library"><summary>Biblioteca de objetos</summary><div class="actions"><button type="button" data-wall aria-pressed="false">Dibujar pared</button><button type="button" data-undo>Deshacer</button><button type="button" data-redo>Rehacer</button></div><div class="object-library">'+
      [['round-table','Mesa redonda'],['rect-table','Mesa rectangular'],['presidential','Mesa presidencial'],...Object.entries(roomTypes).filter(([type])=>!['table','floor'].includes(type))].map(([type,label])=>'<button draggable="true" type="button" data-type="'+type+'"><span data-object="'+type+'" aria-hidden="true"></span>'+label+'</button>').join('')+
      '</div></details>':'')+'</section>'+
    '<section class="panel assignment-panel" tabindex="-1"><label class="room-search">Buscar invitado<input type="search" id="room-search" placeholder="Nombre o grupo"></label><div class="room-seats"></div></section>'+
    '</aside></div><details class="room-organize-extras"><summary>Mesas y resumen de menús</summary><div data-table-list></div><div data-menu-summary></div><label>Mostrar en el plano<select id="room-display"><option value="photos">Fotos y nombres</option><option value="names">Solo nombres</option><option value="count">Solo ocupación</option></select></label><button type="button" data-catering>Exportar lista para catering</button></details>'+
    '<dialog class="room-options"></dialog>';
  const roomDialog=root.querySelector('.room-options');
  const canvas=root.querySelector('canvas'),art=roomPainter(canvas,draw);
  const place=root.querySelector('.room-properties'),seating=root.querySelector('.room-seats');
  if(writable&&current.wedding.demo&&!layout.items.length&&!layout.rev) {
    layout.items=storyRoom(create);
    const exampleTable=layout.items.find(item=>item.name==='Mesa 3').id;
    if(matchMedia('(min-width:660px)').matches) selected=exampleTable;
    layout.assignments=roster.filter(person=>person.rsvp==='Confirmado').slice(0,4).map((person,index)=>({guest:person.id,table:exampleTable,seat:index+1}));
  }
  function drawSelector(){
    if(!roomDialog.open) return;
    const plan=collection.plans.find(item=>item.id===layoutId);
    const rooms=[...new Set(collection.plans.map(item=>item.room))];
    presentDialog(roomDialog,{id:'room-options-title',text:'Salones y distribuciones'},
      '<div class="compact-modal"><label>Salón<select id="room-hall">'+options(rooms.map(room=>[room,room]),plan.room,'Selecciona')+'</select></label>'+
      '<label>Distribución<select id="room-variant">'+options(collection.plans.filter(item=>item.room===plan.room).map(item=>[item.id,item.name+(collection.activePlans.includes(item.id)?' · Activa':'')]),layoutId,'Selecciona')+'</select></label>'+
      (writable?'<details><summary>Crear salón</summary><div class="compact-modal"><label>Nombre del salón<input id="variant-room" placeholder="Ej. Terraza" maxlength="100"></label><button type="button" data-variant="create">Crear salón</button></div></details>'+
      '<details><summary>Gestionar distribuciones</summary><div class="compact-modal"><label>Nombre de esta distribución<input id="room-name" value="'+esc(layout.name)+'"></label><label>Nombre de la alternativa<input id="variant-name" placeholder="Ej. Banquete" maxlength="100"></label><button type="button" data-variant="copy">Duplicar distribución</button>'+
      (!collection.activePlans.includes(layoutId)?'<div class="actions"><button type="button" data-variant="activate">Activar</button><button type="button" data-variant="delete">Eliminar distribución</button></div>':'')+'</div></details>'+
      (mode==='design'?'<details><summary>Plantilla e imagen de referencia</summary><div class="compact-modal"><label>Plantilla<select id="room-template"><option value="">Selecciona</option><option value="banquet">Banquete ilustrado</option><option value="imperial">Mesas imperiales</option><option value="blank">Sala vacía</option></select></label><button type="button" data-template>Aplicar plantilla</button>'+
      fileControl('id="room-image" accept="image/png,image/jpeg,image/webp"','Añadir plano de referencia')+(layout.reference?'<button type="button" data-clear-image>Quitar referencia</button>':'')+'</div></details>':''):'')+
      '</div>','<button type="button" data-dialog-close>Volver al plano</button>');
  }
  function handles(item){
    const w=item.width/2,h=item.height/2;
    return [{x:0,y:-h-34,kind:'rotate'},{x:w,y:h,kind:'scale'},
      ...(item.type!=='table'||item.shape==='rectangle'?[{x:-w,y:0,kind:'width'},{x:0,y:h,kind:'height'}]:[])];
  }
  const initials=name=>name.split(/\s+/).slice(0,2).map(part=>part[0]).join('');
  function draw(){
    const dims=layout.dimensions;
    if(dims){
      const height=clamp(Math.round(1000*dims.length/dims.width),220,1200);
      if(canvas.height!==height) canvas.height=height;
      canvas.style.aspectRatio=1000+' / '+height;
    }else{
      if(canvas.height!==650) canvas.height=650;
      canvas.style.aspectRatio='';
    }
    canvas.getContext('2d').setTransform(1,0,0,canvas.height/650,0,0);
    art.ground(background);
    if(layout.dimensions){
      const pen=canvas.getContext('2d');pen.font='16px system-ui';pen.textAlign='left';pen.fillStyle='#3e281d';
      pen.fillText(layout.dimensions.width+' × '+layout.dimensions.length+' m',48,642);
    }
    for(const object of sceneOrder(layout)){
      if(background?.naturalWidth&&object.type==='floor'&&object.id!==selected) continue;
      const used=object.type==='table'?tableSummary(object,layout.assignments,guests).used:0;
      art.item(object,object.id===selected,used);
    }
    const item=currentItem();
    if(!item) return;
    const ctx=canvas.getContext('2d');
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
        const x=clamp(item.x+Math.cos(a)*(item.width/2+38),54,946),y=clamp(item.y+Math.sin(a)*(item.height/2+31),15,635);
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
    if(library) library.hidden=!!item;
    const range=(key,label,min,max,value,unit='')=>'<label class="room-range"><span>'+label+'</span><input type="range" data-prop="'+key+'" min="'+min+'" max="'+max+'" value="'+value+'"><output>'+value+unit+'</output></label>';
    if(mode==='design'){
      place.innerHTML=item?(inspector&&writable?inspectorTitle(item.name,'data-close-inspector')+
        '<div class="inspector-fields"><label>Nombre<input data-prop="name" value="'+esc(item.name)+'"></label>'+
        (item.type==='table'?'<label>Capacidad<input type="number" data-prop="capacity" min="1" max="100" value="'+item.capacity+'"></label><label>Forma<select data-prop="shape">'+options([['round','Redonda'],['rectangle','Rectangular']],item.shape,'Elegir')+'</select></label>':'')+
        '</div>'+range('scale','Escala',6,Math.max(300,scaleOf(item)),scaleOf(item),' %')+
        (item.type!=='table'||item.shape==='rectangle'?range('width','Ancho',6,1000,item.width)+range('height','Largo',6,650,item.height):'')+
        range('angle','Giro',0,359,item.angle,'°')+
        '<div class="actions"><button type="button" data-select-room aria-label="Volver a herramientas del salón">Herramientas del salón</button><button type="button" class="icon-control danger-icon" data-delete-item aria-label="Eliminar elemento">⌫</button></div>':
        '<button type="button" data-open-inspector>Propiedades · '+esc(item.name)+'</button><button type="button" data-select-room>Herramientas del salón</button>'):
        '<div class="room-table-heading"><strong>Diseño del salón</strong></div><div class="inspector-fields">'+[['width','Ancho'],['length','Largo']].map(([key,label])=>'<label>'+label+' · '+roomSize[key]+' m<input data-dimension="'+key+'" type="range" min="3" max="60" value="'+roomSize[key]+'"></label>').join('')+
        '</div><label>Elegir elemento del plano<select id="room-item">'+options(layout.items.filter(x=>x.type!=='floor').map(x=>[x.id,x.name]),selected,'Selecciona')+'</select></label>';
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
    const factor=clamp(value,Math.max(6/start.width,6/start.height),Math.min(1000/start.width,650/start.height));
    item.width=Math.round(start.width*factor);item.height=Math.round(start.height*factor);
  }
  const point=event=>{
    const bounds=canvas.getBoundingClientRect();
    return {x:(event.clientX-bounds.left)*1000/bounds.width,y:(event.clientY-bounds.top)*650/bounds.height};
  };
  const viewport=root.querySelector('.room-viewport'),pointers=new Map();
  function zoomTo(value,x=viewport.clientWidth/2,y=viewport.clientHeight/2){
    const before=zoom;zoom=clamp(value,1,4);
    const left=viewport.scrollLeft+x,top=viewport.scrollTop+y;
    canvas.style.width=zoom*100+'%';
    viewport.scrollLeft=left*zoom/before-x;viewport.scrollTop=top*zoom/before-y;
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
    pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    canvas.setPointerCapture(event.pointerId);
    if(pointers.size>1){drag=null;return;}
    const p=point(event);
    if(mode==='design'&&writable&&wallMode){
      remember();const item=create('wall',p.x,p.y);item.width=6;layout.items.push(item);selected=item.id;
      drag={kind:'wall',item,start:p};draw();return;
    }
    const current=currentItem();
    if(mode==='design'&&writable&&current){
      const local=toLocal(p,current);
      const hit=handles(current).find(handle=>Math.hypot(local.x-handle.x,local.y-handle.y)<(event.pointerType==='touch'?34:18));
      if(hit){
        remember();drag={kind:hit.kind,item:current,width:current.width,height:current.height,distance:Math.hypot(local.x,local.y)};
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
    else if(!item) drag={kind:'pan',x:event.clientX,y:event.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};
  });
  canvas.addEventListener('pointermove',event=>{
    if(!pointers.has(event.pointerId)) return;
    const before=pair();pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    if(before?.distance>0){
      const after=pair(),bounds=viewport.getBoundingClientRect();
      zoomTo(zoom*after.distance/before.distance,before.x-bounds.left,before.y-bounds.top);
      viewport.scrollLeft-=after.x-before.x;viewport.scrollTop-=after.y-before.y;return;
    }
    if(!drag) return;
    if(drag.kind==='pan'){
      viewport.scrollLeft=drag.left+drag.x-event.clientX;viewport.scrollTop=drag.top+drag.y-event.clientY;return;
    }
    const p=point(event),item=drag.item;
    if(drag.kind==='move'){item.x=clamp(Math.round(p.x+drag.dx),0,1000);item.y=clamp(Math.round(p.y+drag.dy),0,650);}
    if(drag.kind==='wall'){
      item.x=(drag.start.x+p.x)/2;item.y=(drag.start.y+p.y)/2;
      item.width=clamp(Math.hypot(p.x-drag.start.x,p.y-drag.start.y),6,1000);
      item.angle=normalizeAngle(Math.atan2(p.y-drag.start.y,p.x-drag.start.x)*180/Math.PI);
    }
    if(drag.kind==='scale') setScale(item,drag,Math.hypot(p.x-item.x,p.y-item.y)/drag.distance);
    if(drag.kind==='rotate') item.angle=normalizeAngle(Math.atan2(p.y-item.y,p.x-item.x)*180/Math.PI+90);
    if(drag.kind==='width'||drag.kind==='height'){
      const local=toLocal(p,item),width=drag.kind==='width';
      item[drag.kind]=clamp(Math.round(Math.abs(width?local.x:local.y)*2),6,width?1000:650);
    }
    draw();
  });
  canvas.addEventListener('lostpointercapture',event=>{pointers.delete(event.pointerId);drag=null;panels();});
  canvas.addEventListener('keydown',event=>{
    const item=currentItem();
    const delta={ArrowLeft:[-5,0],ArrowRight:[5,0],ArrowUp:[0,-5],ArrowDown:[0,5]}[event.key];
    if(mode!=='design'||!writable||!item||!delta) return;
    event.preventDefault();remember();
    item.x=clamp(item.x+delta[0],0,1000);item.y=clamp(item.y+delta[1],0,650);panels();draw();
  });
  function insert(preset,p){
    const isTable=['round-table','rect-table','presidential'].includes(preset);
    if(!isTable&&!Object.hasOwn(roomObjects,preset)||preset==='floor') return;
    const item=create(isTable?'table':preset,clamp(p.x,0,1000),clamp(p.y,0,650));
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
  });
  function applyRange(input){
    const item=currentItem(), key=input.dataset.prop;
    if(rangeStart?.input!==input){remember();rangeStart={input,width:item.width,height:item.height,scale:scaleOf(item)};}
    if(key==='scale') setScale(item,rangeStart,Number(input.value)/rangeStart.scale);
    else item[key]=Number(input.value);
    input.parentElement.querySelector('output').textContent=key==='scale'?scaleOf(item)+' %':input.value+(key==='angle'?'°':'');
    for(const field of ['width','height','scale']) if(field!==key){
      const sibling=place.querySelector('[data-prop="'+field+'"]');
      if(sibling){sibling.value=field==='scale'?scaleOf(item):item[field];sibling.parentElement.querySelector('output').textContent=sibling.value+(field==='scale'?' %':'');}
    }
    draw();
  }
  root.addEventListener('change',async event=>{
    const input=event.target;
    try{
      if(['room-variant','room-hall'].includes(input.id)&&input.value){
        const next=input.id==='room-hall'?(collection.plans.find(plan=>plan.room===input.value&&collection.activePlans.includes(plan.id))??collection.plans.find(plan=>plan.room===input.value))?.id:input.value;
        if(!next||next===layoutId) return;
        if(!writable||saveMark()===saved||confirm('¿Cambiar de distribución y descartar los cambios sin guardar?')) await selectLayout(next);
        else drawSelector();
        return;
      }
      if(input.id==='room-display'){view=input.value;draw();return;}
      if(input.dataset.dimension){remember();layout.dimensions={width:20,length:13,...layout.dimensions,[input.dataset.dimension]:Number(input.value)};panels();draw();return;}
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
      if(input.id==='room-name') {layout.name=input.value;root.querySelector('[data-room-caption]').textContent=layout.name;}
      if(input.dataset.prop&&currentItem()){
        if(input.type==='range'){if(rangeStart?.input!==input) applyRange(input);rangeStart=null;return;}
        remember();
        const key=input.dataset.prop;
        if(key==='shape'&&input.value==='round') delete currentItem().style;
        currentItem()[key]=['number','range'].includes(input.type)?(key==='angle'?normalizeAngle(Number(input.value)):clamp(Number(input.value),Number(input.min),Number(input.max))):input.value;
        panels();draw();
      }
      if(input.id==='room-image'&&input.files[0]){
        const file=input.files[0];
        if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>1048576) throw Error('Selecciona PNG, JPEG o WebP de hasta 1 MB.');
        layout.reference=await new Promise((resolve,reject)=>{
          const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);
        });image();
      }
    }catch(error){flash(error.message);}
  });
  const download=(url,name)=>{const link=document.createElement('a');link.href=url;link.download=name;link.click();};
  root.addEventListener('click',async event=>{
    const button=event.target.closest('button');
    if(!button) return;
    try{
      const field=id=>root.querySelector('#'+id)?.value;
      if(button.dataset.variant){
        const action=button.dataset.variant;
        if(['create','copy','delete'].includes(action)&&saveMark()!==saved&&!confirm('¿Cambiar de distribución y descartar los cambios sin guardar?')) return;
        if(action==='delete'&&!confirm('¿Eliminar la distribución seleccionada?')) return;
        if(action==='activate'&&!confirm('¿Usar esta distribución guardada para las mesas de invitados?')) return;
        const activePlan=collection.plans.find(item=>item.id===layoutId);
        collection=await api(base+'/rooms','POST',{action,id:layoutId,name:action==='create'?'Distribución inicial':field('variant-name'),room:action==='copy'?activePlan.room:field('variant-room')});
        await selectLayout(collection.created??(action==='delete'?collection.active:layoutId));return;
      }
      const focus=selector=>{const target=root.querySelector(selector);target?.scrollIntoView({block:'nearest'});target?.focus({preventScroll:true});};
      if(button.matches('[data-focus-options]')){roomDialog.showModal();drawSelector();roomDialog.querySelector('#room-hall')?.focus();return;}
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
      if(button.matches('[data-wall]')){wallMode=!wallMode;button.setAttribute('aria-pressed',String(wallMode));return;}
      if(button.matches('[data-undo]')) {restore(history,future);return;}
      if(button.matches('[data-redo]')) {restore(future,history);return;}

      if(button.matches('[data-zoom-in],[data-zoom-out],[data-zoom-reset]')){
        zoomTo(button.matches('[data-zoom-reset]')?1:zoom*(button.matches('[data-zoom-in]')?1.3:1/1.3));return;
      }
      if(button.dataset.type&&mode==='design'){
        if(Date.now()-dropAt<300) return;
        const bounds=viewport.getBoundingClientRect();
        insert(button.dataset.type,point({clientX:bounds.left+viewport.clientWidth/2,clientY:bounds.top+viewport.clientHeight/2}));return;
      }
      if(button.matches('[data-template]')){
        const template=field('room-template');
        if(!template||layout.items.length&&!confirm('La plantilla reemplaza elementos y asignaciones sin guardar. ¿Continuar?')) return;
        remember();layout.items=template==='blank'?[]:storyRoom(create,template==='imperial');
        layout.assignments=[];selected='';roomDialog.close();
      }
      if(button.matches('[data-delete-item]')&&selected&&confirm('¿Quitar el elemento y sus asignaciones?')){
        remember();layout.items=layout.items.filter(item=>item.id!==selected);layout.assignments=layout.assignments.filter(row=>row.table!==selected);selected='';
      }
      if(button.matches('[data-clear-image]')){layout.reference='';image();}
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
      if(button.matches('[data-save]')){
        button.disabled=true;
        try{Object.assign(layout,await api(base+'/room/'+layoutId,'PUT',layout));saved=saveMark();flash('Plano guardado.');}finally{button.disabled=false;}
      }
      if(button.matches('[data-picture]')){
        const before=view;view='count';draw();
        try{download(canvas.toDataURL('image/png'),'plano-boda.png');}finally{view=before;draw();}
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
  drawSelector();image();panels();
}
