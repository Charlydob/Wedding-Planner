import {guestColumns,fromCell} from './guest-data.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const options=(values,current,prompt='Selecciona')=>'<option value="">'+esc(prompt)+'</option>'+
  [...new Set([...values,...(current?[current]:[])])].map(value=>'<option'+(current===value?' selected':'')+'>'+esc(value)+'</option>').join('');
function card(settings,wedding){
  return '<article class="hero cover-copy invitation-card" data-template="'+esc(settings.template)+'"><p class="kicker">'+esc(wedding.date??'')+'</p>'+
    '<h1>'+esc(settings.title||wedding.name)+'</h1><p>'+esc(wedding.place??'')+'</p><p class="preserve-lines">'+esc(settings.message)+'</p>'+
    (settings.photo?'<div class="invitation-media"><button type="button" data-invite-media="photo" data-url="'+esc(settings.photo)+'">Cargar foto externa</button></div>':'')+
    (settings.schedule?'<h2>Horarios</h2><p class="preserve-lines">'+esc(settings.schedule)+'</p>':'')+
    (settings.video?'<div class="invitation-media"><button type="button" data-invite-media="video" data-url="'+esc(settings.video)+'">Cargar vídeo externo</button></div>':'')+
    (settings.music?'<div class="invitation-media"><button type="button" data-invite-media="audio" data-url="'+esc(settings.music)+'">Cargar música externa</button></div>':'')+'</article>';
}
function input(col,value,required){
  const attr=' name="value:'+col.id+'"'+(required?' data-required':'');
  if(col.type==='choice'||col.type==='boolean') {
    return '<select'+attr+'>'+options(col.type==='boolean'?['Sí','No']:col.options??[],col.type==='boolean'&&value!=null?(value?'Sí':'No'):value)+'</select>';
  }
  if(col.type==='multiple'){
    const values=Array.isArray(value)?value:[];
    return '<select multiple'+attr+'>'+[...new Set([...(col.options??[]),...values])].map(option=>'<option'+(values.includes(option)?' selected':'')+'>'+esc(option)+'</option>').join('')+'</select>';
  }
  return '<input'+attr+' type="'+({date:'date',number:'number'}[col.type]??'text')+'" value="'+esc(value)+'">';
}

