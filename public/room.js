import {roomTypes,roomObjects,normalizeAngle,toLocal,clamp,tableSummary,weddingRoster} from './room-data.js';
import {roomPainter,sceneOrder,storyRoom} from './room-art.js';
import {exportCsv} from './guest-data.js';
export {weddingAttendance} from './room-data.js';

export async function bindRoom({current,api,base,esc,flash,writable}) {
  const root=document.querySelector('#room-editor');
  const guests=current.records.filter(record=>record.kind==='guest');
  const roster=weddingRoster(guests);
  let collection=await api(base+'/rooms');
  let layoutId=collection.active;
  const getLayout=()=>api(base+'/room/'+layoutId);
  const layout=await getLayout();
  async function selectLayout(id){
    layoutId=id;
    Object.assign(layout,await getLayout());
    selected='';picked.clear();root.querySelector('#room-name').value=layout.name;
    root.querySelector('[data-room-caption]').textContent=layout.name;
    drawSelector();image();panels();
  }
  if(!root.isConnected) return;
  let selected='',drag=null,background=null,zoom=1,search='',panning=false;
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
    '<div class="room-workbench"><div class="room-main"><nav class="room-tabs" aria-label="Herramientas del salón"><button type="button" data-focus-plan>Plano del salón</button><button type="button" data-focus-assign>Mesas y comensales</button>'+
    '<button type="button" data-focus-menu>Menús</button><button type="button" data-focus-options>Opciones</button></nav>'+
    '<div class="room-stage" data-zoom="1"><div class="room-viewport">'+
    '<canvas width="1000" height="650" class="room-canvas" aria-label="Plano de distribución. Puedes seleccionar elementos en la lista." tabindex="0"></canvas></div>'+
    (writable?'<div class="room-tools"><button type="button" data-focus-library>Objetos del salón</button></div>':'')+
    '<div class="room-zoom"><button type="button" data-zoom-in aria-label="Ampliar plano">+</button><button type="button" data-zoom-out aria-label="Reducir plano">−</button><button type="button" data-zoom-reset aria-label="Restablecer escala">⌗</button><button type="button" data-pan aria-label="Desplazar vista" aria-pressed="false">✥</button></div></div>'+
    (writable?'<details class="room-library"><summary>Biblioteca de objetos</summary><div class="object-library">'+
      [['round-table','Mesa redonda'],['rect-table','Mesa rectangular'],['presidential','Mesa presidencial'],...Object.entries(roomTypes).filter(([type])=>type!=='table')].map(([type,label])=>'<button type="button" data-type="'+type+'"><span data-object="'+type+'" aria-hidden="true"></span>'+label+'</button>').join('')+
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
    selected=layout.items.find(item=>item.name==='Mesa 3').id;
    layout.assignments=roster.filter(person=>person.rsvp==='Confirmado').slice(0,4).map((person,index)=>({guest:person.id,table:selected,seat:index+1}));
  }
  function drawSelector(){
    root.querySelector('.room-variants').innerHTML='<label>Sala y distribución<select id="room-variant">'+options(collection.plans.map(p=>[p.id,p.room+' · '+p.name+(collection.activePlans.includes(p.id)?' · Activa':'')]),layoutId,'Selecciona')+'</select></label>'+
      (writable?'<div class="form-grid"><label>Sala<input id="variant-room" maxlength="100"></label><label>Nombre de distribución<input id="variant-name" maxlength="100"></label><div class="actions">'+
      '<button type="button" data-variant="create">Crear distribución</button><button type="button" data-variant="copy">Duplicar actual</button>'+
      (!collection.activePlans.includes(layoutId)?'<button type="button" data-variant="activate">Activar</button><button type="button" data-variant="delete">Eliminar distribución</button>':'')+'</div></div>':'');
  }
  function draw(){
    art.ground(background);
    for(const object of sceneOrder(layout)){
      if(background?.naturalWidth&&object.type==='floor'&&object.id!==selected) continue;
      const used=object.type==='table'?tableSummary(object,layout.assignments,guests).used:0;
      art.item(object,object.id===selected,used);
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
    place.innerHTML='<label>Elemento<select id="room-item">'+options(layout.items.map(x=>[x.id,x.name]),selected,'Selecciona un elemento')+'</select></label>'+
      (!item||!writable?'':'<div class="form-grid"><label>Nombre<input data-prop="name" value="'+esc(item.name)+'"></label>'+
      [['x','Posición X',0,1000],['y','Posición Y',0,650],['width','Ancho',6,1000],['height','Alto',6,650],['angle','Giro en grados',0,359],...(item.type==='table'?[['capacity','Capacidad',1,100]]:[])].map(([field,label,min,max])=>
        '<label>'+label+'<input type="number" data-prop="'+field+'" min="'+min+'" max="'+max+'" value="'+item[field]+'"></label>').join('')+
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
        (writable?' <button type="button" data-unassign="'+esc(row.guest.id)+'">Quitar</button>':'')+'</li>').join('')+'</ul>'+
        '<p>Menús: '+(Object.entries(data.menus).map(([menu,count])=>esc(menu)+': '+count).join(' · ')||'Sin menús')+'</p>'+
        (data.allergies.length?'<p>Alergias: '+data.allergies.map(esc).join(' · ')+'</p>':'')+'</details>';
    };
    seating.innerHTML='<div class="guest-queue">'+(visible.length?visible.map(person=>'<label><input type="checkbox" data-pick="'+esc(person.id)+'"'+(picked.has(person.id)?' checked':'')+(writable?'':' disabled')+'><span>'+esc(person.name)+'</span><small>'+esc(person.menu??'Sin menú')+'</small></label>').join(''):'<p class="sub">Sin comensales disponibles.</p>')+'</div>'+
      (writable?'<button type="button" class="primary room-add-guests" data-assign-selected>Añadir a '+esc(chosen?.name??'la mesa seleccionada')+'</button>':'')+
      '<p class="room-table-heading">'+esc(chosen?.name??'Mesas y asignaciones')+' <small>'+remaining.length+' sin asignar</small></p>'+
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
  canvas.addEventListener('pointerdown',event=>{
    if(panning) return;
    const p=point(event);
    const item=sceneOrder(layout).reverse().find(item=>{
      const local=toLocal(p,item);return Math.abs(local.x)<=item.width/2&&Math.abs(local.y)<=item.height/2;
    });
    selected=item?.id??'';panels();draw();
    if(writable&&item){drag={item,dx:item.x-p.x,dy:item.y-p.y};canvas.setPointerCapture(event.pointerId);}
  });
  canvas.addEventListener('pointermove',event=>{
    if(!drag) return;
    const p=point(event);
    drag.item.x=clamp(Math.round(p.x+drag.dx),0,1000);drag.item.y=clamp(Math.round(p.y+drag.dy),0,650);draw();
  });
  canvas.addEventListener('lostpointercapture',()=>{drag=null;panels();});
  canvas.addEventListener('keydown',event=>{
    const item=currentItem();
    const delta={ArrowLeft:[-5,0],ArrowRight:[5,0],ArrowUp:[0,-5],ArrowDown:[0,5]}[event.key];
    if(!writable||!item||!delta) return;
    event.preventDefault();
    item.x=clamp(item.x+delta[0],0,1000);item.y=clamp(item.y+delta[1],0,650);panels();draw();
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
      if(input.id==='room-item'){selected=input.value;panels();draw();}
      if(input.dataset.pick){if(input.checked)picked.add(input.dataset.pick);else picked.delete(input.dataset.pick);}
      if(input.id==='room-name') {layout.name=input.value;root.querySelector('[data-room-caption]').textContent=layout.name;}
      if(input.dataset.prop&&currentItem()){
        const key=input.dataset.prop;
        if(key==='shape'&&input.value==='round') delete currentItem().style;
        currentItem()[key]=input.type==='number'?(key==='angle'?normalizeAngle(Number(input.value)):clamp(Number(input.value),Number(input.min),Number(input.max))):input.value;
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
        collection=await api(base+'/rooms','POST',{action,id:layoutId,name:field('variant-name'),room:field('variant-room')});
        await selectLayout(collection.created??(action==='delete'?collection.active:layoutId));return;
      }
      const focus=selector=>{const target=root.querySelector(selector);target?.scrollIntoView({block:'nearest'});target?.focus({preventScroll:true});};
      if(button.matches('[data-focus-plan]')) {focus('canvas');return;}
      if(button.matches('[data-focus-assign]')) {focus('.assignment-panel');return;}
      if(button.matches('[data-focus-menu]')) {focus('.room-menu');return;}
      if(button.matches('[data-focus-library]')) {root.querySelector('.room-library').open=true;focus('.room-library summary');return;}
      if(button.matches('[data-focus-options]')) {root.querySelector('.room-options').open=true;focus('.room-options summary');return;}
      if(button.matches('[data-pan]')){
        panning=!panning;
        button.setAttribute('aria-pressed',String(panning));
        root.querySelector('.room-stage').dataset.pan=panning?'on':'off';
        return;
      }
      if(button.matches('[data-zoom-in],[data-zoom-out],[data-zoom-reset]')){
        zoom=button.matches('[data-zoom-reset]')?1:clamp(zoom+(button.matches('[data-zoom-in]')?1:-1),1,3);
        root.querySelector('.room-stage').dataset.zoom=zoom;return;
      }
      if(button.dataset.type){
        const preset=button.dataset.type;
        const isTable=['round-table','rect-table','presidential'].includes(preset);
        const item=create(isTable?'table':preset,450+layout.items.length%8*12,260+layout.items.length%8*12);
        if(preset==='rect-table') Object.assign(item,{shape:'rectangle',width:140,height:90});
        if(preset==='presidential') Object.assign(item,{shape:'rectangle',style:'presidential',width:220,height:65,name:'Mesa presidencial'});
        layout.items.push(item);selected=item.id;
      }
      if(button.matches('[data-template]')){
        const template=field('room-template');
        if(!template||layout.items.length&&!confirm('La plantilla reemplaza elementos y asignaciones sin guardar. ¿Continuar?')) return;
        layout.items=template==='blank'?[]:storyRoom(create,template==='imperial');
        layout.assignments=[];selected='';
      }
      if(button.matches('[data-delete-item]')&&selected&&confirm('¿Quitar el elemento y sus asignaciones?')){
        layout.items=layout.items.filter(item=>item.id!==selected);layout.assignments=layout.assignments.filter(row=>row.table!==selected);selected='';
      }
      if(button.matches('[data-clear-image]')){layout.reference='';image();}
      if(button.matches('[data-assign-selected]')){
        const table=tables().find(item=>item.id===selected);
        const available=roster.filter(person=>picked.has(person.id)&&!layout.assignments.some(entry=>entry.guest===person.id));
        if(!table||!available.length) throw Error('Selecciona una mesa en el plano y marca a los comensales.');
        const assignments=[...layout.assignments,...available.map(person=>({guest:person.id,table:table.id,seat:null}))];
        if(tableSummary(table,assignments,guests).used>table.capacity) throw Error('La mesa no tiene capacidad suficiente.');
        layout.assignments=assignments;picked.clear();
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
      if(button.matches('[data-picture]')) download(canvas.toDataURL('image/png'),'plano-boda.png');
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
