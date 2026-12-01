export function optionPicker(key,label,value,allOptions,esc){
  const entries=[...(allOptions[key]??[])];
  if(key!=='phase') entries.sort((a,b)=>a.name.localeCompare(b.name,'es'));
  const selected=entries.find(entry=>entry.id===value)??entries[0];
  return '<div class="option-picker" data-picker="'+key+'" data-label="'+esc(label)+'">'+
    '<input type="hidden" name="'+key+'" value="'+esc(selected?.id)+'"><span class="field-legend">'+esc(label)+'</span>'+
    '<details><summary aria-label="'+esc(label)+'">'+esc(selected?.name??'Elegir')+'</summary><div class="picker-popover">'+
    (entries.length>8?'<input type="search" data-option-search aria-label="Buscar opción" placeholder="Buscar…">':'')+
    '<ul class="picker-list">'+entries.map(entry=>'<li><button type="button" data-option-value="'+esc(entry.id)+'" aria-pressed="'+(entry.id===selected?.id)+'">'+esc(entry.name)+'</button></li>').join('')+'</ul>'+
    '<div class="picker-actions"><button data-option-action="add" type="button">＋ Añadir nueva</button>'+
    (selected?'<button type="button" class="icon-control" data-option-action="manage" aria-label="Gestionar '+esc(selected.name)+'">⋯</button>':'')+'</div>'+
    '<div class="picker-edit" hidden></div></div></details></div>';
}

export function bindOptionPickers(dialog,{getOptions,save,esc}){
  const labelFor=picker=>picker.dataset.label;
  const rebuild=(picker,value,open=false)=>{
    picker.outerHTML=optionPicker(picker.dataset.picker,labelFor(picker),value,getOptions(),esc);
    const next=dialog.querySelector('[data-picker="'+picker.dataset.picker+'"]');
    next.querySelector('details').open=open;
    next.querySelector('summary').focus();
  };
  dialog.addEventListener('input',event=>{
    if(!event.target.matches('[data-option-search]')) return;
    const term=event.target.value.trim().toLocaleLowerCase('es');
    for(const item of event.target.closest('.picker-popover').querySelectorAll('li'))
      item.hidden=!item.textContent.toLocaleLowerCase('es').includes(term);
  });
  dialog.addEventListener('keydown',event=>{
    const picker=event.target.closest('.option-picker');
    if(!picker||!picker.querySelector('details').open) return;
    if(event.key==='Escape'){
      event.preventDefault();picker.querySelector('details').open=false;picker.querySelector('summary').focus();
    }
    if(event.key==='Enter'&&event.target.matches('[data-option-name]')){
      event.preventDefault();picker.querySelector('[data-option-save]')?.click();
    }
  });
  dialog.addEventListener('toggle',event=>{
    if(!event.target.open||!event.target.closest('.option-picker')) return;
    for(const other of dialog.querySelectorAll('.option-picker details[open]')) if(other!==event.target) other.open=false;
  },true);
  dialog.addEventListener('click',async event=>{
    const button=event.target.closest('button'),picker=button?.closest('.option-picker');
    if(!picker) {
      for(const other of dialog.querySelectorAll('.option-picker details[open]')) if(!other.contains(event.target)) other.open=false;
      return;
    }
    const {picker:key}=picker.dataset,value=picker.querySelector('input[type=hidden]').value;
    if(button.dataset.optionValue){rebuild(picker,button.dataset.optionValue);return;}
    const entries=getOptions()[key], selected=entries.find(entry=>entry.id===value);
    const editor=picker.querySelector('.picker-edit');
    const action=button.dataset.optionAction;
    if(action){
      editor.hidden=false;editor.dataset.mode=action;
      if(action==='manage') editor.innerHTML='<button type="button" data-option-action="rename">Editar nombre</button><button type="button" data-option-action="delete">Eliminar opción</button>';
      else if(action==='delete') editor.innerHTML='<label>Reasignar a<select data-option-replacement><option value="">Sin reasignar</option>'+
        entries.filter(entry=>entry.id!==value).map(entry=>'<option value="'+esc(entry.id)+'">'+esc(entry.name)+'</option>').join('')+
        '</select></label><button type="button" data-option-save>Eliminar opción</button><p role="alert"></p>';
      else {
        editor.innerHTML='<div class="option-name-row"><input data-option-name aria-label="Nombre de la opción" placeholder="Nombre de la opción" maxlength="80" value="'+esc(action==='rename'?selected?.name:'')+'"><button type="button" class="icon-control" data-option-save aria-label="Confirmar nombre">✓</button></div><p role="alert"></p>';
        editor.querySelector('input').focus();
      }
      return;
    }
    if(!button.matches('[data-option-save]')) return;
    button.disabled=true;
    try{
      const result=await save({key,action:editor.dataset.mode,id:value,name:editor.querySelector('[data-option-name]')?.value,replacement:editor.querySelector('[data-option-replacement]')?.value});
      rebuild(picker,result.id);
    }catch(error){editor.querySelector('[role=alert]').textContent=error.message;}
    finally{button.disabled=false;}
  });
}