export function bindInvitations({current,base,api,flash,writable,canPublish,pro,load}){
  const root=document.querySelector('#invitation-editor');
  if(!root) return;
  let published=[];
  let selection='';
  const people=current.records.filter(row=>row.kind==='guest');
  const columns=guestColumns(current.guestColumns).filter(col=>
    ['surname','contact','menu','allergies','transport','accommodation'].includes(col.id)||col.id.startsWith('custom-'));
  const read=form=>{
    const data=new FormData(form);
    return {...Object.fromEntries(data),fields:data.getAll('fields'),required:data.getAll('required'),
      max:Number(data.get('max')),editable:data.has('editable'),requireNames:data.has('requireNames'),envelope:data.has('envelope')};
  };
  function draw(){
    const existing=published.find(item=>item.guest===selection);
    const settings=existing?.data??{};
    const pending=people.filter(person=>person.reviewPending);
    const menuTotals=new Map();
    for(const person of people.filter(person=>person.rsvp==='Confirmado')){
      for(const menu of [person.menu,...(person.party??[]).map(guest=>guest.menu)].filter(Boolean)){
        menuTotals.set(menu,(menuTotals.get(menu)??0)+1);
      }
    }
    root.innerHTML='<section class="panel"><h2>Respuestas y menús</h2>'+
      (pending.length?'<ul>'+pending.map(person=>'<li>'+esc(person.name)+' · '+esc(person.rsvp)+(writable?' <button type="button" data-reviewed="'+person.id+'">Marcar revisada</button>':'')+'</li>').join('')+'</ul>':'<p>Sin cambios pendientes de revisión.</p>')+
      '<p>'+([...menuTotals].map(([menu,count])=>esc(menu)+': '+count).join(' · ')||'Sin menús confirmados.')+'</p>'+
      '<p class="sub">Configura las opciones de catering en la columna Menú de la tabla de invitados.</p></section>'+
      '<label>Invitado<select id="invitation-guest">'+options(people.map(person=>person.id),selection,'Elige un invitado').replace(/<option( selected)?>([a-f0-9-]+)<\/option>/g,(_,selected,id)=>'<option value="'+id+'"'+(selected??'')+'>'+esc(people.find(person=>person.id===id)?.name)+'</option>')+'</select></label>'+
      (!selection?'':!canPublish?'<p>'+(existing?'Invitación publicada.':'Sin invitación publicada.')+' Solo el propietario puede publicar o revocar enlaces.</p>':
      '<form class="panel" id="invitation-form"><h2>'+ (existing?'Editar invitación':'Crear invitación')+'</h2><div class="form-grid">'+
      [['title','Título','text'],['message','Texto','textarea'],['schedule','Horarios','textarea'],['photo','Foto HTTPS','url'],['music','Música HTTPS','url'],...(pro?[['video','Vídeo HTTPS','url']]:[])].map(([key,label,type])=>'<label>'+label+
        (type==='textarea'?'<textarea name="'+key+'">'+esc(settings[key])+'</textarea>':'<input name="'+key+'" type="'+type+'" value="'+esc(settings[key])+'">')+'</label>').join('')+
      '<label>Plantilla<select name="template">'+options(pro?['classic','garden','editorial']:['classic'],settings.template??'classic')+'</select></label>'+
      '<label>Límite de acompañantes<input name="max" type="number" min="0" max="30" value="'+(settings.max??0)+'"></label>'+
      [['editable','Permitir cambiar la respuesta'],['requireNames','Exigir nombres de acompañantes'],...(pro?[['envelope','Animar apertura del sobre']]:[])].map(([key,label])=>'<label><input name="'+key+'" type="checkbox"'+(settings[key]?' checked':'')+'> '+label+'</label>').join('')+
      '</div><p class="sub">La fecha y el lugar proceden de los datos de la boda. Los medios enlazados se cargan desde sus sitios de origen.</p>'+
      '<div class="table"><table><thead><tr><th>Campo</th><th>Solicitar</th><th>Obligatorio</th></tr></thead><tbody>'+columns.map(col=>'<tr><td>'+esc(col.label)+'</td>'+
      ['fields','required'].map(key=>'<td><input type="checkbox" name="'+key+'" value="'+col.id+'" aria-label="'+(key==='fields'?'Solicitar ':'Obligatorio ')+esc(col.label)+'"'+(settings[key]?.includes(col.id)?' checked':'')+'></td>').join('')+'</tr>').join('')+
      '</tbody></table></div><div class="actions"><button type="submit" class="primary">Publicar y generar enlace</button><button type="button" data-preview>Vista previa</button>'+
      (existing?'<button type="button" data-revoke>Revocar enlace</button>':'')+'</div><div class="invitation-result"></div></form>');
  }
  root.addEventListener('change',event=>{
    if(event.target.id==='invitation-guest'){selection=event.target.value;draw();}
  });
  root.addEventListener('submit',async event=>{
    event.preventDefault();
    const button=event.submitter;
    button.disabled=true;
    try{
      const input=read(event.target);
      if(!input.template) input.template='classic';
      const {link}=await api(base+'/guest-invitations/'+selection,'POST',input);
      published=await api(base+'/guest-invitations');
      draw();
      root.querySelector('.invitation-result').innerHTML='<label>Enlace privado<input readonly value="'+esc(link)+'"></label>'+
        '<div class="actions"><button type="button" data-copy-link>Copiar enlace</button><a class="button" href="https://wa.me/?text='+encodeURIComponent(link)+'" target="_blank" rel="noopener">WhatsApp</a>'+
        '<a class="button" href="mailto:?subject=Invitación%20de%20boda&amp;body='+encodeURIComponent(link)+'">Correo</a></div>';
    }catch(error){flash(error.message);}
    finally{button.disabled=false;}
  });
  root.addEventListener('click',async event=>{
    const button=event.target.closest('button');
    if(!button) return;
    try{
      if(button.matches('[data-preview]')) {
        const data=read(button.form);
        const preview={...data,photo:'',video:'',music:''};
        root.querySelector('.invitation-result').innerHTML=card(preview,current.wedding)+
          '<p class="sub">El enlace publicado muestra los medios externos autorizados.</p>';
      }
      if(button.matches('[data-copy-link]')){
        const link=root.querySelector('.invitation-result input');link.select();
        if(navigator.clipboard) await navigator.clipboard.writeText(link.value);
      }
      if(button.matches('[data-revoke]')&&confirm('¿Invalidar el enlace de este invitado?')){
        await api(base+'/guest-invitations/'+selection,'DELETE');
        published=published.filter(item=>item.guest!==selection);draw();
      }
      if(button.dataset.reviewed){await api(base+'/guest-review/'+button.dataset.reviewed,'PUT',{});await load();}
    }catch(error){flash(error.message);}
  });
  api(base+'/guest-invitations').then(items=>{published=items;draw();}).catch(error=>flash(error.message));
}

