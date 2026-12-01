import {states, committedStates, rsvp, fields, quote, budget, serviceKey, supplierState, venueWarnings} from './model.js';
import {themes, defaultTheme} from './themes.js';
import {guestGrid} from './guest-grid.js';
import {bindInvitations,publicRsvp} from './invitation.js';
import {bindRoom,weddingAttendance} from './room.js';
import {accountPage} from './account.js';
import {bindCatalog,publicCatalog} from './catalog.js';
import {calendarDay, daysUntil, planningSummary} from './dashboard.js';
import {calendarControl,confirmAction,fileControl,presentDialog,uploadPrivatePhoto} from './interface.js';
import {optionPicker,bindOptionPickers} from './editor-options.js';

const root = document.querySelector('#root');
const dialog = document.querySelector('#editor');
const notice = document.querySelector('#notice');
const dollars = new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR'});
const dateFormat = new Intl.DateTimeFormat('es-ES',{dateStyle:'medium',timeZone:'UTC'});
const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const euro = cents => cents == null ? '—' : dollars.format(cents/100);
const date = value => value ? dateFormat.format(new Date(value+'T00:00:00Z')) : 'Sin fecha';
const lanKey=new URLSearchParams(location.hash.slice(1)).get('lan');
if(lanKey) history.replaceState(null,'','/');
const invitation = new URLSearchParams(location.hash.slice(1)).get('invitation');
if (invitation) history.replaceState(null,'','/');
let inviteToken = invitation;
let setupToken = new URLSearchParams(location.hash.slice(1)).get('activate');
if (setupToken) history.replaceState(null,'','/setup');
let session, weddings = [], current, access, scenario, tab = 'Inicio', category = '', reference = '', simulation = null, catalogDraft = null, noticeTimer;
const sections = [
  ['Organización','Checklist','▤'], ['Proveedores','Proveedores','◇'], ['Inicio','Inicio','⌂'],
  ['Invitados','Invitados','♧'], ['Ajustes','Ajustes','⚙']
];
const sectionOf = {'Checklist':'Organización','Agenda':'Organización','Mesas':'Organización','Presupuesto':'Proveedores','Comparar':'Proveedores','Explorar':'Proveedores','Invitaciones':'Invitados','Accesos':'Ajustes'};
const themeName = id => themes.find(theme=>theme.id===id)?.name;
const shortDateTime = new Intl.DateTimeFormat('es-ES',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Madrid'});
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
const optionLabel=(key,id)=>current?.editorOptions?.[key]?.find(entry=>entry.id===id)?.name??id;
const serviceLabel=key=>{const [cat,...rest]=key.split(' / ');return [optionLabel('category',cat),...rest].join(' / ');};
const optionEntries=key=>current?.editorOptions?.[key]??[];
const focusFilter=id=>queueMicrotask(()=>document.getElementById(id)?.closest('.select-ui')?.querySelector('.select-trigger')?.focus());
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
  if (session?.preview) return previewGate();
  if (session?.setupRequired) return setup();
  const signup = mode === 'register';
  root.innerHTML = '<main id="main" class="auth panel"><p class="kicker">Planificación privada</p><h1>Cuaderno de boda</h1>'+
    (inviteToken?'<p class="demo">Tienes una invitación. Usa el correo al que fue dirigida.</p>':'')+
    (setupToken?'<p class="demo">El acceso inicial ya está configurado. Inicia sesión con tu cuenta.</p>':'')+
    '<h2>'+(signup?'Crear cuenta':'Iniciar sesión')+'</h2><form id="auth-form" data-mode="'+mode+'">'+
    '<label>Correo<input name="email" type="email" spellcheck="false" autocomplete="email" maxlength="254" required></label>'+
    '<label>Contraseña<input name="password" type="password" autocomplete="'+(signup?'new-password':'current-password')+'" minlength="12" maxlength="128" required></label>'+
    '<p class="error" role="alert"></p><div class="actions"><button class="primary">'+(signup?'Crear cuenta':'Entrar')+'</button>'+
    (inviteToken?btn(signup?'Ya tengo cuenta':'Crear cuenta','auth',signup?'login':'register'):'')+'</div></form>'+
    (session?.mail&&!inviteToken?'<div class="actions"><a href="/cuenta?modo=signup">Crear cuenta por correo</a><a href="/cuenta?modo=reset">Recuperar contraseña</a></div>':'')+'</main>';
}
function previewGate() {
  root.innerHTML = '<main id="main" class="auth panel"><p class="kicker">Vista de prueba V2</p><h1>Cuaderno de boda</h1>'+
    '<p>Explora el nuevo diseño con una boda ficticia. Los cambios de esta sesión se guardan únicamente en esta vista.</p>'+
    '<img class="preview-photo" src="/editorial.webp" alt="" width="960" height="640">'+
    btn('Abrir boda de ejemplo','preview','','',true)+' <a href="/cuenta?modo=signup">Probar alta por correo</a> <a href="/cuenta?modo=reset">Probar recuperación</a></main>';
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
const budgetWedding = () => current.wedding.fromRsvp?{...current.wedding,headcount:weddingAttendance(list('guest'))}:current.wedding;
const totals = item => budget(list('supplier'),list('payment'),budgetWedding(),item);
const supplierCategories = () => optionEntries('category').map(entry=>entry.id);
const supplierGroups = () => [...new Set(list('supplier').map(serviceKey))].sort((a,b)=>a.localeCompare(b,'es'));
function progress(label,done,total) {
  return '<div class="progress-row"><span>'+esc(label)+'</span><span>'+done+'/'+total+'</span><progress aria-label="'+esc(label)+'" value="'+done+'" max="'+Math.max(1,total)+'"></progress></div>';
}
function rowMenu(item){
  return writable()?'<details class="row-menu"><summary aria-label="Acciones de '+esc(item.name)+'">⋯</summary><div>'+btn('Editar','edit',item.id,item.kind)+(item.kind==='wedding'?'':btn('Eliminar','delete',item.id,item.kind))+'</div></details>':'';
}
function timelineRows(){
  return [...list('event').map(item=>({...item,type:item.eventType??'Cita'})),...list('task').map(item=>({...item,type:'Tarea'})),
    ...list('supplier').filter(item=>item.deadline&&supplierState(item)!=='Descartado').map(item=>({...item,date:item.deadline,place:item.location,type:'Proveedor'})),
    ...(current.wedding.date?[{...current.wedding,kind:'wedding',type:'Boda'}]:[])];
}
function rowLink(item){
  return writable()?btn(item.name,'edit',item.id,item.kind):'<strong>'+esc(item.name)+'</strong>';
}
function compactLink(label,destination){
  return btn('↗','tab',destination).replace('type="button"','type="button" class="compact-link" aria-label="'+esc(label)+'"');
}
function dashboard() {
  const {wedding,activity}=current;
  const guests=list('guest'), confirmed=weddingAttendance(guests);
  const partySize=guest=>1+Math.min(30,guest.companions??guest.party?.length??0);
  const totalPeople=guests.reduce((sum,guest)=>sum+partySize(guest),0);
  const pending=guests.filter(guest=>!guest.rsvp||guest.rsvp==='Pendiente').reduce((sum,guest)=>sum+partySize(guest),0);
  const data=totals(selectedScenario()), limit=wedding.limit==null?null:Math.round(wedding.limit*100);
  const today=calendarDay(),days=daysUntil(wedding.date,today),summary=planningSummary(list('task'),list('supplier'),wedding.requiredServices);
  const daysLabel=days==null?'Fecha por decidir':days<0?'Boda celebrada':days===0?'Hoy es el gran día':days+' '+(days===1?'día':'días para la boda');
  const panel=(title,html,destination)=>'<section class="card story"><div class="section-heading"><h2>'+title+'</h2>'+compactLink('Abrir '+title,destination)+'</div>'+html+'</section>';
  const rows=timelineRows().filter(row=>row.kind!=='wedding'&&!(row.done||row.kind==='event'&&row.date<today)).sort((a,b)=>(a.date??'9999').localeCompare(b.date??'9999')).slice(0,6);
  const providers=list('supplier').filter(s=>supplierState(s)!=='Descartado');
  const photo=coverUrl(current.cover?.id??wedding.coverId);
  return '<section class="hero cover"><div class="cover-copy"><p class="kicker">'+esc([wedding.place,wedding.date?date(wedding.date):null].filter(Boolean).join(' · ')||'Mi boda')+'</p><h1>'+esc(wedding.name)+'</h1><p class="countdown">'+daysLabel+'</p></div>'+
    '<img class="cover-photo" src="'+photo+'" alt="" width="960" height="640" fetchpriority="high">'+(writable()?btn('✎','edit','','wedding').replace('type="button"','type="button" class="cover-edit" aria-label="Editar boda"'):'')+'</section>'+
    '<div class="dashboard-overview">'+
    panel('Planificación','<div class="stat">'+(summary.percent==null?'—':summary.percent+' %')+'</div>'+progress('Tareas',summary.complete,list('task').length)+progress('Servicios contratados',summary.contracted.length,summary.decisions.length),'Checklist')+
    panel('Presupuesto','<div class="stat">'+euro(limit)+'</div><p class="sub">Presupuesto máximo</p><p>Estimado <strong>'+euro(data.estimated)+'</strong></p>'+
    (limit>0?'<progress aria-label="Utilización del presupuesto" max="'+limit+'" value="'+Math.min(limit,Math.max(data.estimated,limit-data.margin))+'"></progress>':'')+
    '<dl class="budget-lines"><dt>Pagado</dt><dd>'+euro(data.paid)+'</dd><dt>Comprometido pendiente</dt><dd>'+euro(data.pending)+'</dd><dt>Margen</dt><dd>'+euro(data.margin)+'</dd></dl>'+
    (data.missing?'<p class="sub">Estimación parcial · '+data.missing+' sin precio</p>':''),'Presupuesto')+
    panel('Invitados','<div class="stat">'+totalPeople+'</div><p class="sub">Personas invitadas · '+guests.length+' invitaciones'+(wedding.headcount==null?'':' · '+wedding.headcount+' previstas')+'</p>'+
      '<dl class="guest-totals"><div><dt>Confirmados</dt><dd>'+confirmed+'</dd></div><div><dt>Pendientes</dt><dd>'+pending+'</dd></div></dl><small>'+(totalPeople-confirmed-pending)+' no asisten</small>','Invitados')+
    '</div><div class="dashboard-detail">'+
    panel('Próximos pasos',rows.length?'<ul class="editorial-list">'+rows.map(item=>'<li><div>'+rowLink(item)+'<small>'+esc(item.kind==='event'?optionLabel('eventType',item.type):item.type)+'</small></div><span>'+date(item.date)+'</span></li>').join('')+'</ul>':empty('Sin próximos pasos.'),'Agenda')+
    panel('Por contratar','<ul class="editorial-list">'+summary.pending.map(key=>{
      const provider=providers.filter(item=>serviceKey(item)===key).sort((a,b)=>states.indexOf(supplierState(b))-states.indexOf(supplierState(a)))[0];
      return '<li><div><strong>'+esc(provider?.name??serviceLabel(key))+'</strong><small>'+esc(serviceLabel(key))+'</small></div>'+
        (provider&&writable()?'<select aria-label="Estado de '+esc(provider.name)+'" data-supplier-stage="'+esc(provider.id)+'">'+options(pairs(states),supplierState(provider))+'</select>':'')+'</li>';
    }).join('')+'</ul>','Proveedores')+
    '<details class="card story recent-activity"><summary>Actividad reciente</summary><ul class="editorial-list">'+(activity??[]).slice(0,6).map(item=>'<li><div><strong>'+esc(item.name)+'</strong><small>'+esc(item.response??item.operation)+'</small></div><span>'+shortDateTime.format(new Date(item.created.replace(' ','T')+'Z'))+'</span></li>').join('')+'</ul></details>'+
    '<section class="card story"><h2>Avance por categoría</h2>'+[...new Set([...summary.decisions.map(key=>key.split(' / ')[0]),...list('task').map(task=>task.category)])].sort((a,b)=>a.localeCompare(b,'es')).map(cat=>{
      const matches=key=>key===cat||key.startsWith(cat+' / ');
      const tasks=list('task').filter(task=>task.category===cat);
      return '<details><summary>'+esc(optionLabel('category',cat))+'</summary>'+progress('Contratación',summary.contracted.filter(matches).length,summary.decisions.filter(matches).length)+progress('Tareas',tasks.filter(task=>task.done).length,tasks.length)+'</details>';
    }).join('')+'</section></div>';
}

const itemActions = (item,extra='') => '<div class="actions">'+extra+(writable()?(item.kind !== 'file'?btn('Editar','edit',item.id,item.kind):'')+btn('Eliminar','delete',item.id,item.kind):'')+'</div>';
const add = (kind,label='Añadir '+labels[kind].toLowerCase(),id='') => writable()?btn(label,'new',id,kind,true):'';
const collapsedPhases=new Set();
function checklist() {
  return '<div class="toolbar"><h1>Tareas</h1>'+add('task')+'</div><div class="checklist-grid">'+optionEntries('phase').map(({id:phase,name})=>{
    const items=list('task').filter(t=>t.phase===phase).sort((a,b)=>Number(a.done)-Number(b.done)||(a.date??'9999').localeCompare(b.date??'9999'));
    return '<details class="check-phase" data-phase="'+esc(phase)+'"'+(collapsedPhases.has(phase)?'':' open')+'><summary>'+esc(name)+' <small>'+items.filter(t=>t.done).length+'/'+items.length+'</small></summary>'+
      (items.length?items.map(t=>'<div class="task-line'+(t.done?' is-done':'')+'"><input type="checkbox" aria-label="Completar '+esc(t.name)+'" data-task-check="'+esc(t.id)+'"'+(t.done?' checked':'')+(writable()?'':' disabled')+'><div><strong>'+esc(t.name)+'</strong><small>'+esc(optionLabel('category',t.category))+(t.date?' · '+date(t.date):'')+'</small></div>'+rowMenu(t)+'</div>').join(''):empty('Sin tareas.'))+'</details>';
  }).join('')+'</div>';
}

function suppliers() {
  const items = list('supplier').filter(s=>!category || s.category===category);
  const guests = selectedScenario()?.headcount ?? budgetWedding().headcount ?? null;
  const files = list('file');
  const comparing = tab==='Comparar';
  const baseline = items.find(item=>item.id===reference);
  const referenceCost = baseline ? quote(baseline,guests) : null;
  return '<div class="toolbar"><h1>'+(comparing?'Comparar proveedores':'Mis opciones')+'</h1>'+add('supplier')+'</div>'+
    select('category','Categoría',[['','Todas'],...optionEntries('category').map(({id,name})=>[id,name]).sort((a,b)=>a[1].localeCompare(b[1],'es'))],category)+(!comparing&&writable()?btn('Servicios necesarios','required-services'):'')+
    (items.length ? (comparing?'<section class="panel"><h2>Comparar ofertas</h2>'+select('reference','Proveedor de referencia',[['','Sin referencia'],...items.map(s=>[s.id,s.name])],reference)+
      '<p class="sub">Usa una referencia dentro del mismo servicio para ver la diferencia.</p>'+'<p class="sub">'+(guests===null?'Asistentes sin definir.':'Importes con IVA para '+guests+' invitados.')+' Un guion indica que falta un dato de precio.</p>'+
      table(['Proveedor','Servicio','Estado','Total',...(baseline?['Diferencia']:[]),'Capacidad','Catering externo','Disponibilidad'],items.map(s=>{
        const cost=quote(s,guests);
        const delta=referenceCost!=null&&cost!=null&&serviceKey(s)===serviceKey(baseline)?cost-referenceCost:null;
        return [esc(s.name),esc(serviceLabel(serviceKey(s))),esc(supplierState(s)),euro(cost),...(baseline?[(delta>0?'+':'')+euro(delta)]:[]),esc(s.capacity ?? '—'),esc(s.external ?? '—'),esc(s.availability ?? '—')];
      }))+'</section>':
      '<div class="grid">'+items.map(s=>'<article class="card"><span class="tag">'+esc(supplierState(s))+'</span><h2>'+esc(s.name)+'</h2><p class="sub">'+esc(optionLabel('category',s.category))+'</p>'+
        Object.entries(fields.supplier).filter(([key])=>!['name','state','category','catalogId'].includes(key) && s[key]!=null).map(([key,label])=>'<p><strong>'+esc(key==='includes'?'Servicios incluidos':label)+'</strong> · '+esc(key==='deadline'?date(s[key]):key==='includes'?s[key].split('\n').map(serviceLabel).join(' · '):s[key])+'</p>').join('')+
        files.filter(f=>f.supplier===s.id).map(f=>'<div><a href="'+base()+'/file/'+f.id+'" download>'+esc(f.name)+'</a>'+itemActions(f)+'</div>').join('')+
        itemActions(s,add('file','Adjuntar archivo',s.id)+(s.catalogId&&writable()?btn('Compartir presupuesto','share-quote',s.id):'')+(s.category==='Pazo'&&current.role==='owner'?btn('Foto del espacio','venue-photo',s.id):''))+'</article>').join('')+'</div>') : empty('Todavía no hay proveedores en esta categoría.'));
}
function budgetPage() {
  const scenarios = list('scenario');
  const payments = list('payment');
  const active = selectedScenario();
  const inputs = simulation===null ? active : {...active,headcount:simulation};
  const contributions = list('guest').reduce((sum,g)=>sum+Math.round((g.contribution??0)*100),0);
  const selected = cat => list('supplier').find(s=>s.category===cat&&committedStates.includes(supplierState(s))) ?? list('supplier').find(s=>s.id===active?.choices?.[cat]);
  const venue = selected('Pazo');
  const catering = selected('Catering');
  const partySize = inputs?.headcount ?? budgetWedding().headcount;
  const warnings = venueWarnings(venue,catering,partySize);
  return '<h1>Presupuesto</h1><div class="toolbar">'+select('scenario','Escenario activo',[['','Solo compromisos'],...scenarios.map(s=>[s.id,s.name])],scenario)+add('scenario','Nuevo escenario')+'</div>'+
    (writable()?select('attendance-basis','Calcular para',[['planned','Asistentes previstos'],['confirmed','Asistentes confirmados']],current.wedding.fromRsvp?'confirmed':'planned'):'')+
    '<label>Simular número de asistentes<input id="simulation" type="number" min="0" max="100000" value="'+esc(simulation??'')+'" placeholder="'+esc(partySize??'')+'"></label>'+
    '<p>Personas confirmadas (incluye acompañantes) <strong>'+weddingAttendance(list('guest'))+'</strong></p>'+
    '<p>Aportaciones de invitados <strong>'+euro(contributions)+'</strong></p>'+
    metrics(totals(inputs))+warnings.map(warning=>'<p class="demo">'+esc(warning)+'</p>').join('')+
    '<section class="panel"><h2>Comparar escenarios</h2><p class="sub">Cada escenario incluye una alternativa por servicio. Los compromisos sustituyen a las alternativas y los servicios incluidos se descuentan de la estimación.</p>'+
    (scenarios.length ? table(['Escenario','Invitados','Estimado','Margen','Sin precio','Acciones'],scenarios.map(s=>{
      const value=totals(s);return [esc(s.name),esc(s.headcount ?? budgetWedding().headcount ?? '—'),euro(value.estimated),euro(value.margin),esc(value.missing),itemActions(s)];
    })) : empty('Crea un escenario para combinar las ofertas.'))+'</section>'+
    '<section class="panel"><div class="toolbar"><h2>Pagos registrados</h2>'+add('payment','Registrar pago')+'</div>'+
    (payments.length ? table(['Fecha','Proveedor','Concepto','Importe','Acciones'],payments.map(p=>[date(p.date),esc(list('supplier').find(s=>s.id===p.supplier)?.name),esc(p.name)+(p.notes?' · '+esc(p.notes):''),euro(Math.round(p.amount*100)),itemActions(p)])) : empty('Todavía no se han registrado pagos.'))+'</section>';
}
function guests() {
  const items=list('guest');
  return '<div class="toolbar"><h1>Invitados</h1><div class="actions">'+btn(current.role==='owner'?'Crear invitación':'Invitaciones y respuestas','tab','Invitaciones')+add('guest')+'</div>'+'</div><div class="grid metrics">'+rsvp.map(state=>'<div class="card"><small>'+state+'</small><strong>'+items.filter(g=>g.rsvp===state).length+'</strong></div>').join('')+'</div>'+
    '<section class="panel" id="guest-sheet"><div class="toolbar"><label>Buscar<input name="search" type="search"></label>'+
      '<label>RSVP<select name="status"><option value="">Todos</option>'+options(pairs(rsvp))+'</select></label>'+
      '<label>Orden<select name="order"><option value="">Original</option><option value="name">Nombre</option><option value="rsvp">RSVP</option></select></label>'+
      '<button type="button" data-expand>Tabla ampliada</button></div>'+
      (writable()?'<div class="actions"><label>Filas nuevas<input name="rows" type="number" min="1" max="500" value="1"></label><button type="button" data-rows>Añadir filas</button>'+
      '<button type="button" data-clear-empty>Quitar vacías</button><button type="button" data-remove-selected>Eliminar seleccionadas</button>'+
      fileControl('name="csv" accept=".csv,.tsv,text/csv,text/plain"','Importar CSV')+'<button type="button" data-retry>Reintentar guardado</button>'+
      '<details><summary>Configurar columnas</summary><div class="column-editor"></div><button type="button" data-add-column>Añadir columna</button> <button type="button" data-save-columns>Guardar columnas</button></details></div>':'')+
      '<button type="button" data-export>Exportar CSV</button><div class="guest-rows table" tabindex="0" aria-label="Tabla de invitados"></div></section>';
}
let timelineFilter='',timelineOrder='date',timelineGroup='no';
function agenda(){
  const rows=timelineRows().filter(row=>!timelineFilter||(row.kind==='event'?'event:'+row.type:row.type)===timelineFilter).sort((a,b)=>timelineOrder==='name'?a.name.localeCompare(b.name,'es'):(a.date??'9999').localeCompare(b.date??'9999')||(a.time??'').localeCompare(b.time??''));
  const groups=timelineGroup==='yes'?Map.groupBy(rows,row=>row.place||'Sin ubicación'):new Map([['',rows]]);
  return '<div class="toolbar"><h1>Cronología</h1>'+add('event')+'</div><div class="timeline-controls">'+select('timelineFilter','Tipo',[['','Todos'],...pairs(['Tarea','Proveedor','Boda']),...optionEntries('eventType').map(entry=>['event:'+entry.id,entry.name]).sort((a,b)=>a[1].localeCompare(b[1],'es'))],timelineFilter)+
    select('timelineOrder','Orden',[['date','Fecha'],['name','Nombre']],timelineOrder)+select('timelineGroup','Agrupar por lugar',[['no','No'],['yes','Sí']],timelineGroup)+'</div>'+
    (rows.length?[...groups].map(([label,items])=>'<section class="panel">'+(label?'<h2>'+esc(label)+'</h2>':'')+'<ul class="editorial-list timeline-list">'+items.map(item=>'<li><div>'+rowLink(item)+'<small>'+esc([item.kind==='event'?optionLabel('eventType',item.type):item.type,item.time,item.place].filter(Boolean).join(' · '))+'</small></div><time>'+date(item.date)+'</time>'+(rowMenu(item)||'<span aria-hidden="true"></span>')+'</li>').join('')+'</ul></section>').join(''):empty('Sin actividades para mostrar.'));
}

function accessPage() {
  return '<div class="toolbar"><h1>Accesos</h1>'+btn('Invitar a la pareja o a un colaborador','invite','','',true)+'</div><section class="panel"><h2>Personas con acceso</h2>'+
    table(['Correo','Permiso','Acciones'],(access?.members ?? []).map(m=>[esc(m.email),role[m.role],m.role==='owner'?'':btn('Retirar acceso','revoke',m.id)]))+
    '</section><section class="panel"><h2>Invitaciones pendientes</h2>'+
    ((access?.invites ?? []).length ? table(['Correo','Permiso','Caduca','Acciones'],access.invites.map(i=>[esc(i.email),role[i.role],esc(new Date(i.expires).toLocaleDateString('es-ES')),btn('Anular enlace','revoke',i.email,'invite')])) : empty('No hay invitaciones pendientes.'))+'</section>';
}
function settings() {
  return '<div class="toolbar"><h1>Ajustes</h1></div><section class="panel"><h2>Apariencia</h2>'+
    '<p class="sub">'+(session.preview?'Puedes probar los cinco temas en esta vista.':'Tu tema es personal. Los cuatro temas adicionales pertenecen al plan Pro.')+'</p>'+
    '<div class="theme-grid">'+themes.map(theme=>{
      const enabled=session.availableThemes?.includes(theme.id);
      const chosen=session.theme===theme.id;
      return '<button type="button" class="theme-option" data-action="theme" data-id="'+theme.id+'" aria-pressed="'+chosen+'"'+(enabled?'':' disabled')+'>'+
        '<span class="swatches" data-palette="'+theme.id+'" aria-hidden="true"><i></i><i></i><i></i><i></i></span>'+
        '<strong>'+esc(theme.name)+'</strong><small>'+(chosen?'Activo · ':'')+(theme.pro?'Pro':'Gratuito')+'</small></button>';
    }).join('')+'</div></section><section class="panel"><h2>Tu cuenta</h2>'+
    '<p>'+esc(session.preview?'Sesión de prueba':session.email)+(current?' · '+role[current.role]:'')+'</p>'+
    '<p>Plan '+(session.plan==='pro'?'Pro':'Gratis')+(session.preview?' · Previsualización Pro habilitada':'')+'</p>'+
    (session.mail&&!session.emailVerified?'<p><a href="/cuenta?modo=verify">Verificar correo para recuperar la cuenta</a></p>':'')+
    '<div class="actions">'+btn('Nueva boda','new','','wedding')+
    (current?.role==='owner'?btn('Gestionar accesos','tab','Accesos'):'')+
    btn('Cerrar sesión','logout')+'</div></section>';
}
const pages = {'Inicio':dashboard,'Checklist':checklist,'Agenda':agenda,'Mesas':()=>'<div id="room-editor"></div>','Proveedores':suppliers,'Comparar':suppliers,'Explorar':()=>'<h1>Explorar proveedores</h1><div id="community-catalog"></div>','Presupuesto':budgetPage,'Invitados':guests,'Invitaciones':()=>'<h1>Invitaciones</h1><div id="invitation-editor"></div>','Ajustes':settings,'Accesos':accessPage};
const subpages = {'Organización':[['Checklist','Tareas'],['Agenda','Agenda y cronología'],['Mesas','Planos y mesas']], 'Proveedores':[['Explorar','Explorar'],['Proveedores','Mis opciones'],['Comparar','Comparar'],['Presupuesto','Presupuesto']], 'Invitados':[['Invitados','Lista de invitados'],['Invitaciones','Invitaciones y respuestas']], 'Ajustes':[['Ajustes','Preferencias'],['Accesos','Accesos']]};
const navPaths={
  Inicio:'M3 11l9-8 9 8M5 10v10h14V10m-10 10v-6h6v6',
  Organización:'M4 6h16v15H4zM8 3v6m8-6v6M4 10h16m-12 5h3m2 0h3',
  Proveedores:'M4 10v10h16V10M3 10l2-6h14l2 6c-2 2-4 2-6 0-2 2-4 2-6 0-2 2-4 2-6 0m6 10v-5h6v5',
  Invitados:'M8 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm8-1a3 3 0 1 0-2-5m-12 13v-2c0-3 3-4 6-4s6 1 6 4v2m3 0v-2c0-1-.4-2-1-3 3 0 5 1 5 3v2',
  Ajustes:'M12 3v4m0 10v4M3 12h4m10 0h4M6 6l3 3m6 6 3 3M6 18l3-3m6-6 3-3M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z'
};
const navIcon=name=>'<svg viewBox="0 0 24 24" aria-hidden="true" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="'+navPaths[name]+'"/></svg>';
function renderNav(parent) {
  if (!current) return '';
  return '<nav class="main-nav" aria-label="Navegación principal">'+sections.map(([name,target])=>
    '<button type="button" data-action="tab" data-id="'+target+'"'+(parent===name?' aria-current="page"':'')+
    '><span class="nav-icon" aria-hidden="true">'+navIcon(name)+'</span><span>'+name+'</span></button>').join('')+'</nav>';
}
function desktopNav(parent){
  if(!current) return '';
  const ordered=['Inicio','Organización','Proveedores','Invitados','Ajustes'];
  return '<nav class="editorial-sidebar-nav" aria-label="Navegación del cuaderno">'+ordered.map(name=>{
    const target=sections.find(section=>section[0]===name)[1];
    const trail=(subpages[name]??[]).filter(([key])=>key!=='Accesos'||current.role==='owner');
    return '<div class="sidebar-group"><button type="button" data-action="tab" data-id="'+target+'"'+(parent===name?' aria-current="page"':'')+'>'+navIcon(name)+
      '<span>'+name+'</span>'+(trail.length?'<span class="sidebar-chevron" aria-hidden="true">⌄</span>':'')+'</button>'+
      (parent===name&&trail.length?'<div class="sidebar-trail">'+trail.map(([key,label])=>btn(label,'tab',key).replace('type="button"','type="button"'+(key===tab?' aria-current="page"':''))).join('')+'</div>':'')+'</div>';
  }).join('')+'</nav>';
}
function sidebarProgress(){
  if(!current) return '';
  const result=planningSummary(list('task'),list('supplier'),current.wedding.requiredServices);
  const days=daysUntil(current.wedding.date,calendarDay());
  return '<section class="sidebar-progress"><h2>Progreso general</h2>'+
    (result.percent==null?'<p>Sin tareas ni decisiones</p>':'<strong>'+result.percent+' %</strong><progress max="100" value="'+result.percent+'" aria-label="Progreso general"></progress>')+
    '<p>'+(days==null?'Fecha por decidir':days===0?'Hoy es la boda':days>0?'Boda en '+days+' días':'Boda celebrada')+'</p></section>';
}
function renderSubnav(parent) {
  if (!current || !subpages[parent]) return '';
  const items = subpages[parent].filter(([key])=>key!=='Accesos'||current.role==='owner');
  if (items.length<2) return '';
  return '<nav class="subnav" aria-label="Secciones de '+parent+'">'+items.map(([key,label])=>
    btn(label,'tab',key).replace('type="button"','type="button"'+(key===tab?' aria-current="page"':''))).join('')+'</nav>';
}
function render() {
  document.documentElement.dataset.theme=session?.email ? session.theme??defaultTheme : defaultTheme;
  document.querySelector('meta[name="theme-color"]').content=getComputedStyle(document.documentElement).getPropertyValue('--wash').trim();
  if (!session?.email) return auth();
  const invite = inviteToken ? '<section class="demo">Hay una invitación para esta cuenta. '+btn('Aceptar invitación','accept')+' '+btn('Descartar','discard')+'</section>' : '';
  const parent = sectionOf[tab] ?? tab;
  root.innerHTML = '<div class="shell'+(current?' has-nav':'')+' '+(tab==='Mesas'?'floor-page ':'')+(sectionOf[tab]==='Organización'?'organization-page':'')+'"><header class="topbar"><div class="topbar-inner">'+
    '<div class="sidebar-brand"><button class="wordmark" type="button" data-action="tab" data-id="Inicio">Nuestra boda</button>'+
    (current?'<p class="sidebar-couple">'+esc(current.wedding.name)+'</p><p class="sidebar-date">'+date(current.wedding.date)+'</p>'+(current.wedding.demo?'<p class="sidebar-sample">Ejemplo ficticio</p>':''):'')+
    '<img src="/pazo.webp" alt="" class="brand-house"></div>'+
    (weddings.length>1 ? select('wedding','Boda activa',weddings.map(w=>[w.id,w.name]),current?.wedding.id):'')+
    renderNav(parent)+desktopNav(parent)+sidebarProgress()+(current?'':btn('Ajustes','tab','Ajustes'))+'</div></header>'+
    '<main id="main" tabindex="-1">'+invite+(current?.wedding.demo?'<p class="demo sample-mark">Boda de ejemplo · todos los datos son ficticios</p>':'')+
    renderSubnav(parent)+(current || tab==='Ajustes' ? pages[tab]() :
      '<section class="hero"><div class="cover-copy"><h1>Empieza tu cuaderno</h1><p>Organiza la boda desde un espacio que puedes compartir con tu pareja.</p><div class="actions">'+btn('Crear boda','new','','wedding',true)+btn('Explorar datos de ejemplo','demo')+'</div></div></section>')+'</main></div>';
  const activityPanel=root.querySelector('.recent-activity');
  if(activityPanel) activityPanel.open=matchMedia('(min-width:950px)').matches;
  if(current&&tab==='Invitados') guestGrid({current,esc,api,base:base(),flash,writable:writable()});
  if(current&&tab==='Explorar') bindCatalog({current,api,base:base(),flash,esc,writable:writable(),load,prefill:catalogDraft,canModerate:session.canModerate}).catch(error=>flash(error.message));
  if(current&&tab==='Mesas') bindRoom({current,api,base:base(),flash,esc,writable:writable()}).catch(error=>flash(error.message));
  if(current&&tab==='Invitaciones') bindInvitations({current,api,base:base(),flash,writable:writable(),canPublish:current.role==='owner',pro:session.features?.premiumInvitations,load});
}
const numeric = ['limit','headcount','fixed','per','minimum','extras','vat','deposit','contract','capacity','amount'];
function formField(kind,key,label,value) {
  const item = '<label><span class="field-legend">'+esc(label)+'</span>';
  if(['phase','eventType','category'].includes(key)) return optionPicker(key,label,value,current.editorOptions,esc);
  if(key==='content') return fileControl('name="content" required','Adjuntar archivo');
  const defaults = {state:states,rsvp,external:['Desconocido','Sí','No'],
    contactStage:['','Pendiente','Contactado','Respuesta'],negotiationStage:['','Pendiente','Comparando','Oferta recibida'],
    bookingStage:['','Sin decisión','Reservado','Contratado','Descartado'],paymentStage:['','Pendiente','Anticipo','Pagado']};

  if (key==='catalogId') return '<input type="hidden" name="catalogId" value="'+esc(value)+'">';
  if (key==='done'||key==='fromRsvp') return item+'<input type="checkbox" name="'+key+'"'+(value?' checked':'')+'></label>';
  if (key==='choices') return supplierGroups().map(cat=>formField(kind,'choice:'+cat,serviceLabel(cat),value?.[cat])).join('');
  if (key.startsWith('choice:') || key==='supplier' || defaults[key]) {
    const entries = key.startsWith('choice:') ? [['','Sin alternativa'],...list('supplier').filter(s=>serviceKey(s)===key.slice(7) && (supplierState(s)!=='Descartado'||s.id===value)).map(s=>[s.id,s.name])] :
      key==='supplier' ? [['','Selecciona proveedor'],...list('supplier').map(s=>[s.id,s.name])] : pairs(defaults[key]);
    return item+'<select name="'+esc(key)+'"'+(key==='supplier'?' required':'')+'>'+options(entries,value)+'</select></label>';
  }
  if(key==='includes'){
    const included=new Set((value??'').split(/\n|;/).map(name=>name.trim()).filter(Boolean));
    const available=[...new Set([...supplierCategories(),...supplierGroups(),...included])].sort((a,b)=>serviceLabel(a).localeCompare(serviceLabel(b),'es'));
    return '<details class="included-services"><summary>Servicios incluidos en la oferta</summary><div class="service-options">'+available.map(key=>'<label><input type="checkbox" name="includedService" value="'+esc(key)+'"'+(included.has(key)?' checked':'')+'>'+esc(serviceLabel(key))+'</label>').join('')+'</div></details>';
  }
  if (['notes','conditions'].includes(key)) return item+'<textarea name="'+key+'" maxlength="4000" placeholder="'+esc(label)+'">'+esc(value)+'</textarea></label>';
  const type = key==='content'?'file':numeric.includes(key)?'number':['date','deadline'].includes(key)?'date':key==='time'?'time':'text';
  const required = key==='name'||key==='amount'||key==='content'||key==='date'&&['event','payment'].includes(kind);
  const control='<input name="'+key+'" type="'+type+'" value="'+esc(value)+'" placeholder="'+esc(label)+'"'+(required?' required':'')+
    (type==='number'?' min="0" step="'+(['headcount','capacity'].includes(key)?'1':'0.01')+'"':type==='text'?' maxlength="'+(key==='name'?160:4000)+'"':'')+'>';
  if(type==='date'){
    const inputId='edit-date-'+key;
    return '<div><label class="field-legend" for="'+inputId+'">'+esc(label)+'</label>'+calendarControl(control.replace('<input ','<input id="'+inputId+'" '),esc(label.toLocaleLowerCase('es')))+'</div>';
  }
  return item+control+'</label>';
}
function open(title,html,mode,kind='',id='') {
  dialog.dataset.kind=kind;
  presentDialog(dialog,{id:'editor-title',text:esc(title)},html,
    btn('Cancelar','close')+'<button class="primary">'+(mode==='delete'||mode==='revoke'?'Confirmar':mode==='invite'?'Generar enlace':'Guardar')+'</button>',
    'id="edit-form" data-mode="'+mode+'" data-kind="'+kind+'" data-id="'+esc(id)+'"');
}
bindOptionPickers(dialog,{esc,getOptions:()=>current.editorOptions,async save(input){
  const result=await api(base()+'/editor-options','POST',input);
  current.editorOptions=result.options;
  if(input.action==='delete'){
    for(const item of current.records) if(item[input.key]===input.id) item[input.key]=input.replacement;
  }
  return result;
}});
const coverUrl=id=>id?base()+'/invitation-media/'+encodeURIComponent(id):'/editorial.webp';
function gallery(selection){
  const wedding=current.wedding;
  const entries=[{id:'',name:'Fotografía predeterminada'},...(current.coverGallery??[]).filter(photo=>!photo.supplier||photo.id===current.cover?.venueId||photo.id===selection).map(photo=>({...photo,name:photo.supplier?'Fotografía del espacio':'Fotografía personal'}))];
  if(wedding.coverId&&!entries.some(photo=>photo.id===wedding.coverId)) entries.push({id:wedding.coverId,name:'Fotografía actual'});
  const manage=current.role==='owner';
  return '<div class="cover-gallery">'+entries.map(photo=>'<div class="cover-thumb"><button type="button" data-select-cover="'+esc(photo.id)+'" aria-label="'+esc(photo.name)+'" aria-pressed="'+(photo.id===selection)+'"><img alt="" src="'+esc(coverUrl(photo.id))+'"></button>'+
    (photo.id&&!photo.supplier&&manage?'<button type="button" class="cover-remove" data-remove-cover="'+esc(photo.id)+'" aria-label="Eliminar fotografía personal">×</button>':'')+'</div>').join('')+
    (manage?fileControl('data-cover-upload aria-label="Añadir fotografía" accept="image/jpeg,image/png,image/webp"','<span aria-hidden="true">＋</span><span class="sr-only">Añadir fotografía</span>','add-cover'):'')+'</div>';
}
function showGallery(form,selection){
  form.elements.coverId.value=selection;
  form.querySelector('[data-gallery]').innerHTML=gallery(selection);
}
async function addCover(file,supplier=''){
  const media=await uploadPrivatePhoto(base(),file);
  try{
    current.coverGallery=await api(base()+'/cover-gallery','POST',{media,supplier,authorized:!!supplier});
    return media;
  }catch(error){await api(base()+'/private-media/'+media,'DELETE').catch(()=>{});throw error;}
}
function edit(kind,id,seed='') {
  const item = kind==='wedding' && id ? current.wedding : list(kind).find(r=>r.id===id) ?? {supplier:seed,category:category||'Pazo',state:'Pendiente',rsvp:'Pendiente'};
  const field=key=>formField(kind,key,fields[kind][key],item[key]);
  const row=(...keys)=>'<div class="modal-row">'+keys.map(field).join('')+'</div>';
  let html='<div class="form-grid">'+Object.entries(fields[kind]).filter(([key])=>!(kind==='file'&&key==='name')&&key!=='coverId').map(([key])=>field(key)).join('')+'</div>';
  if(kind==='task') html='<div class="compact-modal">'+row('name')+row('phase','category')+row('date')+row('notes')+'</div>';
  if(kind==='event') html='<div class="compact-modal">'+row('name')+row('eventType')+row('date','time')+
    '<label><span class="field-legend">Lugar</span><input name="place" placeholder="Municipio o dirección" list="event-places" autocomplete="off" value="'+esc(item.place)+'"></label><datalist id="event-places"></datalist>'+row('notes')+'</div>';
  if(kind==='wedding'){
    const selection=current?.cover?.id??item.coverId??'';
    html='<div class="compact-modal">'+row('name')+row('place','date')+row('limit','headcount')+
      (id?'<fieldset class="cover-field"><legend>Fotografías de portada</legend><input type="hidden" name="coverId" value="'+esc(selection)+'"><input type="hidden" name="coverManual" value=""><div data-gallery>'+gallery(selection)+'</div></fieldset>':'')+'</div>';
  }
  open((id?'Editar ':'Añadir ')+labels[kind].toLowerCase(),html,'save',kind,id);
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
    await api('/api/'+mode,'POST',values);
    session = await api('/api/session');
    if (mode==='setup' || setupToken) {setupToken=undefined;history.replaceState(null,'','/');}
    return load();
  }
  if (mode==='invite') {
    const {link} = await api(base()+'/access','POST',values);
    access = await api(base()+'/access');
    render();
    presentDialog(dialog,{id:'editor-title',text:'Enlace privado de invitación'},'<p>Compártelo con la persona invitada. Caduca en siete días y se usa una sola vez.</p><label>Enlace<input id="invitation-link" readonly value="'+esc(link)+'"></label>',btn('Cerrar','close')+btn('Copiar enlace','copy'));
    return;
  }
  if(mode==='required-services'){
    await api(base()+'/wedding-preferences','PUT',{requiredServices:new FormData(form).getAll('service')});
    dialog.close();await load();return;
  }
  if(mode==='venue-photo'){
    if(!values.authorized) throw Error('Confirma que tienes permiso para utilizar esta imagen.');
    await addCover(values.photo,id);dialog.close();await load();flash('Fotografía del espacio guardada.');return;
  }
  if(mode==='supplier-commit'){
    const item=list('supplier').find(supplier=>supplier.id===id);
    await api(base()+'/supplier/'+id,'PUT',{...item,state:values.nextStage,bookingStage:'',paymentStage:'',contract:Number(values.contract)});
    dialog.close();await load();return;
  }
  if (mode==='delete') await api(base()+'/'+kind+'/'+id,'DELETE');
  else if (mode==='revoke') await api(base()+'/access/'+(kind==='invite'?'invite':id),'DELETE',kind==='invite'?{email:id}:{});
  else {
    for (const key of numeric) if (key in values) values[key] = values[key]==='' ? null : Number(values[key]);
    if (kind==='task'){

      values.done=list('task').find(item=>item.id===id)?.done??false;
    }

    if (kind==='supplier') values.includes=new FormData(form).getAll('includedService').join('\n');
    if (kind==='scenario') values.choices = Object.fromEntries(Object.entries(values).filter(([key,value])=>key.startsWith('choice:') && value).map(([key,value])=>[key.slice(7),value]));
    if (kind==='file') {
      values.name = values.content.name;
      values.content = await readFile(values.content);
    }
    if (kind==='wedding') {
      if(id&&values.coverManual==='yes') values.coverManual=true;
      else {delete values.coverId;delete values.coverManual;}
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
  if (action==='preview') {
    session=await api('/api/preview','POST',lanKey?{key:lanKey}:{});
    return load();
  }
  if (action==='theme') {
    Object.assign(session,await api('/api/preferences','PUT',{theme:id}));
    render();
    document.querySelector('[data-action="theme"][aria-pressed="true"]')?.focus();
    flash('Tema aplicado: '+themeName(id));
    return;
  }
  if (action==='auth') return auth(id);
  if (action==='clear-setup') {setupToken=undefined;return setup();}
  if(action==='share-quote'){
    catalogDraft=list('supplier').find(item=>item.id===id);
    tab='Explorar';render();return;
  }
  if (action==='tab') {
    catalogDraft=null;
    tab=id;
    if (tab==='Accesos') access=await api(base()+'/access');
    render(); document.querySelector('#main').focus(); return;
  }
  if(action==='required-services'){
    const services=[...new Set([...supplierCategories(),...supplierGroups(),...(current.wedding.requiredServices??'').split(/\n|;/).map(value=>value.trim()).filter(Boolean)])];
    const active=new Set((current.wedding.requiredServices??'').split(/\n|;/).map(value=>value.trim()));
    return open('Servicios necesarios','<div class="service-options">'+services.sort((a,b)=>serviceLabel(a).localeCompare(serviceLabel(b),'es')).map(key=>'<label><input type="checkbox" name="service" value="'+esc(key)+'"'+(active.has(key)?' checked':'')+'>'+esc(serviceLabel(key))+'</label>').join('')+'</div>','required-services');
  }
  if(action==='venue-photo'){
    const photos=current.coverGallery.filter(photo=>photo.supplier===id);
    return open('Fotografía del espacio',fileControl('name="photo" required accept="image/jpeg,image/png,image/webp"','Elegir fotografía')+
      '<label class="inline-check"><input type="checkbox" name="authorized" required> Tengo permiso para usar esta fotografía</label>'+
      (photos.length?'<div class="cover-gallery">'+photos.map(photo=>'<div class="cover-thumb"><img src="'+esc(coverUrl(photo.id))+'" alt="Fotografía del espacio"><button type="button" data-remove-cover="'+esc(photo.id)+'" class="cover-remove" aria-label="Retirar fotografía del espacio">×</button></div>').join('')+'</div>':''),
      'venue-photo','supplier',id);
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
dialog.addEventListener('click',async event=>{
  const button=event.target.closest('[data-select-cover],[data-remove-cover]'),form=button?.form;
  if(!form) return;
  if(button.hasAttribute('data-select-cover')){
    form.elements.coverManual.value='yes';
    const selection=button.dataset.selectCover;
    showGallery(form,selection);
    [...form.querySelectorAll('[data-select-cover]')].find(item=>item.dataset.selectCover===selection)?.focus();
    return;
  }
  if(!await confirmAction(form.dataset.mode==='venue-photo'?'¿Retirar esta fotografía del espacio?':'¿Eliminar esta fotografía personal?')) return;
  try{
    const id=button.dataset.removeCover;
    current.coverGallery=await api(base()+'/cover-gallery/'+id,'DELETE');
    if(current.wedding.coverId===id) current.wedding.coverId='';
    if(current.cover.id===id||current.cover.venueId===id){
      const updated=await api(base());
      current.cover=updated.cover;
      if(form.dataset.mode!=='venue-photo') render();
    }
    if(form.dataset.mode==='venue-photo'){button.closest('.cover-thumb').remove();return;}
    showGallery(form,form.elements.coverId.value===id?'':form.elements.coverId.value);
  }catch(error){form.querySelector('.error').textContent=error.message;}
});
let postalPlaces;
document.addEventListener('input',async event=>{
  if(event.target.name!=='place'||event.target.list?.id!=='event-places') return;
  const input=event.target, normalize=value=>value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
  const term=normalize(input.value.trim());
  if(term.length<2){input.list.replaceChildren();return;}
  try{
    postalPlaces??=fetch('/places.json').then(response=>response.json()).then(rows=>rows.map(([name,province,zip])=>{
      const label=[name,province,'España',zip].filter(Boolean).join(' · ');return {label,key:normalize(label)};
    }));
    const rows=await postalPlaces;
    if(!input.isConnected||term!==normalize(input.value.trim())) return;
    input.list.replaceChildren(...rows.filter(row=>row.key.startsWith(term)||row.key.endsWith(' '+term)).slice(0,12).map(row=>new Option(row.label,row.label)));
  }catch{postalPlaces=undefined;}
});
document.addEventListener('toggle',event=>{
  const phase=event.target.dataset?.phase;
  if(phase) event.target.open?collapsedPhases.delete(phase):collapsedPhases.add(phase);
},true);
document.addEventListener('change',async event=>{
  const {id,value,dataset}=event.target;
  try {
    if(event.target.matches('[data-cover-upload]')&&event.target.files[0]){
      const form=event.target.form;
      event.target.disabled=true;
      try{
        const selected=await addCover(event.target.files[0]);
        if(form.isConnected){form.elements.coverManual.value='yes';showGallery(form,selected);}
      }catch(error){form.querySelector('.error').textContent=error.message;}
      finally{event.target.disabled=false;}
    }
    if(id==='attendance-basis'){
      await api(base()+'/wedding-preferences','PUT',{fromRsvp:value==='confirmed'});
      await load();focusFilter('attendance-basis');
    }
    if(dataset.taskCheck){
      const task=list('task').find(item=>item.id===dataset.taskCheck);
      await api(base()+'/task/'+task.id,'PUT',{...task,done:event.target.checked});await load();
    }
    if(dataset.supplierStage){
      const item=list('supplier').find(supplier=>supplier.id===dataset.supplierStage);
      if(['Reservado','Contratado','Pagado'].includes(value)&&item.contract==null){
        open(value+' · '+item.name,'<label>Importe contratado con IVA (€)<input name="contract" type="number" required min="0" step="0.01"></label><input type="hidden" name="nextStage" value="'+esc(value)+'">','supplier-commit','supplier',item.id);
        event.target.value=supplierState(item);
      }else{
        await api(base()+'/supplier/'+item.id,'PUT',{...item,state:value,bookingStage:'',paymentStage:''});await load();
      }
    }
    if(id==='timelineFilter'){timelineFilter=value;render();focusFilter(id);}
    if(id==='timelineOrder'){timelineOrder=value;render();focusFilter(id);}
    if(id==='timelineGroup'){timelineGroup=value;render();focusFilter(id);}
    if (id==='wedding') {tab='Inicio';category='';scenario='';reference='';simulation=null;await load(value);}
    if (id==='reference') {reference=value;render();focusFilter('reference');}
    if (id==='simulation') {simulation=value===''?null:Math.max(0,Math.min(100000,Math.trunc(Number(value))));render();document.querySelector('#simulation')?.focus();}
    if (id==='scenario') {scenario=value;simulation=null;render();focusFilter('scenario');}
    if (id==='category') {category=value;render();focusFilter('category');}
  } catch(error) {flash(error.message);}
});
try {
  if (/^\/rsvp\/*$/.test(location.pathname)) await publicRsvp(root,api);
  else if (/^\/cuenta\/*$/.test(location.pathname)) accountPage(root,api,esc);
  else if (/^\/catalogo\/*$/.test(location.pathname)) await publicCatalog(root,api,esc);
  else {
    session=await api('/api/session');
    if (session.email) await load(); else render();
  }
} catch(error) {root.innerHTML='<main id="main"><h1>Cuaderno de boda</h1><p class="error">'+esc(error.message)+'</p><a href="/">Reintentar</a></main>';}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(()=>{});
