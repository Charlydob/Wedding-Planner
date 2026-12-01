export function dialogFrame(title,body,actions='',form=''){
  return '<header class="dialog-head"><h2 id="'+title.id+'">'+title.text+'</h2><button class="icon-control dialog-close" type="button" data-dialog-close aria-label="Cerrar">×</button></header>'+
    (form?'<form '+form+'>':'')+'<div class="dialog-body">'+body+'</div>'+
    (actions?'<footer class="dialog-actions"><p class="error" role="alert"></p><div class="actions">'+actions+'</div></footer>':'')+(form?'</form>':'');
}

export function presentDialog(dialog,title,body,actions,form){
  dialog.classList.add('paper-dialog');
  dialog.setAttribute('aria-labelledby',title.id);
  dialog.innerHTML=dialogFrame(title,body,actions,form);
  if(!dialog.open) dialog.showModal();
}


export function calendarControl(field,label){
  return '<span class="calendar-field">'+field+'<button type="button" class="icon-control calendar-toggle" aria-label="Abrir calendario de '+label+'" aria-expanded="false"><span aria-hidden="true">▦</span></button><span class="calendar-popover" hidden></span></span>';
}
const localMonth=new Intl.DateTimeFormat('es-ES',{month:'long',year:'numeric',timeZone:'UTC'});
const localDay=new Intl.DateTimeFormat('es-ES',{dateStyle:'full',timeZone:'UTC'});
function calendarPage(container,month){
  const year=month.getUTCFullYear(),index=month.getUTCMonth(),head=new Date(Date.UTC(year,index,1));
  const offset=(head.getUTCDay()+6)%7,total=new Date(Date.UTC(year,index+1,0)).getUTCDate();
  const field=container.querySelector('input'), selected=field.value;
  const panel=container.querySelector('.calendar-popover');
  panel.dataset.month=head.toISOString().slice(0,10);
  panel.innerHTML='<span class="calendar-title"><button type="button" class="icon-control" data-month-step="-1" aria-label="Mes anterior">‹</button><strong aria-live="polite">'+localMonth.format(head)+'</strong><button type="button" class="icon-control" data-month-step="1" aria-label="Mes siguiente">›</button></span>'+
    '<span class="calendar-grid">'+['Lu','Ma','Mi','Ju','Vi','Sá','Do'].map(day=>'<small aria-hidden="true">'+day+'</small>').join('')+'<span aria-hidden="true"></span>'.repeat(offset)+
    Array.from({length:total},(_,i)=>{
      const date=new Date(Date.UTC(year,index,i+1)),iso=date.toISOString().slice(0,10);
      const disabled=field.min&&field.min>iso||field.max&&field.max<iso;
      return '<button type="button" data-calendar-day="'+iso+'" aria-label="'+localDay.format(date)+'" aria-pressed="'+(iso===selected)+'"'+(disabled?' disabled':'')+'>'+(i+1)+'</button>';
    }).join('')+'</span>';
}

function closeCalendars(except){
  for(const panel of document.querySelectorAll('.calendar-popover:not([hidden])')) if(!except?.contains(panel)){
    panel.hidden=true;
    panel.previousElementSibling.setAttribute('aria-expanded','false');
  }
}