export async function publicRsvp(root,api){
  let token=location.hash.slice(1);
  if(token) history.replaceState(null,'','/rsvp');
  const open=async()=>{
    const model=await api('/api/rsvp/view','POST',{token});
    const {settings,wedding,values,columns,companions,state,locked}=model;
    const menu=columns.find(col=>col.id==='menu');
    const allergies=columns.some(col=>col.id==='allergies');
    root.innerHTML='<main class="rsvp-page" id="main">'+(settings.envelope?
      '<details class="invitation-envelope"><summary>Abrir sobre</summary>'+card(settings,wedding)+'</details>':card(settings,wedding))+
      (locked?'<p class="panel">Tu respuesta está registrada.</p>':
      '<form class="panel" id="public-rsvp"><h2>Confirma tu asistencia</h2><label>Tu respuesta<select name="state" required>'+
        options(['Confirmado','No asiste'],state==='Pendiente'?'':state)+'</select></label><div class="rsvp-fields">'+
        columns.map(col=>'<label>'+esc(col.label)+(settings.required.includes(col.id)?' (obligatorio)':'')+input(col,values[col.id],settings.required.includes(col.id))+'</label>').join('')+
        (settings.max?'<label>Acompañantes<input type="number" min="0" max="'+settings.max+'" name="count" value="'+companions.length+'"></label><div class="companion-forms"></div>':'')+
        '</div><p class="error" role="alert"></p><button class="primary">Enviar respuesta</button></form>')+'</main>';
    root.querySelectorAll('[data-invite-media]').forEach(button=>button.addEventListener('click',()=>{
      const type=button.dataset.inviteMedia;
      const media=document.createElement(type==='photo'?'img':type);
      if(type==='photo'){media.alt='';media.referrerPolicy='no-referrer';}else media.controls=true;
      media.src=button.dataset.url;
      button.replaceWith(media);
    }));
    const form=root.querySelector('form');
    if(!form) return;
    const group=form.querySelector('.companion-forms');
    let visibleCount=-1;
    function party(){
      if(!group) return;
      const drafts=[...group.querySelectorAll('fieldset')].map(field=>Object.fromEntries([...field.querySelectorAll('[name]')].map(x=>[x.name,x.value])));
      const count=Math.max(0,Math.min(settings.max,Math.trunc(Number(form.elements.count.value)||0)));
      if(count===visibleCount) return;
      visibleCount=count;
      group.innerHTML=Array.from({length:count},(_,i)=>{
        const item=drafts[i]??companions[i]??{};
        return '<fieldset><legend>Acompañante '+(i+1)+'</legend><label>Nombre<input name="name" value="'+esc(item.name)+'"></label>'+
          (menu?'<label>Menú<select name="menu">'+options(menu.options??[],item.menu)+'</select></label>':'')+
          (allergies?'<label>Alergias<input name="allergies" value="'+esc(item.allergies)+'"></label>':'')+'</fieldset>';
      }).join('');
    }
    const stateControl=form.elements.state;
    const toggle=()=>{form.querySelector('.rsvp-fields').hidden=stateControl.value==='No asiste';};
    stateControl.addEventListener('change',toggle);
    form.elements.count?.addEventListener('input',party);
    party();toggle();
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      const data=Object.fromEntries(columns.map(col=>{
        const field=form.elements.namedItem('value:'+col.id);
        return [col.id,col.type==='multiple'?[...field.selectedOptions].map(x=>x.value):fromCell(field.value,col.type)];
      }));
      const partyData=[...form.querySelectorAll('.companion-forms fieldset')].map(field=>Object.fromEntries([...field.querySelectorAll('[name]')].map(x=>[x.name,x.value])));
      const button=event.submitter;
      button.disabled=true;
      try{
        await api('/api/rsvp/respond','POST',{token,state:stateControl.value,
          values:stateControl.value==='Confirmado'?data:{},companions:stateControl.value==='Confirmado'?partyData:[]});
        root.innerHTML='<main id="main" class="auth panel"><h1>Respuesta guardada</h1><p>Gracias por responder a la invitación.</p>'+(settings.editable?'<button type="button">Modificar respuesta</button>':'')+'</main>';
        root.querySelector('button')?.addEventListener('click',()=>open().catch(showError));
      }catch(error){form.querySelector('.error').textContent=error.message;}
      finally{button.disabled=false;}
    });
  };
  function showError(error){
    root.innerHTML='<main id="main" class="auth panel"><h1>Invitación de boda</h1><p>'+esc(error.message)+'</p><form><label>Código de invitación<input name="token" required></label><button class="primary">Abrir</button></form></main>';
    root.querySelector('form').addEventListener('submit',event=>{
      event.preventDefault();token=event.target.elements.token.value.trim();open().catch(showError);
    });
  }
  if(!token) return showError(new Error('Introduce el código de tu enlace privado.'));
  try{await open();}catch(error){showError(error);}
}
