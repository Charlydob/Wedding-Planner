import {roomTypes,roomObjects,normalizeAngle,toLocal,clamp,tableSummary,weddingRoster} from './room-data.js';
import {roomPainter,sceneOrder,storyRoom} from './room-art.js';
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
    Object.assign(layout,await getLayout());
    history.length=0;future.length=0;adding=false;selected='';picked.clear();root.querySelector('#room-name').value=layout.name;
    root.querySelector('[data-room-caption]').textContent=layout.name;
    drawSelector();image();panels();
  }
  if(!root.isConnected) return;
  let selected='',drag=null,background=null,zoom=1,search='',mode='organize',adding=false,view='names',wallMode=false;
  const history=[], future=[];
  const snapshot=()=>JSON.stringify({items:layout.items,assignments:layout.assignments,dimensions:layout.dimensions});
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
  root.innerHTML='<div class="room-top"><div><h1>Distribución del salón</h1><p class="sub">'+esc(current.wedding.place||current.wedding.name)+' · <span data-room-caption>'+esc(layout.name)+'</span></p></div><div class="actions">'+
    '<button type="button" data-focus-plan>Vista previa</button><button type="button" data-picture>Exportar plano PNG</button>'+
    (writable?'<button type="button" class="primary" data-save>Guardar plano</button>':'')+'</div></div>'+
    '<div class="room-workbench"><div class="room-main"><nav class="room-tabs" aria-label="Herramientas del salón"><button type="button" data-mode="organize" aria-pressed="true">Organización</button>'+
    (writable?'<button type="button" data-mode="design" aria-pressed="false">Diseño</button>':'')+'<button type="button" data-focus-options>Salones</button></nav>'+
    '<div class="room-stage" data-zoom="1"><div class="room-viewport">'+
    '<canvas width="1000" height="650" class="room-canvas" aria-label="Plano de distribución. Puedes seleccionar elementos en la lista." tabindex="0"></canvas></div>'+
    (writable?'<div class="room-tools"><button type="button" data-mode="design">Diseñar mi propio salón</button></div>':'')+
    '</div><details class="room-access"><summary>Controles de vista</summary><div class="actions"><button type="button" data-zoom-in>Ampliar plano</button><button type="button" data-zoom-out>Reducir plano</button><button type="button" data-zoom-reset>Restablecer escala</button><label>Mostrar<select id="room-display"><option value="names">Nombres</option><option value="photos">Fotos o iniciales y nombres</option><option value="count">Solo ocupación</option></select></label></div></details>'+
    (writable?'<details class="room-library"><summary>Biblioteca de objetos</summary><div class="actions"><button type="button" data-wall aria-pressed="false">Dibujar pared</button><button type="button" data-undo>Deshacer</button><button type="button" data-redo>Rehacer</button></div><div class="object-library">'+
      [['round-table','Mesa redonda'],['rect-table','Mesa rectangular'],['presidential','Mesa presidencial'],...Object.entries(roomTypes).filter(([type])=>!['table','floor'].includes(type))].map(([type,label])=>'<button draggable="true" type="button" data-type="'+type+'"><span data-object="'+type+'" aria-hidden="true"></span>'+label+'</button>').join('')+
      '</div></details>':'')+
    '<details class="room-options"><summary>Opciones de sala</summary><div class="room-variants"></div>'+
    '<div class="toolbar"><label>Nombre de distribución<input id="room-name" value="'+esc(layout.name)+'" '+(writable?'':'readonly')+'></label><button type="button" data-catering>Exportar CSV para catering</button></div>'+
    (writable?'<div class="actions"><label>Plantilla<select id="room-template"><option value="">Selecciona</option><option value="banquet">Banquete ilustrado</option><option value="imperial">Mesas imperiales</option><option value="blank">Sala vacía</option></select></label><button type="button" data-template>Aplicar plantilla</button>'+
      '<label>Plano de referencia<input type="file" id="room-image" accept="image/png,image/jpeg,image/webp"></label><button type="button" data-clear-image>Quitar imagen</button></div>':'')+
    '</details><section class="panel room-object-options"><h2>Elemento seleccionado</h2><div class="room-properties"></div></section></div>'+
    '<aside class="room-rail"><section class="panel assignment-panel" tabindex="-1"><div class="rail-title"><h2>Asignar invitados</h2><button type="button" data-focus-menu>Menús</button></div>'+
    '<label class="room-search">Buscar invitado<input type="search" id="room-search" placeholder="Nombre"></label><div class="room-seats"></div></section>'+
    '<section class="panel room-menu" tabindex="-1"><h2>Resumen de menús</h2><div data-menu-summary></div></section></aside></div>';
  const canvas=root.querySelector('canvas'),art=roomPainter(canvas,draw);
  const place=root.querySelector('.room-properties'),seating=root.querySelector('.room-seats');
  if(writable&&current.wedding.demo&&!layout.items.length&&!layout.rev) {
    layout.items=storyRoom(create);
    const exampleTable=layout.items.find(item=>item.name==='Mesa 3').id;
    if(matchMedia('(min-width:660px)').matches) selected=exampleTable;
    layout.assignments=roster.filter(person=>person.rsvp==='Confirmado').slice(0,4).map((person,index)=>({guest:person.id,table:exampleTable,seat:index+1}));
  }
  function drawSelector(){
    root.querySelector('.room-variants').innerHTML='<label>Sala y distribución<select id="room-variant">'+options(collection.plans.map(p=>[p.id,p.room+' · '+p.name+(collection.activePlans.includes(p.id)?' · Activa':'')]),layoutId,'Selecciona')+'</select></label>'+
      (writable?'<div class="form-grid"><label>Nombre del nuevo salón<input id="variant-room" maxlength="100"></label><div class="actions">'+
      '<button type="button" data-variant="create">Crear salón</button><details><summary>Opciones avanzadas</summary><label>Nombre de la alternativa<input id="variant-name" maxlength="100"></label><button type="button" data-variant="copy">Duplicar distribución actual</button></details>'+
      (!collection.activePlans.includes(layoutId)?'<button type="button" data-variant="activate">Activar</button><button type="button" data-variant="delete">Eliminar distribución</button>':'')+'</div></div>':'');
  }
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
      const handles=[[0,-item.height/2-32],...(item.shape==='rectangle'?[[item.width/2,0],[-item.width/2,0],[0,item.height/2]]:[])];
      for(const [x,y] of handles){ctx.beginPath();ctx.arc(x,y,8,0,Math.PI*2);ctx.fill();ctx.stroke();}ctx.restore();
    }else if(item.type==='table'&&view!=='count'){
      const people=tableSummary(item,layout.assignments,guests).occupants;
      for(const [index,entry] of people.entries()){
        const a=index*2*Math.PI/people.length-Math.PI/2;
        const x=clamp(item.x+Math.cos(a)*(item.width/2+38),54,946),y=clamp(item.y+Math.sin(a)*(item.height/2+31),15,635);
        const name=(view==='photos'?entry.guest.name.split(/\s+/).slice(0,2).map(part=>part[0]).join('')+' · ':'')+entry.guest.name.split(' · ')[0];
        ctx.font='600 13px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
        const width=Math.min(114,ctx.measureText(name).width+12);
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
        ctx.fillStyle='#fffaf3';ctx.fillRect(x-width/2,y-9,width,18);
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
  function panels(){
    const item=currentItem();
    const roomSize=layout.dimensions??{width:20,length:13};
    const dimensionFields='<div class="form-grid">'+[['width','Ancho del salón'],['length','Largo del salón']].map(([key,label])=>'<label>'+label+' · '+roomSize[key]+' m<input data-dimension="'+key+'" type="range" min="3" max="60" value="'+roomSize[key]+'"></label>').join('')+'</div>';
    place.innerHTML=dimensionFields+'<label>Elemento<select id="room-item">'+options(layout.items.filter(x=>x.type!=='floor').map(x=>[x.id,x.name]),selected,'Selecciona un elemento')+'</select></label>'+
      (!item||!writable?'':'<div class="form-grid"><label>Nombre<input data-prop="name" value="'+esc(item.name)+'"></label>'+
      [['width','Ancho',6,1000],['height','Largo',6,650],['angle','Giro',0,359],...(item.type==='table'?[['capacity','Capacidad',1,100]]:[])].map(([field,label,min,max])=>
        '<label>'+label+'<input type="'+(field==='capacity'?'number':'range')+'" data-prop="'+field+'" min="'+min+'" max="'+max+'" value="'+item[field]+'"></label>').join('')+
      (item.type==='table'?'<label>Forma<select data-prop="shape">'+options([['round','Redonda'],['rectangle','Rectangular']],item.shape,'Elegir')+'</select></label>':'')+
      '</div><button type="button" data-delete-item>Eliminar elemento</button>');
    const assigned=new Set(layout.assignments.map(row=>row.guest));
    const remaining=roster.filter(guest=>!assigned.has(guest.id));
    const visible=remaining.filter(person=>person.name.toLocaleLowerCase('es').includes(search.toLocaleLowerCase('es')));
    const chosen=tables().find(table=>table.id===selected);
    const menuTotals=new Map();
    for(const table of tables()) for(const [menu,count] of Object.entries(tableSummary(table,layout.assignments,guests).menus))
      menuTotals.set(menu,(menuTotals.get(menu)??0)+count);
    const summary=root.querySelector('[data-menu-summary]');
    const total=[...menuTotals.values()].reduce((sum,count)=>sum+count,0);
    summary.innerHTML=total?'<p class="room-menu-count">'+total+' personas con menú asignado</p><ul class="room-menu-breakdown">'+
      [...menuTotals].map(([menu,count])=>'<li><span>'+esc(menu)+'</span><progress max="'+total+'" value="'+count+'" aria-label="'+esc(menu)+'"></progress><strong>'+count+'</strong></li>').join('')+'</ul>':'<p class="sub">Los menús aparecerán al asignar comensales.</p>';
    const tableCard=(table,expanded=false)=>{
      const data=tableSummary(table,layout.assignments,guests);
      return '<details'+(expanded?' open':'')+'><summary>'+esc(table.name)+' · '+data.used+'/'+table.capacity+(data.used>table.capacity?' · Sobreocupada':'')+'</summary>'+
        '<ul>'+data.occupants.map(row=>'<li>'+esc(row.guest.name)+(row.seat?' · asiento '+row.seat:'')+
        (writable?'<label class="seat-menu"><span class="sr-only">Menú de '+esc(row.guest.name)+'</span><select data-person-menu="'+esc(row.guest.id)+'">'+options([...new Set([...menus,...(row.guest.menu?[row.guest.menu]:[])])].map(menu=>[menu,menu]),row.guest.menu,'Sin menú')+'</select></label>':'')+
        (writable?' <button type="button" data-unassign="'+esc(row.guest.id)+'">Quitar</button>'+
          (current.role==='owner'?'<label class="seat-photo">Foto privada<input type="file" data-person-photo="'+esc(row.guest.id)+'" accept="image/jpeg,image/png,image/webp"></label>':''):'')+'</li>').join('')+'</ul>'+
        '<p>Menús: '+(Object.entries(data.menus).map(([menu,count])=>esc(menu)+': '+count).join(' · ')||'Sin menús')+'</p>'+
        (data.allergies.length?'<p>Alergias: '+data.allergies.map(esc).join(' · ')+'</p>':'')+'</details>';
    };
    root.dataset.roomMode=mode;
    const assignment=root.querySelector('.assignment-panel');
    assignment.classList.toggle('has-table',!!chosen);
    root.querySelector('.room-search').hidden=!adding;
    seating.innerHTML=(chosen?'<div class="room-table-heading">'+esc(chosen.name)+' · '+tableSummary(chosen,layout.assignments,guests).used+'/'+chosen.capacity+' <button type="button" data-close-table aria-label="Cerrar mesa">×</button></div>':'<p class="sub">Selecciona una mesa en el plano.</p>')+
      (chosen&&writable&&!adding?'<button type="button" data-add-people>Añadir invitados</button>':'')+
      (chosen&&adding?'<div class="guest-queue">'+(visible.length?visible.map(person=>'<label><input type="checkbox" data-pick="'+esc(person.id)+'"'+(picked.has(person.id)?' checked':'')+(writable?'':' disabled')+'><span>'+esc(person.name)+'</span><small>'+esc(person.menu??'Sin menú')+'</small></label>').join(''):'<p class="sub">Sin comensales disponibles.</p>')+'</div>'+
      (writable?'<button type="button" class="primary room-add-guests" data-assign-selected>Añadir a '+esc(chosen?.name??'la mesa seleccionada')+'</button>':''):'')+
      (writable?'<details class="seat-options"><summary>Asignación con asiento</summary><div class="form-grid"><label>Invitado<select id="seat-guest">'+options(remaining.map(g=>[g.id,g.name]),'','Selecciona')+'</select></label>'+
      '<label>Mesa<select id="seat-table">'+options(tables().map(g=>[g.id,g.name]),item?.type==='table'?item.id:'','Selecciona')+'</select></label>'+
      '<label>Asiento opcional<input type="number" id="seat-number" min="1"></label><button type="button" data-assign>Asignar</button></div></details>':'')+
      (chosen?tableCard(chosen,true):'')+
      (tables().length?'<details><summary>Todas las mesas</summary>'+tables().filter(table=>table!==chosen).map(table=>tableCard(table)).join('')+'</details>':'');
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
      const rotate=Math.hypot(local.x,local.y+current.height/2+32)<22;
      const side=current.shape==='rectangle'&&Math.abs(local.y)<24&&Math.abs(Math.abs(local.x)-current.width/2)<20;
      const contour=current.shape==='rectangle'&&Math.abs(local.x)<24&&Math.abs(Math.abs(local.y)-current.height/2)<20;
      if(rotate||side||contour){remember();drag={kind:rotate?'rotate':side?'width':'height',item:current};return;}
    }
    const item=sceneOrder(layout).reverse().find(item=>{
      if(item.type==='floor'||mode==='organize'&&item.type!=='table') return false;
      const local=toLocal(p,item);return Math.abs(local.x)<=item.width/2&&Math.abs(local.y)<=item.height/2;
    });
    if(item?.id!==selected){adding=false;picked.clear();}
    selected=item?.id??'';panels();draw();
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
  });
  root.addEventListener('change',async event=>{
    const input=event.target;
    try{
      if(input.id==='room-variant'&&input.value&&input.value!==layoutId){
        if(!writable||confirm('Cambiar de distribución descarta las ediciones sin guardar. ¿Continuar?')) await selectLayout(input.value);
        else input.value=layoutId;
      }
      if(input.id==='room-display'){view=input.value;draw();return;}
      if(input.dataset.dimension){remember();layout.dimensions={width:20,length:13,...layout.dimensions,[input.dataset.dimension]:Number(input.value)};panels();draw();return;}
      if(input.dataset.personPhoto&&input.files[0]){
        const file=input.files[0];
        if(file.size>2*1024*1024) throw Error('Elige una foto de hasta 2 MB.');
        const response=await fetch(base+'/private-media',{method:'POST',headers:{'Content-Type':file.type},body:file});
        const media=await response.json();
        if(!response.ok) throw Error(media.error);
        const data=await api(base+'/room-photo/'+input.dataset.personPhoto,'PUT',{photoId:media.id});
        Object.assign(guests.find(item=>item.id===data.id),data);roster=weddingRoster(guests);
        Object.assign(current.records.find(item=>item.id===data.id),data);
        panels();draw();return;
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
        if(action==='delete'&&!confirm('¿Eliminar la distribución seleccionada?')) return;
        if(action==='activate'&&!confirm('¿Usar esta distribución guardada para las mesas de invitados?')) return;
        const activePlan=collection.plans.find(item=>item.id===layoutId);
        collection=await api(base+'/rooms','POST',{action,id:layoutId,name:action==='create'?'Distribución inicial':field('variant-name'),room:action==='copy'?activePlan.room:field('variant-room')});
        await selectLayout(collection.created??(action==='delete'?collection.active:layoutId));return;
      }
      const focus=selector=>{const target=root.querySelector(selector);target?.scrollIntoView({block:'nearest'});target?.focus({preventScroll:true});};
      if(button.matches('[data-focus-plan]')) {focus('canvas');return;}
      if(button.matches('[data-focus-assign]')) {focus('.assignment-panel');return;}
      if(button.matches('[data-focus-menu]')) {focus('.room-menu');return;}
      if(button.matches('[data-focus-library]')) {root.querySelector('.room-library').open=true;focus('.room-library summary');return;}
      if(button.matches('[data-focus-options]')) {root.querySelector('.room-options').open=true;focus('.room-options summary');return;}
      if(button.dataset.mode){
        mode=button.dataset.mode;selected='';adding=false;wallMode=false;
        root.querySelectorAll('.room-tabs [data-mode]').forEach(item=>item.setAttribute('aria-pressed',String(item.dataset.mode===mode)));
        if(mode==='design') root.querySelector('.room-library').open=true;
        panels();draw();return;
      }
      if(button.matches('[data-close-table]')){selected='';adding=false;panels();draw();return;}
      if(button.matches('[data-add-people]')){adding=true;panels();root.querySelector('#room-search').focus();return;}
      if(button.matches('[data-wall]')){wallMode=!wallMode;button.setAttribute('aria-pressed',String(wallMode));return;}
      if(button.matches('[data-undo]')) {restore(history,future);return;}
      if(button.matches('[data-redo]')) {restore(future,history);return;}
      if(button.matches('[data-pan]')){
        panning=!panning;
        button.setAttribute('aria-pressed',String(panning));
        root.querySelector('.room-stage').dataset.pan=panning?'on':'off';
        return;
      }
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
        layout.assignments=[];selected='';
      }
      if(button.matches('[data-delete-item]')&&selected&&confirm('¿Quitar el elemento y sus asignaciones?')){
        remember();layout.items=layout.items.filter(item=>item.id!==selected);layout.assignments=layout.assignments.filter(row=>row.table!==selected);selected='';
      }
      if(button.matches('[data-clear-image]')){layout.reference='';image();}
      if(button.matches('[data-assign-selected]')){
        const table=tables().find(item=>item.id===selected);
        const available=roster.filter(person=>picked.has(person.id)&&!layout.assignments.some(entry=>entry.guest===person.id));
        if(!table||!available.length) throw Error('Selecciona una mesa en el plano y marca a los comensales.');
        const assignments=[...layout.assignments,...available.map(person=>({guest:person.id,table:table.id,seat:null}))];
        if(tableSummary(table,assignments,guests).used>table.capacity) throw Error('La mesa no tiene capacidad suficiente.');
        layout.assignments=assignments;picked.clear();adding=false;
      }
      if(button.matches('[data-assign]')){
        const guest=roster.find(g=>g.id===field('seat-guest'));
        const table=tables().find(t=>t.id===field('seat-table'));
        if(!guest||!table) throw Error('Selecciona invitado y mesa.');
        const seat=field('seat-number')?Number(field('seat-number')):null;
        if(seat!==null&&(!Number.isInteger(seat)||seat<1||seat>table.capacity||layout.assignments.some(r=>r.table===table.id&&r.seat===seat))) throw Error('Ese asiento no está disponible.');
        const candidate=[...layout.assignments,{guest:guest.id,table:table.id,seat}];
        if(tableSummary(table,candidate,guests).used>table.capacity) throw Error('No hay capacidad para esta persona y sus acompañantes.');
        layout.assignments=candidate;selected=table.id;
      }
      if(button.dataset.unassign) layout.assignments=layout.assignments.filter(row=>row.guest!==button.dataset.unassign);
      if(button.matches('[data-save]')){
        button.disabled=true;
        try{Object.assign(layout,await api(base+'/room/'+layoutId,'PUT',layout));flash('Plano guardado.');}finally{button.disabled=false;}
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