document.addEventListener('keydown',event=>{
  if(event.key!=='Escape') return;
  const field=event.target.closest('.calendar-field');
  if(!field||field.querySelector('.calendar-popover').hidden) return;
  event.preventDefault();
  closeCalendars();field.querySelector('.calendar-toggle').focus();
});
document.addEventListener('click',event=>{
  const field=event.target.closest('.calendar-field'),button=event.target.closest('button');
  closeCalendars(field);
  if(!field||!button) return;
  const panel=field.querySelector('.calendar-popover'),toggle=field.querySelector('.calendar-toggle'),input=field.querySelector('input');
  if(button===toggle){
    panel.hidden=!panel.hidden;toggle.setAttribute('aria-expanded',String(!panel.hidden));
    if(!panel.hidden){
      calendarPage(field,input.value?new Date(input.value+'T12:00:00Z'):new Date());
      (panel.querySelector('[aria-pressed=true]')??panel.querySelector('[data-calendar-day]:not(:disabled)'))?.focus();
    }
  }else if(button.dataset.monthStep){
    const date=new Date(panel.dataset.month+'T00:00:00Z');
    date.setUTCMonth(date.getUTCMonth()+Number(button.dataset.monthStep));calendarPage(field,date);
    field.querySelector('[data-month-step="'+button.dataset.monthStep+'"]').focus();
  }else if(button.dataset.calendarDay){
    input.value=button.dataset.calendarDay;input.dispatchEvent(new Event('change',{bubbles:true}));
    closeCalendars();toggle.focus();
  }
});

export function fileControl(attributes,label='Elegir archivo',className=''){
  return '<label class="file-control '+className+'"><input type="file" '+attributes+'><span class="file-button">'+label+'</span></label>';
}

document.addEventListener('change',event=>{
  const input=event.target;
  if(!input.matches('.file-control input[type=file]')||input.matches('[data-cover-upload],[data-person-photo]')) return;
  const label=input.parentElement.querySelector('.file-button');
  label.dataset.original??=label.textContent;
  label.textContent=input.files[0]?.name??label.dataset.original;
});

document.addEventListener('click',event=>{
  const close=event.target.closest('[data-dialog-close]');
  if(close) close.closest('dialog')?.close();
});

export async function compressedPhoto(file){
  if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)) throw Error('Elige una foto JPEG, PNG o WebP.');
  if(file.size>20*1024*1024) throw Error('Elige una foto de hasta 20 MB.');
  const image=await createImageBitmap(file).catch(()=>{throw Error('No se pudo abrir esta fotografía.');});
  try{
    const canvas=document.createElement('canvas');
    const scale=Math.min(1,1600/Math.max(image.width,image.height));
    canvas.width=Math.max(1,Math.round(image.width*scale));
    canvas.height=Math.max(1,Math.round(image.height*scale));
    const context=canvas.getContext('2d');
    context.drawImage(image,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.82));
    if(!blob||blob.size>2*1024*1024) throw Error('Esta foto sigue siendo demasiado grande. Prueba otra más pequeña.');
    return blob;
  }finally{image.close();}
}

export async function uploadPrivatePhoto(base,file){
  const photo=await compressedPhoto(file);
  const response=await fetch(base+'/private-media',{method:'POST',headers:{'Content-Type':photo.type},body:photo});
  const data=await response.json();
  if(!response.ok) throw Error(data.error);
  return data.id;
}

export function confirmAction(message,{title='Confirmar acción',label='Confirmar'}={}){
  const previous=document.activeElement, modal=document.createElement('dialog');
  document.body.append(modal);
  return new Promise(resolve=>{
    const body=document.createElement('p');body.textContent=message;
    const action=document.createElement('button');action.textContent=label;
    presentDialog(modal,{id:'confirm-action-title',text:title},body.outerHTML,'<button type="button" data-dialog-close autofocus>Cancelar</button><button type="button" class="primary" data-confirm>'+action.innerHTML+'</button>');
    modal.querySelector('[data-confirm]').onclick=()=>modal.close('accepted');
    modal.addEventListener('close',()=>{const accepted=modal.returnValue==='accepted';modal.remove();if(previous?.isConnected) previous.focus({preventScroll:true});resolve(accepted);},{once:true});
  });
}

