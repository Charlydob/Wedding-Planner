import {roomTypes,normalizeAngle,toLocal,clamp,tableSummary,weddingRoster} from './room-data.js';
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
    selected='';root.querySelector('#room-name').value=layout.name;
    drawSelector();image();panels();
  }
  if(!root.isConnected) return;
  let selected='',drag=null,background=null;
  const defaults={table:[120,100],wall:[240,12],door:[74,14],chair:[35,35],dance:[180,145],stage:[190,80]};
  const options=(items,value,label)=>'<option value="">'+esc(label)+'</option>'+items.map(([id,name])=>
    '<option value="'+esc(id)+'"'+(id===value?' selected':'')+'>'+esc(name)+'</option>').join('');
  const create=(type,x=500,y=325)=>({id:crypto.randomUUID(),type,name:roomTypes[type]+' '+(layout.items.filter(item=>item.type===type).length+1),
    x,y,width:defaults[type][0],height:defaults[type][1],angle:0,...(type==='table'?{shape:'round',capacity:8}:{})});
  const tables=()=>layout.items.filter(item=>item.type==='table');
  const currentItem=()=>layout.items.find(item=>item.id===selected);
  root.innerHTML='<div class="panel"><div class="room-variants"></div><div class="toolbar"><label>Nombre de sala<input id="room-name" value="'+esc(layout.name)+'" '+(writable?'':'readonly')+'></label>'+
    '<div class="actions">'+(writable?'<button type="button" class="primary" data-save>Guardar plano</button>':'')+
    '<button type="button" data-picture>Exportar plano PNG</button><button type="button" data-catering>Exportar CSV para catering</button></div></div>'+
    (writable?'<div class="actions"><label>Plantilla<select id="room-template"><option value="">Selecciona</option><option value="banquet">Banquete redondo</option><option value="imperial">Mesas imperiales</option>'+
      '<option value="blank">Sala vacía</option></select></label><button type="button" data-template>Aplicar plantilla</button>'+
      '<label>Plano de referencia<input type="file" id="room-image" accept="image/png,image/jpeg,image/webp"></label><button type="button" data-clear-image>Quitar imagen</button></div>':'')+
    '<canvas width="1000" height="650" class="room-canvas" aria-label="Plano de distribución. Puedes seleccionar elementos en la lista." tabindex="0"></canvas>'+
    (writable?'<div class="actions">'+Object.entries(roomTypes).map(([type,label])=>'<button type="button" data-type="'+type+'">Añadir '+label.toLowerCase()+'</button>').join('')+'</div>':'')+
    '</div><div class="grid"><section class="card"><h2>Elementos</h2><div class="room-properties"></div></section>'+
    '<section class="card"><h2>Mesas y asignaciones</h2><div class="room-seats"></div></section></div>';
  const canvas=root.querySelector('canvas'),paint=canvas.getContext('2d');
  const place=root.querySelector('.room-properties'),seating=root.querySelector('.room-seats');
  function drawSelector(){
    root.querySelector('.room-variants').innerHTML='<label>Sala y distribución<select id="room-variant">'+options(collection.plans.map(p=>[p.id,p.room+' · '+p.name+(collection.activePlans.includes(p.id)?' · Activa':'')]),layoutId,'Selecciona')+'</select></label>'+
      (writable?'<div class="form-grid"><label>Sala<input id="variant-room" maxlength="100"></label><label>Nombre de distribución<input id="variant-name" maxlength="100"></label><div class="actions">'+
      '<button type="button" data-variant="create">Crear distribución</button><button type="button" data-variant="copy">Duplicar actual</button>'+
      (!collection.activePlans.includes(layoutId)?'<button type="button" data-variant="activate">Activar</button><button type="button" data-variant="delete">Eliminar distribución</button>':'')+'</div></div>':'');
  }
  function draw(){
    paint.fillStyle='#fcf8ef';paint.fillRect(0,0,1000,650);
    if(background?.complete&&background.naturalWidth) {
      const ratio=Math.min(1000/background.width,650/background.height);
      const width=background.width*ratio,height=background.height*ratio;
      paint.globalAlpha=.48;paint.drawImage(background,(1000-width)/2,(650-height)/2,width,height);paint.globalAlpha=1;
    }
    paint.strokeStyle='#e2d9cb';paint.lineWidth=1;
    paint.beginPath();
    for(let x=25;x<1000;x+=25){paint.moveTo(x,0);paint.lineTo(x,650);}
    for(let y=25;y<650;y+=25){paint.moveTo(0,y);paint.lineTo(1000,y);}
    paint.stroke();
    for(const item of layout.items){
      paint.save();paint.translate(item.x,item.y);paint.rotate(item.angle*Math.PI/180);
      paint.fillStyle={table:'#d1debe',wall:'#695651',door:'#cf9b7d',chair:'#d9b6a0',dance:'#ead9ab',stage:'#d4c5e5'}[item.type];
      paint.strokeStyle=item.id===selected?'#883d52':'#66544b';paint.lineWidth=item.id===selected?4:2;
      paint.beginPath();
      if(item.shape==='round') paint.ellipse(0,0,item.width/2,item.height/2,0,0,2*Math.PI);
      else paint.rect(-item.width/2,-item.height/2,item.width,item.height);
      paint.fill();paint.stroke();paint.restore();
      if(item.type==='wall') continue;
      const usage=item.type==='table'?tableSummary(item,layout.assignments,guests).used:0;
      paint.fillStyle='#342b28';paint.font='17px system-ui';paint.textAlign='center';
      paint.fillText(item.name+(item.type==='table'?' '+usage+'/'+item.capacity:''),item.x,item.y+5,Math.max(105,item.width));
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
    seating.innerHTML='<p>'+remaining.length+' invitados sin asignar</p>'+
      (writable?'<div class="form-grid"><label>Invitado<select id="seat-guest">'+options(remaining.map(g=>[g.id,g.name]),'','Selecciona')+'</select></label>'+
      '<label>Mesa<select id="seat-table">'+options(tables().map(g=>[g.id,g.name]),item?.type==='table'?item.id:'','Selecciona')+'</select></label>'+
      '<label>Asiento opcional<input type="number" id="seat-number" min="1"></label><button type="button" data-assign>Asignar</button></div>':'')+
      tables().map(table=>{
        const data=tableSummary(table,layout.assignments,guests);
        return '<details'+(selected===table.id?' open':'')+'><summary>'+esc(table.name)+' · '+data.used+'/'+table.capacity+(data.used>table.capacity?' · Sobreocupada':'')+'</summary>'+
          '<ul>'+data.occupants.map(row=>'<li>'+esc(row.guest.name)+(row.seat?' · asiento '+row.seat:'')+
          (writable?' <button type="button" data-unassign="'+esc(row.guest.id)+'">Quitar</button>':'')+'</li>').join('')+'</ul>'+
          '<p>Menús: '+(Object.entries(data.menus).map(([menu,count])=>esc(menu)+': '+count).join(' · ')||'Sin menús')+'</p>'+
          (data.allergies.length?'<p>Alergias: '+data.allergies.map(esc).join(' · ')+'</p>':'')+'</details>';
      }).join('');
  }
  const point=event=>{
    const bounds=canvas.getBoundingClientRect();
    return {x:(event.clientX-bounds.left)*1000/bounds.width,y:(event.clientY-bounds.top)*650/bounds.height};
  };
  canvas.addEventListener('pointerdown',event=>{
    const p=point(event);
    const item=[...layout.items].reverse().find(item=>{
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
  root.addEventListener('change',async event=>{
    const input=event.target;
    try{
      if(input.id==='room-variant'&&input.value&&input.value!==layoutId){
        if(!writable||confirm('Cambiar de distribución descarta las ediciones sin guardar. ¿Continuar?')) await selectLayout(input.value);
        else input.value=layoutId;
      }
      if(input.id==='room-item'){selected=input.value;panels();draw();}
      if(input.id==='room-name') layout.name=input.value;
      if(input.dataset.prop&&currentItem()){
        const key=input.dataset.prop;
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
      if(button.dataset.type){const item=create(button.dataset.type,450+layout.items.length%8*12,260+layout.items.length%8*12);layout.items.push(item);selected=item.id;}
      if(button.matches('[data-template]')){
        const template=field('room-template');
        if(!template||layout.items.length&&!confirm('La plantilla reemplaza elementos y asignaciones sin guardar. ¿Continuar?')) return;
        layout.items=template==='blank'?[]:[create('wall',500,55),create('door',500,590),create('dance',500,500),
          ...[[250,220],[500,220],[750,220],[250,395],[750,395]].map(([x,y])=>({...create('table',x,y),id:crypto.randomUUID(),shape:template==='imperial'?'rectangle':'round'}))];
        layout.items.filter(item=>item.type==='table').forEach((item,index)=>{item.name='Mesa '+(index+1);});
        layout.assignments=[];selected='';
      }
      if(button.matches('[data-delete-item]')&&selected&&confirm('¿Quitar el elemento y sus asignaciones?')){
        layout.items=layout.items.filter(item=>item.id!==selected);layout.assignments=layout.assignments.filter(row=>row.table!==selected);selected='';
      }
      if(button.matches('[data-clear-image]')){layout.reference='';image();}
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
