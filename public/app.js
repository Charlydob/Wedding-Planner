import {categories, phases, states, committedStates, rsvp, fields, quote, budget} from './model.js';

const root = document.querySelector('#root');
const dialog = document.querySelector('#editor');
const notice = document.querySelector('#notice');
const dollars = new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR'});
const dateFormat = new Intl.DateTimeFormat('es-ES',{dateStyle:'medium',timeZone:'UTC'});
const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const euro = cents => cents == null ? '—' : dollars.format(cents/100);
const date = value => value ? dateFormat.format(new Date(value+'T00:00:00Z')) : 'Sin fecha';
const invitation = new URLSearchParams(location.hash.slice(1)).get('invitation');
if (invitation) history.replaceState(null,'','/');
let inviteToken = invitation;
let setupToken = new URLSearchParams(location.hash.slice(1)).get('activate');
if (setupToken) history.replaceState(null,'','/setup');
let session, weddings = [], current, access, scenario, tab = 'Inicio', category = '', noticeTimer;
const tabs = ['Inicio','Checklist','Agenda','Proveedores','Presupuesto','Invitados','Accesos'];
const labels = {supplier:'Proveedor',task:'Tarea',guest:'Invitado',event:'Evento',payment:'Pago',scenario:'Escenario',file:'Adjunto',wedding:'Boda'};
const role = {owner:'Propietario',editor:'Edición',viewer:'Lectura'};
const list = kind => current?.records.filter(item=>item.kind===kind) ?? [];
const writable = () => current?.role !== 'viewer';
const base = () => '/api/w/'+current.wedding.id;
const btn = (label,action,id='',kind='',primary=false) => '<button type="button" '+(primary?'class="primary" ':'')+'data-action="'+esc(action)+'" data-id="'+esc(id)+'" data-kind="'+esc(kind)+'">'+esc(label)+'</button>';
const empty = message => '<p class="empty">'+esc(message)+'</p>';
const table = (heads,rows) => '<div class="table" tabindex="0" role="region" aria-label="Tabla desplazable"><table><thead><tr>'+heads.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(cell=>'<td>'+cell+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const options = (pairs,value) => pairs.map(([key,label])=>'<option value="'+esc(key)+'"'+(String(key)===String(value ?? '')?' selected':'')+'>'+esc(label)+'</option>').join('');
const pairs = arr => arr.map(value=>[value,value]);
const select = (id, label, entries, value) => '<label>'+esc(label)+'<select id="'+id+'">'+options(entries,value)+'</select></label>';
function flash(message) {
  notice.textContent = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(()=>{notice.textContent='';},6500);
}
async function api(path,method='GET',data) {
  const response = await fetch(path,{method,headers:data ? {'Content-Type':'application/json'} : {},body:data ? JSON.stringify(data) : undefined});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'No se pudo completar la operación.');
  return result;
}
async function load(id) {
  weddings = await api('/api/weddings');
  const selected = weddings.find(w=>w.id===(id || current?.wedding.id)) ?? weddings[0];
  if (selected) {
    current = await api('/api/w/'+selected.id);
    if (scenario !== '' && !list('scenario').some(item=>item.id===scenario)) scenario = list('scenario')[0]?.id ?? '';
    if (tab === 'Accesos' && current.role !== 'owner') tab = 'Inicio';
    access = tab === 'Accesos' ? await api(base()+'/access') : undefined;
  } else current = undefined;
  render();
}
function auth(mode='login') {
  if (session?.setupRequired) return setup();
  const signup = mode === 'register';
  root.innerHTML = '<main id="main" class="auth panel"><p class="kicker">Planificación privada</p><h1>Cuaderno de boda</h1>'+
    (inviteToken?'<p class="demo">Tienes una invitación. Usa el correo al que fue dirigida.</p>':'')+
    (setupToken?'<p class="demo">El acceso inicial ya está configurado. Inicia sesión con tu cuenta.</p>':'')+
    '<h2>'+(signup?'Crear cuenta':'Iniciar sesión')+'</h2><form id="auth-form" data-mode="'+mode+'">'+
    '<label>Correo<input name="email" type="email" spellcheck="false" autocomplete="email" maxlength="254" required></label>'+
    '<label>Contraseña<input name="password" type="password" autocomplete="'+(signup?'new-password':'current-password')+'" minlength="12" maxlength="128" required></label>'+
    '<p class="error" role="alert"></p><div class="actions"><button class="primary">'+(signup?'Crear cuenta':'Entrar')+'</button>'+
    (inviteToken?btn(signup?'Ya tengo cuenta':'Crear cuenta','auth',signup?'login':'register'):'')+'</div></form></main>';
}
function setup() {
  if (location.pathname !== '/setup') history.replaceState(null,'','/setup');
  root.innerHTML = '<main id="main" class="auth panel"><p class="kicker">Planificación privada</p><h1>Activa tu cuenta</h1>'+
    '<p>Elige el correo y la contraseña que usarás para entrar a tu cuaderno.</p>'+
    '<form id="auth-form" data-mode="setup">'+
    (setupToken ? '<p>Estás usando un enlace privado de un solo uso.</p>' :
      '<label>Código de invitación<input name="token" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" minlength="43" maxlength="43" required></label>'+
      '<p class="sub">Si tu enlace no incluyó el código, pégalo aquí. Si caducó, solicita un enlace nuevo.</p>')+
    '<label>Correo<input name="email" type="email" autocomplete="email" spellcheck="false" maxlength="254" required></label>'+
    '<label>Contraseña<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" aria-describedby="password-help" required></label>'+
    '<p class="sub" id="password-help">Usa al menos 12 caracteres.</p>'+
    '<label>Repite la contraseña<input name="confirmation" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></label>'+
    '<p class="error" role="alert"></p><div class="actions"><button class="primary">Activar y entrar</button>'+
    (setupToken?btn('Introducir otro código','clear-setup'):'')+'</div></form></main>';
}
function metrics(data) {
  const values = [['Presupuesto total',current.wedding.limit == null ? null : Math.round(current.wedding.limit*100)],['Estimado',data.estimated],['Comprometido',data.committed],['Pagado',data.paid],['Pendiente de pagar',data.pending],['Margen',data.margin]];
  return '<div class="grid metrics">'+values.map(([title,value])=>'<div class="card"><small>'+title+'</small><strong>'+euro(value)+'</strong></div>').join('')+'</div>'+
    (data.missing ? '<p class="demo">Alternativas seleccionadas sin precio: '+data.missing+'. El total es parcial.</p>' : '');
}
const selectedScenario = () => list('scenario').find(item=>item.id===scenario);
const totals = item => budget(list('supplier'),list('payment'),current.wedding,item);
function progress(label,done,total) {
  return '<div class="progress-row"><span>'+esc(label)+'</span><span>'+done+'/'+total+'</span><progress aria-label="'+esc(label)+'" value="'+done+'" max="'+Math.max(1,total)+'"></progress></div>';
}
function timeline() {
  const rows = [
    ...list('event').map(e=>[e.date,e.time,e.name,[e.place,e.notes].filter(Boolean).join(' · ')]),
    ...list('task').filter(t=>t.date && !t.done).map(t=>[t.date,'',t.name,t.phase]),
    ...list('supplier').filter(s=>s.deadline && s.state!=='Descartado').map(s=>[s.deadline,'',s.name,'Fecha límite · '+s.category]),
    ...(current.wedding.date ? [[current.wedding.date,'','Boda',current.wedding.place]] : [])
  ].sort((a,b)=>(a[0]+(a[1]??'')).localeCompare(b[0]+(b[1]??'')));
  return rows.length ? '<ol class="timeline">'+rows.map(([day,time,title,desc])=>'<li><time datetime="'+esc(day)+'">'+date(day)+(time?' · '+esc(time):'')+'</time>'+esc(title)+(desc?' <small>· '+esc(desc)+'</small>':'')+'</li>').join('')+'</ol>' : empty('Todavía no hay fechas en la cronología.');
}
function dashboard() {
  const tasks = list('task');
  const suppliers = list('supplier');
  const confirmed = list('guest').filter(g=>g.rsvp==='Confirmado').length;
  return '<section class="hero"><p class="kicker">Tu planificación</p><h1>'+esc(current.wedding.name)+'</h1><p class="sub">'+esc([current.wedding.place,date(current.wedding.date)].filter(Boolean).join(' · '))+'</p>'+
    (writable()?btn('Editar boda','edit','','wedding'):'')+'</section>'+
    '<h2>Presupuesto'+(selectedScenario()?' · '+esc(selectedScenario().name):'')+'</h2>'+metrics(totals(selectedScenario()))+
    '<div class="grid"><section class="card"><h2>Avance por fase</h2>'+phases.map(phase=>{
      const items=tasks.filter(t=>t.phase===phase);return progress(phase,items.filter(t=>t.done).length,items.length);
    }).join('')+'</section><section class="card"><h2>Avance por categoría</h2>'+categories.map(cat=>{
      const items=tasks.filter(t=>t.category===cat);
      const provider=suppliers.filter(s=>s.category===cat && s.state!=='Descartado').sort((a,b)=>states.indexOf(b.state)-states.indexOf(a.state))[0];
      return progress(cat,items.filter(t=>t.done).length,items.length)+'<small>'+esc(provider?.state ?? 'Sin proveedor activo')+'</small>';
    }).join('')+'</section></div><section class="panel"><h2>Cronología</h2>'+timeline()+
    '</section><section class="panel"><h2>Invitados</h2><p>'+confirmed+' confirmados de '+list('guest').length+' registrados</p></section>';
}
const itemActions = (item,extra='') => '<div class="actions">'+extra+(writable()?(item.kind !== 'file'?btn('Editar','edit',item.id,item.kind):'')+btn('Eliminar','delete',item.id,item.kind):'')+'</div>';
const add = (kind,label='Añadir '+labels[kind].toLowerCase(),id='') => writable()?btn(label,'new',id,kind,true):'';
function checklist() {
  return '<div class="toolbar"><h1>Checklist</h1>'+add('task')+'</div><div class="grid">'+phases.map(phase=>{
    const items=list('task').filter(t=>t.phase===phase).sort((a,b)=>Number(a.done)-Number(b.done)||(a.date??'9999').localeCompare(b.date??'9999'));
    return '<section class="card"><h2>'+phase+'</h2>'+progress(phase,items.filter(t=>t.done).length,items.length)+
      (items.length ? items.map(t=>'<article class="panel"><h3>'+esc(t.name)+'</h3><p class="sub">'+esc(t.category)+' · '+date(t.date)+' · '+(t.done?'Completada':'Pendiente')+'</p><p>'+esc(t.notes)+'</p>'+
        itemActions(t,writable()?btn(t.done?'Reabrir':'Completar','toggle',t.id,'task'):'')+'</article>').join('') : empty('Sin tareas en esta fase.'))+'</section>';
  }).join('')+'</div>';
}
function suppliers() {
  const items = list('supplier').filter(s=>!category || s.category===category);
  const guests = selectedScenario()?.headcount ?? current.wedding.headcount ?? 0;
  const files = list('file');
  return '<div class="toolbar"><h1>Proveedores</h1>'+add('supplier')+'</div>'+
    select('category','Categoría',[['','Todas'],...pairs(categories)],category)+
    (items.length ? '<section class="panel"><h2>Comparar ofertas</h2><p class="sub">Importes con IVA para '+guests+' invitados. Un guion indica que falta el precio.</p>'+
      table(['Proveedor','Categoría','Estado','Total','Capacidad','Catering externo','Disponibilidad'],items.map(s=>[esc(s.name),esc(s.category),esc(s.state),euro(quote(s,guests)),esc(s.capacity ?? '—'),esc(s.external ?? '—'),esc(s.availability ?? '—')]))+'</section>'+
      '<div class="grid">'+items.map(s=>'<article class="card"><span class="tag">'+esc(s.state)+'</span><h2>'+esc(s.name)+'</h2><p class="sub">'+esc(s.category)+'</p>'+
        Object.entries(fields.supplier).filter(([key])=>!['name','state','category'].includes(key) && s[key]!=null).map(([key,label])=>'<p><strong>'+esc(label)+'</strong> · '+esc(key==='deadline'?date(s[key]):s[key])+'</p>').join('')+
        files.filter(f=>f.supplier===s.id).map(f=>'<div><a href="'+base()+'/file/'+f.id+'" download>'+esc(f.name)+'</a>'+itemActions(f)+'</div>').join('')+
        itemActions(s,add('file','Adjuntar archivo',s.id))+'</article>').join('')+'</div>' : empty('Todavía no hay proveedores en esta categoría.'));
}
function budgetPage() {
  const scenarios = list('scenario');
  const payments = list('payment');
  const active = selectedScenario();
  const selected = cat => list('supplier').find(s=>s.category===cat&&committedStates.includes(s.state)) ?? list('supplier').find(s=>s.id===active?.choices?.[cat]);
  const venue = selected('Pazo');
  const catering = selected('Catering');
  const partySize = active?.headcount ?? current.wedding.headcount;
  const warnings = [
    venue && catering && venue.external !== 'Sí' ? (venue.external === 'No' ? 'El pazo indica que no admite catering externo. Comprueba si el catering elegido es el propio del pazo.' : 'Falta confirmar si el pazo admite el catering elegido.') : '',
    venue?.capacity != null && partySize > venue.capacity ? 'El número estimado de invitados supera la capacidad del pazo.' : ''
  ].filter(Boolean);
  return '<h1>Presupuesto</h1><div class="toolbar">'+select('scenario','Escenario activo',[['','Solo compromisos'],...scenarios.map(s=>[s.id,s.name])],scenario)+add('scenario','Nuevo escenario')+'</div>'+
    metrics(totals(selectedScenario()))+warnings.map(warning=>'<p class="demo">'+esc(warning)+'</p>').join('')+
    '<section class="panel"><h2>Comparar escenarios</h2><p class="sub">Cada escenario incluye una alternativa por categoría. Los proveedores comprometidos tienen prioridad.</p>'+
    (scenarios.length ? table(['Escenario','Invitados','Estimado','Margen','Sin precio','Acciones'],scenarios.map(s=>{
      const value=totals(s);return [esc(s.name),esc(s.headcount ?? current.wedding.headcount ?? 0),euro(value.estimated),euro(value.margin),esc(value.missing),itemActions(s)];
    })) : empty('Crea un escenario para combinar las ofertas.'))+'</section>'+
    '<section class="panel"><div class="toolbar"><h2>Pagos registrados</h2>'+add('payment','Registrar pago')+'</div>'+
    (payments.length ? table(['Fecha','Proveedor','Concepto','Importe','Acciones'],payments.map(p=>[date(p.date),esc(list('supplier').find(s=>s.id===p.supplier)?.name),esc(p.name)+(p.notes?' · '+esc(p.notes):''),euro(Math.round(p.amount*100)),itemActions(p)])) : empty('Todavía no se han registrado pagos.'))+'</section>';
}
function guests() {
  const items=list('guest');
  return '<div class="toolbar"><h1>Invitados</h1>'+add('guest')+'</div><div class="grid metrics">'+rsvp.map(state=>'<div class="card"><small>'+state+'</small><strong>'+items.filter(g=>g.rsvp===state).length+'</strong></div>').join('')+'</div>'+
    '<section class="panel">'+(items.length ? table(['Nombre','RSVP','Contacto','Notas','Acciones'],items.map(g=>[esc(g.name),esc(g.rsvp),esc(g.contact),esc(g.notes),itemActions(g)])) : empty('La lista de invitados está vacía.'))+'</section>';
}
function agenda() {
  const items=list('event').sort((a,b)=>a.date.localeCompare(b.date));
  return '<div class="toolbar"><h1>Agenda</h1>'+add('event')+'</div><section class="panel"><h2>Cronología</h2>'+timeline()+
    '</section><section class="panel"><h2>Eventos</h2>'+(items.length ? table(['Fecha','Hora','Evento','Lugar','Notas','Acciones'],items.map(e=>[date(e.date),esc(e.time),esc(e.name),esc(e.place),esc(e.notes),itemActions(e)])) : empty('Todavía no hay citas ni eventos.'))+'</section>';
}
function accessPage() {
  return '<div class="toolbar"><h1>Accesos</h1>'+btn('Invitar a la pareja o a un colaborador','invite','','',true)+'</div><section class="panel"><h2>Personas con acceso</h2>'+
    table(['Correo','Permiso','Acciones'],(access?.members ?? []).map(m=>[esc(m.email),role[m.role],m.role==='owner'?'':btn('Retirar acceso','revoke',m.id)]))+
    '</section><section class="panel"><h2>Invitaciones pendientes</h2>'+
    ((access?.invites ?? []).length ? table(['Correo','Permiso','Caduca','Acciones'],access.invites.map(i=>[esc(i.email),role[i.role],esc(new Date(i.expires).toLocaleDateString('es-ES')),btn('Anular enlace','revoke',i.email,'invite')])) : empty('No hay invitaciones pendientes.'))+'</section>';
}
const pages = {'Inicio':dashboard,'Checklist':checklist,'Agenda':agenda,'Proveedores':suppliers,'Presupuesto':budgetPage,'Invitados':guests,'Accesos':accessPage};
function render() {
  if (!session?.email) return auth();
  const invite = inviteToken ? '<section class="demo">Hay una invitación para esta cuenta. '+btn('Aceptar invitación','accept')+' '+btn('Descartar','discard')+'</section>' : '';
  const nav = current ? '<nav aria-label="Secciones">'+tabs.filter(label=>label!=='Accesos'||current.role==='owner').map(label=>btn(label,'tab',label).replace('type="button"','type="button"'+(label===tab?' aria-current="page"':''))).join('')+'</nav>' : '';
  root.innerHTML = '<div class="shell"><aside><p class="brand">Cuaderno de boda</p>'+
    (weddings.length ? select('wedding','Boda activa',weddings.map(w=>[w.id,w.name]),current?.wedding.id):'')+
    btn('Nueva boda','new','','wedding')+nav+'<div class="account"><small>'+esc(session.email)+(current?' · '+role[current.role]:'')+'</small> '+btn('Cerrar sesión','logout')+'</div></aside>'+
    '<main id="main" tabindex="-1">'+invite+(current?.wedding.demo?'<p class="demo">Boda de ejemplo. Los nombres, importes y ubicación son ficticios.</p>':'')+
    (current ? pages[tab]() : '<section class="hero"><h1>Empieza tu cuaderno</h1><p>Organiza la boda desde un espacio que puedes compartir con tu pareja.</p><div class="actions">'+btn('Crear boda','new','','wedding',true)+btn('Explorar datos de ejemplo','demo')+'</div></section>')+'</main></div>';
}
const numeric = ['limit','headcount','fixed','per','minimum','extras','vat','deposit','contract','capacity','amount'];
function formField(kind,key,label,value) {
  const item = '<label>'+esc(label);
  const defaults = {category:categories,state:states,phase:phases,rsvp,external:['Desconocido','Sí','No']};
  if (key==='done') return item+'<input type="checkbox" name="done"'+(value?' checked':'')+'></label>';
  if (key==='choices') return categories.map(cat=>formField(kind,'choice:'+cat,cat,value?.[cat])).join('');
  if (key.startsWith('choice:') || key==='supplier' || defaults[key]) {
    const entries = key.startsWith('choice:') ? [['','Sin alternativa'],...list('supplier').filter(s=>s.category===label && (s.state!=='Descartado'||s.id===value)).map(s=>[s.id,s.name])] :
      key==='supplier' ? [['','Selecciona proveedor'],...list('supplier').map(s=>[s.id,s.name])] : pairs(defaults[key]);
    return item+'<select name="'+esc(key)+'"'+(key==='supplier'?' required':'')+'>'+options(entries,value)+'</select></label>';
  }
  if (['notes','conditions'].includes(key)) return item+'<textarea name="'+key+'" maxlength="4000">'+esc(value)+'</textarea></label>';
  const type = key==='content'?'file':numeric.includes(key)?'number':['date','deadline'].includes(key)?'date':key==='time'?'time':'text';
  const required = key==='name'||key==='amount'||key==='content'||key==='date'&&['event','payment'].includes(kind);
  return item+'<input name="'+key+'" type="'+type+'" value="'+esc(value)+'"'+(required?' required':'')+
    (type==='number'?' min="0" step="'+(['headcount','capacity'].includes(key)?'1':'0.01')+'"':type==='text'?' maxlength="'+(key==='name'?160:4000)+'"':'')+'></label>';
}
function open(title,html,mode,kind='',id='') {
  dialog.innerHTML = '<h2 id="editor-title">'+esc(title)+'</h2><form id="edit-form" data-mode="'+mode+'" data-kind="'+kind+'" data-id="'+esc(id)+'">'+html+
    '<p class="error" role="alert"></p><div class="actions"><button class="primary">'+(mode==='delete'||mode==='revoke'?'Confirmar':mode==='invite'?'Generar enlace':'Guardar')+'</button>'+btn('Cancelar','close')+'</div></form>';
  dialog.showModal();
}
function edit(kind,id,seed='') {
  const item = kind==='wedding' && id ? current.wedding : list(kind).find(r=>r.id===id) ?? {supplier:seed,category:category||'Pazo',state:'Pendiente',rsvp:'Pendiente'};
  open((id?'Editar ':'Añadir ')+labels[kind].toLowerCase(),
    '<div class="form-grid">'+Object.entries(fields[kind]).filter(([key])=>kind!=='file'||key!=='name').map(([key,label])=>formField(kind,key,label,item[key])).join('')+'</div>','save',kind,id);
}
function readFile(file) {
  if (!file?.size || file.size > 2*1024*1024) throw new Error('Selecciona un archivo de hasta 2 MB.');
  return new Promise((resolve,reject)=>{
    const reader = new FileReader();
    reader.onload = ()=>resolve(reader.result.split(',')[1]);
    reader.onerror = ()=>reject(new Error('No se pudo leer el archivo.'));
    reader.readAsDataURL(file);
  });
}
async function submit(form) {
  const {mode,kind,id} = form.dataset;
  const values = Object.fromEntries(new FormData(form));
  if (form.id==='auth-form') {
    if (mode==='setup' && setupToken) values.token = setupToken;
    if (mode==='register' && inviteToken) values.invite = inviteToken;
    const registered = await api('/api/'+mode,'POST',values);
    session = {...session,...registered};
    if (mode==='setup' || setupToken) {setupToken=undefined;history.replaceState(null,'','/');}
    return load();
  }
  if (mode==='invite') {
    const {link} = await api(base()+'/access','POST',values);
    access = await api(base()+'/access');
    render();
    dialog.innerHTML = '<h2 id="editor-title">Enlace privado de invitación</h2><p>Compártelo con la persona invitada. Caduca en siete días y se usa una sola vez.</p>'+
      '<label>Enlace<input id="invitation-link" readonly value="'+esc(link)+'"></label><div class="actions">'+btn('Copiar enlace','copy')+btn('Cerrar','close')+'</div>';
    return;
  }
  if (mode==='delete') await api(base()+'/'+kind+'/'+id,'DELETE');
  else if (mode==='revoke') await api(base()+'/access/'+(kind==='invite'?'invite':id),'DELETE',kind==='invite'?{email:id}:{});
  else {
    for (const key of numeric) if (key in values) values[key] = values[key]==='' ? null : Number(values[key]);
    if (kind==='task') values.done = values.done==='on';
    if (kind==='scenario') values.choices = Object.fromEntries(Object.entries(values).filter(([key,value])=>key.startsWith('choice:') && value).map(([key,value])=>[key.slice(7),value]));
    if (kind==='file') {
      values.name = values.content.name;
      values.content = await readFile(values.content);
    }
    if (kind==='wedding') {
      const result = await api(id?base():'/api/weddings',id?'PUT':'POST',values);
      if (!id) {tab='Inicio';category='';scenario='';}
      dialog.close();
      await load(result.id);
      flash('Boda guardada.');
      return;
    }
    const result = await api(base()+'/'+kind+(id?'/'+id:''),id?'PUT':'POST',values);
    if (kind==='scenario') scenario=result.id;
  }
  dialog.close();
  await load();
  flash(mode==='save'?'Cambios guardados.':'Cambios aplicados.');
}
document.addEventListener('submit', async event=>{
  const form=event.target;
  if (!['auth-form','edit-form'].includes(form.id)) return;
  event.preventDefault();
  const button=form.querySelector('button.primary');
  const error=form.querySelector('.error');
  error.textContent='';
  button.disabled=true;
  try {await submit(form);}
  catch (e) {if (form.isConnected) error.textContent=e.message; else flash(e.message);}
  finally {button.disabled=false;}
});
async function action({action,id,kind}) {
  if (action==='auth') return auth(id);
  if (action==='clear-setup') {setupToken=undefined;return setup();}
  if (action==='tab') {
    tab=id;
    if (tab==='Accesos') access=await api(base()+'/access');
    render(); document.querySelector('#main').focus(); return;
  }
  if (action==='new') return edit(kind,'',id);
  if (action==='edit') return edit(kind,kind==='wedding'?current.wedding.id:id);
  if (action==='close') return dialog.close();
  if (action==='delete') return open('Eliminar '+labels[kind].toLowerCase(),'<p>Se eliminará este registro de la boda.</p>','delete',kind,id);
  if (action==='revoke') return open('Retirar acceso','<p>El acceso indicado dejará de estar disponible.</p>','revoke',kind,id);
  if (action==='invite') return open('Invitar a alguien','<div class="form-grid"><label>Correo<input name="email" type="email" spellcheck="false" required></label><label>Permiso<select name="role"><option value="editor">Edición</option><option value="viewer">Lectura</option></select></label></div>','invite');
  if (action==='copy') {
    const link=document.querySelector('#invitation-link');
    try {await navigator.clipboard.writeText(link.value);flash('Enlace copiado.');}
    catch {link.select();flash('Seleccionado para copiar.');}
    return;
  }
  if (action==='toggle') {
    const t=list('task').find(item=>item.id===id);
    await api(base()+'/task/'+id,'PUT',{...t,done:!t.done});return load();
  }
  if (action==='logout') {
    await api('/api/logout','POST',{});
    session.email=undefined; current=undefined; weddings=[]; access=undefined; scenario=''; category=''; tab='Inicio';
    return render();
  }
  if (action==='demo') {
    const result=await api('/api/weddings','POST',{demo:true});
    tab='Inicio';scenario=undefined;category='';return load(result.id);
  }
  if (action==='accept') {
    const result=await api('/api/accept','POST',{token:inviteToken});
    inviteToken=undefined;tab='Inicio';scenario=undefined;category='';return load(result.id);
  }
  if (action==='discard') {inviteToken=undefined;render();}
}
document.addEventListener('click',async event=>{
  const button=event.target.closest('button[data-action]');
  if (!button || button.disabled) return;
  button.disabled=true;
  try {await action(button.dataset);} catch(error) {flash(error.message);}
  finally {button.disabled=false;}
});
document.addEventListener('change',async event=>{
  const {id,value}=event.target;
  try {
    if (id==='wedding') {tab='Inicio';category='';scenario='';await load(value);}
    if (id==='scenario') {scenario=value;render();document.querySelector('#scenario').focus();}
    if (id==='category') {category=value;render();document.querySelector('#category').focus();}
  } catch(error) {flash(error.message);}
});
try {
  session=await api('/api/session');
  if (session.email) await load(); else render();
} catch(error) {root.innerHTML='<main id="main"><h1>Cuaderno de boda</h1><p class="error">'+esc(error.message)+'</p><a href="/">Reintentar</a></main>';}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(()=>{});
