import {confirmAction} from './interface.js';
import {guestColumns,guestTypes,fromCell,csvRows,cellText,exportCsv} from './guest-data.js';

export function guestGrid(ctx) {
  const {current,esc,api,base,flash,writable}=ctx;
  const columns=()=>guestColumns(current.guestColumns);
  const rows=current.records.filter(row=>row.kind==='guest').map(row=>({...row}));
  const chosen=new Set();
  const display=document.querySelector('#guest-sheet');
  const search=display.querySelector('[name=search]');
  const status=display.querySelector('[name=status]');
  const order=display.querySelector('[name=order]');
  const grid=display.querySelector('.guest-rows');
  const config=display.querySelector('.column-editor');
  let expanded=false;
  let busy=Promise.resolve();
  let failure=false;
  const visible=()=>columns().filter(col=>!col.hidden&&(expanded||['name','rsvp','group','contact','companions'].includes(col.id)));
  const normalize=raw=>String(raw??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
  function selection() {
    return rows.filter(row=>(!status.value||row.rsvp===status.value||!row.id)&&
      (!search.value||!row.id||columns().some(col=>normalize(cellText(row[col.id])).includes(normalize(search.value))))).
      sort((a,b)=>order.value==='name'?(a.name??'').localeCompare(b.name??'','es'):order.value==='rsvp'?(a.rsvp??'').localeCompare(b.rsvp??'','es'):0);
  }
  function field(col,value) {
    const options=col.options??[];
    const attr=' data-column="'+col.id+'" aria-label="'+esc(col.label)+'"';
    if(!writable) return '<span>'+esc(cellText(value))+'</span>';
    if(col.type==='choice'||col.type==='boolean'){
      const entries=col.type==='boolean'?['Sí','No']:options;
      const all=[...new Set([...entries,...(value!=null?[cellText(value)]:[])])];
      return '<select'+attr+'><option value=""></option>'+all.map(x=>'<option'+(x===cellText(value)?' selected':'')+'>'+esc(x)+'</option>').join('')+'</select>';
    }
    if(col.type==='multiple') {
      const all=[...new Set([...options,...(Array.isArray(value)?value:[])])];
      return '<select multiple size="2"'+attr+'>'+all.map(x=>'<option'+(value?.includes(x)?' selected':'')+'>'+esc(x)+'</option>').join('')+'</select>';
    }
    return '<input'+attr+' type="'+(col.type==='date'?'date':col.type==='number'?'number':'text')+'" '+(col.type==='number'?'min="0" step="any" ':'')+'value="'+esc(cellText(value))+'">';
  }
  function draw(){
    const shown=visible();
    const filtered=selection();
    grid.innerHTML='<table><thead><tr>'+(writable?'<th><input type="checkbox" data-select-all aria-label="Seleccionar filas visibles"></th>':'')+
      shown.map(col=>'<th>'+esc(col.label)+'</th>').join('')+(writable?'<th>Eliminar</th>':'')+'</tr></thead><tbody>'+
      filtered.map(row=>'<tr data-index="'+rows.indexOf(row)+'"'+(row.reviewPending?' class="needs-review"':'')+'>'+(writable?'<td><input type="checkbox" data-select aria-label="Seleccionar '+esc(row.name||'fila vacía')+'"'+(chosen.has(row)?' checked':'')+'></td>':'')+
        shown.map(col=>'<td data-label="'+esc(col.label)+'">'+field(col,row[col.id])+(col.id==='name'&&row.reviewPending?'<small>RSVP por revisar</small>':'')+
          (col.id==='table'&&row.seating?.length?'<ul>'+row.seating.map(seat=>'<li>'+esc((seat.person===row.id?'Principal':'Acompañante '+seat.person.split(':').at(-1))+' · '+seat.room+' · '+seat.table+(seat.seat?' · asiento '+seat.seat:''))+'</li>').join('')+'</ul>':'')+'</td>').join('')+(writable?'<td><button type="button" data-remove aria-label="Eliminar '+esc(row.name||'fila vacía')+'">×</button></td>':'')+'</tr>').join('')+
      '</tbody></table>'+(filtered.length?'':'<p class="empty">No hay filas para mostrar.</p>');
  }
  async function persist(batch,remove=[]){
    const result=await api(base+'/guest-batch','POST',{rows:batch,remove});
    current.records=current.records.filter(row=>!remove.includes(row.id)&&!result.some(next=>next.id===row.id));
    current.records.push(...result);
    return result;
  }
  function change(row,col,value){
    row[col.id]=value;
    row.pending={...row.pending,[col.id]:value};
    if(!row.name?.trim()) return;
    busy=busy.catch(()=>{}).then(async()=>{
      if(!row.pending||row.removed) return;
      const sent=row.pending;
      row.pending=null;
      try{
        const [saved]=await persist([{id:row.id,values:sent}]);
        row.id=saved.id;
        Object.assign(row,{...saved,...row.pending});
        flash('Fila guardada.');
      }catch(error){
        row.pending={...sent,...row.pending}; failure=true; flash(error.message);
      }
    });
  }
  function drawColumns(){
    config.innerHTML=columns().map((col,i)=>'<fieldset data-index="'+i+'"><legend>'+esc(col.label)+'</legend>'+
      (col.id.startsWith('custom-')?'<label>Nombre<input data-label value="'+esc(col.label)+'"></label><label>Tipo<select data-type>'+
      guestTypes.map(type=>'<option'+(type===col.type?' selected':'')+'>'+type+'</option>').join('')+'</select></label>':'')+
      '<label><input type="checkbox" data-hidden '+(col.hidden?'checked ':'')+(col.id==='name'?'disabled':'')+'> Ocultar</label>'+
      (['choice','multiple'].includes(col.type)&&col.id!=='rsvp'?'<label>Opciones separadas por |<input data-options value="'+esc((col.options??[]).join(' | '))+'"></label>':'')+
      '<button type="button" data-up>Mover arriba</button></fieldset>').join('');
  }
  const readColumns=()=>[...config.querySelectorAll('fieldset')].map((element,i)=>{
    const col=columns()[i];
    return {...col,label:element.querySelector('[data-label]')?.value??col.label,
      type:element.querySelector('[data-type]')?.value??col.type,hidden:element.querySelector('[data-hidden]').checked,
      options:element.querySelector('[data-options]')?.value.split('|').map(option=>option.trim()).filter(Boolean)??col.options};
  });
  async function remove(rowsToRemove){
    if(!rowsToRemove.length||!await confirmAction('¿Eliminar las filas seleccionadas?')) return;
    await busy;
    const ids=rowsToRemove.map(row=>row.id).filter(Boolean);
    if(ids.length) await persist([],ids);
    for(const row of rowsToRemove){row.removed=true;chosen.delete(row);rows.splice(rows.indexOf(row),1);}
    draw();
  }
  async function importText(text){
    const imported=csvRows(text);
    if(!imported.length) return;
    const header=imported[0].map(value=>columns().find(col=>normalize(col.label)===normalize(value)||col.id===value));
    const hasHeader=header.some(col=>col?.id==='name');
    const mapping=hasHeader?header:visible();
    const inputs=(hasHeader?imported.slice(1):imported).map(line=>({values:Object.fromEntries(line.flatMap((value,index)=>
      mapping[index]&&value.trim()?[[mapping[index].id,fromCell(value,mapping[index].type)]]:[]))}));
    if(inputs.length>500) throw new Error('Importa un máximo de 500 filas por operación.');
    await busy;
    rows.push(...await persist(inputs));
    draw();
    flash(inputs.length+' invitados importados.');
  }
  [search,status,order].forEach(el=>el.addEventListener(el===search?'input':'change',draw));
  display.addEventListener('change',event=>{
    const input=event.target;
    const row=rows[Number(input.closest('tr')?.dataset.index)];
    if(input.matches('[data-select-all]')){
      selection().forEach(entry=>input.checked?chosen.add(entry):chosen.delete(entry));draw();return;
    }
    if(input.matches('[data-select]')){input.checked?chosen.add(row):chosen.delete(row);return;}
    if(input.dataset.column&&row){
      const col=columns().find(column=>column.id===input.dataset.column);
      change(row,col,col.type==='multiple'?[...input.selectedOptions].map(o=>o.value):fromCell(input.value,col.type));
    }
    if(input.matches('[data-type]')){
      current.guestColumns=readColumns();
      drawColumns();
    }
    if(input.matches('[name=csv]')&&input.files[0]){
      input.files[0].text().then(importText).catch(e=>flash(e.message)).finally(()=>{ input.value=''; });
    }
  });
  display.addEventListener('paste',event=>{
    const text=event.clipboardData.getData('text/plain');
    if(writable && text.includes('\n') && text.includes('\t') && !event.target.closest('.column-editor')){
      event.preventDefault();importText(text).catch(e=>flash(e.message));
    }
  });
  display.addEventListener('keydown',event=>{
    if(event.key!=='Enter'||!event.target.matches('input[data-column]')) return;
    event.preventDefault();
    const controls=[...grid.querySelectorAll('[data-column]')];
    const next=controls[controls.indexOf(event.target)+1];
    if(next) next.focus();
    else{
      event.target.blur();
      rows.push({rsvp:'Pendiente'});
      draw();
      grid.querySelector('tbody tr:last-child [data-column]')?.focus();
    }
  });
  display.addEventListener('click',async event=>{
    const button=event.target.closest('button');
    if(!button) return;
    try {
      if(button.matches('[data-expand]')){
        expanded=!expanded;grid.classList.toggle('expanded',expanded);button.textContent=expanded?'Vista compacta':'Tabla ampliada';draw();
      }
      if(button.matches('[data-rows]')){
        const count=Number(display.querySelector('[name=rows]').value);
        if(!Number.isInteger(count)||count<1||count>500) throw new Error('Indica entre 1 y 500 filas.');
        rows.push(...Array.from({length:count},()=>({rsvp:'Pendiente'})));draw();
        [...grid.querySelectorAll('[data-column=name]')].find(input=>!input.value)?.focus();
      }
      if(button.matches('[data-remove]')) await remove([rows[Number(button.closest('tr').dataset.index)]]);
      if(button.matches('[data-remove-selected]')) await remove([...chosen]);
      if(button.matches('[data-clear-empty]')){
        for(let i=rows.length-1;i>=0;i--) if(!rows[i].id&&!rows[i].name?.trim()) chosen.delete(rows.splice(i,1)[0]);
        draw();
      }
      if(button.matches('[data-retry]')&&failure){
        failure=false;
        for(const row of rows) if(row.pending&&row.name?.trim()) change(row,columns()[0],row[columns()[0].id]);
      }
      if(button.matches('[data-export]')){
        const link=document.createElement('a');
        link.href=URL.createObjectURL(new Blob([exportCsv(columns(),rows.filter(row=>row.id))],{type:'text/csv;charset=utf-8'}));
        link.download='invitados.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
      }
      if(button.matches('[data-add-column]')){
        current.guestColumns=[...readColumns(),{id:'custom-'+crypto.randomUUID(),label:'Nueva columna',type:'text',hidden:false,options:[]}];
        drawColumns();
      }
      if(button.matches('[data-up]')){
        const index=Number(button.closest('fieldset').dataset.index);
        const next=readColumns();
        if(index>0) [next[index-1],next[index]]=[next[index],next[index-1]];
        current.guestColumns=next;drawColumns();
      }
      if(button.matches('[data-save-columns]')){
        current.guestColumns=await api(base+'/guest-columns','PUT',{columns:readColumns()});
        drawColumns();draw();flash('Columnas guardadas.');
      }
    }catch(error){flash(error.message);}
  });
  if(writable) drawColumns();
  draw();
}