let activeSelect;
function enhanceSelect(select){
  if(!select.parentElement||select.parentElement.matches('.select-ui')||select.multiple||select.size>1) return;
  const label=select.getAttribute('aria-label')??select.labels?.[0]?.firstChild?.textContent?.trim()??'Opción';
  const wrapper=document.createElement('span');wrapper.className='select-ui';
  select.before(wrapper);wrapper.append(select);
  select.tabIndex=-1;select.setAttribute('aria-hidden','true');
  const trigger=document.createElement('button');trigger.type='button';trigger.className='select-trigger';trigger.setAttribute('aria-expanded','false');
  const caption=document.createElement('span');trigger.append(caption);
  const popup=document.createElement('span');popup.className='select-popup';popup.hidden=true;
  const list=document.createElement('span');list.className='select-list';
  const filter=document.createElement('input');filter.type='search';filter.placeholder='Buscar…';filter.setAttribute('aria-label','Buscar opción');
  popup.append(filter,list);wrapper.append(trigger,popup);
  const sync=()=>{caption.textContent=select.selectedOptions[0]?.label??'Elegir';trigger.setAttribute('aria-label',label+' · '+caption.textContent);trigger.disabled=select.disabled;};
  function close(focus=false){
    popup.hidden=true;trigger.setAttribute('aria-expanded','false');
    if(activeSelect?.wrapper===wrapper) activeSelect=null;
    if(focus) trigger.focus({preventScroll:true});
  }
  function fill(){
    list.replaceChildren();
    const term=filter.value.trim().toLocaleLowerCase('es');
    for(const option of select.options){
      if(option.hidden||!option.label.toLocaleLowerCase('es').includes(term)) continue;
      const row=document.createElement('button');row.type='button';row.textContent=option.label;
      row.disabled=option.disabled||option.parentElement.disabled===true;
      row.setAttribute('aria-pressed',String(option.selected));
      row.onclick=()=>{
        select.selectedIndex=option.index;sync();close(true);
        select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}));
      };
      list.append(row);
    }
    if(!list.children.length) list.textContent='Sin resultados';
  }
  function open(){
    activeSelect?.close();activeSelect={wrapper,close};filter.value='';filter.hidden=select.options.length<9;
    fill();popup.hidden=false;trigger.setAttribute('aria-expanded','true');
    const scrollParent=wrapper.closest('.dialog-body');
    if(scrollParent&&popup.getBoundingClientRect().bottom>scrollParent.getBoundingClientRect().bottom) popup.scrollIntoView({block:'nearest'});
    (filter.hidden?(list.querySelector('[aria-pressed=true]:not(:disabled)')??list.querySelector('button:not(:disabled)')):filter)?.focus({preventScroll:true});
  }
  trigger.onclick=()=>popup.hidden?open():close(true);
  filter.addEventListener('input',fill);
  filter.addEventListener('change',event=>event.stopPropagation());
  select.addEventListener('change',sync);
  select.addEventListener('invalid',()=>trigger.focus());
  new MutationObserver(sync).observe(select,{subtree:true,childList:true,attributes:true,characterData:true});
  wrapper.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&!popup.hidden){event.preventDefault();event.stopPropagation();close(true);}
    if(event.key==='Tab'&&!popup.hidden){close();return;}
    if(!['ArrowUp','ArrowDown','Home','End'].includes(event.key)||filter===event.target&&['Home','End'].includes(event.key)) return;
    if(popup.hidden){event.preventDefault();open();return;}
    const rows=[...list.querySelectorAll('button:not(:disabled)')];if(!rows.length) return;
    event.preventDefault();
    const index=rows.indexOf(document.activeElement);
    rows[event.key==='Home'?0:event.key==='End'?rows.length-1:Math.max(0,Math.min(rows.length-1,index+(event.key==='ArrowDown'?1:-1)))].focus();
  });
  sync();
}
document.addEventListener('click',event=>{if(activeSelect&&!activeSelect.wrapper.contains(event.target)) activeSelect.close();});
new MutationObserver(records=>{
  for(const record of records) for(const node of record.addedNodes) if(node.nodeType===1){
    if(node.matches('select')) enhanceSelect(node);
    else for(const select of node.querySelectorAll('select')) enhanceSelect(select);
  }
}).observe(document.body,{childList:true,subtree:true});
for(const select of document.querySelectorAll('select')) enhanceSelect(select);
