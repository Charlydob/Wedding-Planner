import {categories, phases, states, committedStates, rsvp, fields, quote, budget, serviceKey, supplierState, venueWarnings} from './model.js';
import {themes, defaultTheme} from './themes.js';
import {guestGrid} from './guest-grid.js';
import {bindInvitations,publicRsvp} from './invitation.js';
import {bindRoom,weddingAttendance} from './room.js';
import {accountPage} from './account.js';
import {bindCatalog,publicCatalog} from './catalog.js';
import {calendarDay, daysUntil, planningSummary} from './dashboard.js';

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
const supplierCategories = () => [...new Set([...categories,...list('supplier').map(s=>s.category)])];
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
  const photo=wedding.coverId?base()+'/invitation-media/'+esc(wedding.coverId):'/editorial.webp';
  return '<section class="hero cover"><div class="cover-copy"><p class="kicker">'+esc([wedding.place,wedding.date?date(wedding.date):null].filter(Boolean).join(' · ')||'Mi boda')+'</p><h1>'+esc(wedding.name)+'</h1><p class="countdown">'+daysLabel+'</p></div>'+
    '<img class="cover-photo" src="'+photo+'" alt="" width="960" height="640" fetchpriority="high">'+(writable()?btn('✎','edit','','wedding').replace('type="button"','type="button" class="cover-edit" aria-label="Editar boda"'):'')+'</section>'+
    '<div class="dashboard-overview">'+
    panel('Planificación','<div class="stat">'+(summary.percent==null?'—':summary.percent+' %')+'</div>'+progress('Tareas',summary.complete,list('task').length)+progress('Servicios contratados',summary.contracted.length,summary.decisions.length),'Checklist')+
    panel('Presupuesto','<div class="stat">'+euro(limit)+'</div><p class="sub">Presupuesto máximo</p><p>Estimado <strong>'+euro(data.estimated)+'</strong></p>'+
    (limit>0?'<progress aria-label="Utilización del presupuesto" max="'+limit+'" value="'+Math.min(limit,Math.max(data.estimated,limit-data.margin))+'"></progress>':'')+
    '<dl class="budget-lines"><dt>Pagado</dt><dd>'+euro(data.paid)+'</dd><dt>Comprometido pendiente</dt><dd>'+euro(data.pending)+'</dd><dt>Margen</dt><dd>'+euro(data.margin)+'</dd></dl>'+
    (data.missing?'<p class="sub">Estimación parcial · '+data.missing+' sin precio</p>':''),'Presupuesto')+
    panel('Invitados','<div class="stat">'+totalPeople+'</div><p class="sub">Personas invitadas · '+guests.length+' invitaciones</p>'+
      '<dl class="guest-totals"><div><dt>Confirmados</dt><dd>'+confirmed+'</dd></div><div><dt>Pendientes</dt><dd>'+pending+'</dd></div></dl><small>'+(totalPeople-confirmed-pending)+' no asisten</small>','Invitados')+
    '</div><div class="dashboard-detail">'+
    panel('Próximos pasos',rows.length?'<ul class="editorial-list">'+rows.map(item=>'<li><div>'+rowLink(item)+'<small>'+item.type+'</small></div><span>'+date(item.date)+'</span></li>').join('')+'</ul>':empty('Sin próximos pasos.'),'Agenda')+
    panel('Por contratar','<ul class="editorial-list">'+summary.pending.map(key=>{
      const provider=providers.filter(item=>serviceKey(item)===key).sort((a,b)=>states.indexOf(supplierState(b))-states.indexOf(supplierState(a)))[0];
      return '<li><div><strong>'+esc(provider?.name??key)+'</strong><small>'+esc(key)+'</small></div>'+
        (provider&&writable()?'<select aria-label="Estado de '+esc(provider.name)+'" data-supplier-stage="'+esc(provider.id)+'">'+options(pairs(states),supplierState(provider))+'</select>':'')+'</li>';
    }).join('')+'</ul>','Proveedores')+
    '<details class="card story recent-activity"><summary>Actividad reciente</summary><ul class="editorial-list">'+(activity??[]).slice(0,6).map(item=>'<li><div><strong>'+esc(item.name)+'</strong><small>'+esc(item.response??item.operation)+'</small></div><span>'+shortDateTime.format(new Date(item.created.replace(' ','T')+'Z'))+'</span></li>').join('')+'</ul></details>'+
    '<section class="card story"><h2>Avance por categoría</h2>'+[...new Set([...summary.decisions.map(key=>key.split(' / ')[0]),...list('task').map(task=>task.category)])].sort((a,b)=>a.localeCompare(b,'es')).map(cat=>{
      const matches=key=>key===cat||key.startsWith(cat+' / ');
      const tasks=list('task').filter(task=>task.category===cat);
      return '<details><summary>'+esc(cat)+'</summary>'+progress('Contratación',summary.contracted.filter(matches).length,summary.decisions.filter(matches).length)+progress('Tareas',tasks.filter(task=>task.done).length,tasks.length)+'</details>';
    }).join('')+'</section></div>';
}

const itemActions = (item,extra='') => '<div class="actions">'+extra+(writable()?(item.kind !== 'file'?btn('Editar','edit',item.id,item.kind):'')+btn('Eliminar','delete',item.id,item.kind):'')+'</div>';
const add = (kind,label='Añadir '+labels[kind].toLowerCase(),id='') => writable()?btn(label,'new',id,kind,true):'';
const collapsedPhases=new Set();
function checklist() {
  return '<div class="toolbar"><h1>Tareas</h1>'+add('task')+'</div><div class="checklist-grid">'+phases.map(phase=>{
    const items=list('task').filter(t=>t.phase===phase).sort((a,b)=>Number(a.done)-Number(b.done)||(a.date??'9999').localeCompare(b.date??'9999'));
    return '<details class="check-phase" data-phase="'+esc(phase)+'"'+(collapsedPhases.has(phase)?'':' open')+'><summary>'+esc(phase)+' <small>'+items.filter(t=>t.done).length+'/'+items.length+'</small></summary>'+
      (items.length?items.map(t=>'<div class="task-line"><input type="checkbox" aria-label="Completar '+esc(t.name)+'" data-task-check="'+esc(t.id)+'"'+(t.done?' checked':'')+(writable()?'':' disabled')+'><div><strong>'+esc(t.name)+'</strong><small>'+esc(t.category)+(t.date?' · '+date(t.date):'')+'</small></div>'+rowMenu(t)+'</div>').join(''):empty('Sin tareas.'))+'</details>';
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
    select('category','Categoría',[['','Todas'],...pairs(supplierCategories())],category)+
    (items.length ? (comparing?'<section class="panel"><h2>Comparar ofertas</h2>'+select('reference','Proveedor de referencia',[['','Sin referencia'],...items.map(s=>[s.id,s.name])],reference)+
      '<p class="sub">Usa una referencia dentro del mismo servicio para ver la diferencia.</p>'+'<p class="sub">'+(guests===null?'Asistentes sin definir.':'Importes con IVA para '+guests+' invitados.')+' Un guion indica que falta un dato de precio.</p>'+
      table(['Proveedor','Servicio','Estado','Total',...(baseline?['Diferencia']:[]),'Capacidad','Catering externo','Disponibilidad'],items.map(s=>{
        const cost=quote(s,guests);
        const delta=referenceCost!=null&&cost!=null&&serviceKey(s)===serviceKey(baseline)?cost-referenceCost:null;
        return [esc(s.name),esc(serviceKey(s)),esc(supplierState(s)),euro(cost),...(baseline?[(delta>0?'+':'')+euro(delta)]:[]),esc(s.capacity ?? '—'),esc(s.external ?? '—'),esc(s.availability ?? '—')];
      }))+'</section>':
      '<div class="grid">'+items.map(s=>'<article class="card"><span class="tag">'+esc(supplierState(s))+'</span><h2>'+esc(s.name)+'</h2><p class="sub">'+esc(s.category)+'</p>'+
        Object.entries(fields.supplier).filter(([key])=>!['name','state','category','catalogId'].includes(key) && s[key]!=null).map(([key,label])=>'<p><strong>'+esc(label)+'</strong> · '+esc(key==='deadline'?date(s[key]):s[key])+'</p>').join('')+
        files.filter(f=>f.supplier===s.id).map(f=>'<div><a href="'+base()+'/file/'+f.id+'" download>'+esc(f.name)+'</a>'+itemActions(f)+'</div>').join('')+
        itemActions(s,add('file','Adjuntar archivo',s.id)+(s.catalogId&&writable()?btn('Compartir presupuesto','share-quote',s.id):''))+'</article>').join('')+'</div>') : empty('Todavía no hay proveedores en esta categoría.'));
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
      '<label>Importar CSV<input name="csv" type="file" accept=".csv,.tsv,text/csv,text/plain"></label><button type="button" data-retry>Reintentar guardado</button>'+
      '<details><summary>Configurar columnas</summary><div class="column-editor"></div><button type="button" data-add-column>Añadir columna</button> <button type="button" data-save-columns>Guardar columnas</button></details></div>':'')+
      '<button type="button" data-export>Exportar CSV</button><div class="guest-rows table" tabindex="0" aria-label="Tabla de invitados"></div></section>';
}
let timelineFilter='',timelineOrder='date',timelineGroup='no';
function agenda(){
  const rows=timelineRows().filter(row=>!timelineFilter||row.type===timelineFilter).sort((a,b)=>timelineOrder==='name'?a.name.localeCompare(b.name,'es'):(a.date??'9999').localeCompare(b.date??'9999')||(a.time??'').localeCompare(b.time??''));
  const groups=timelineGroup==='yes'?Map.groupBy(rows,row=>row.place||'Sin ubicación'):new Map([['',rows]]);
  return '<div class="toolbar"><h1>Cronología</h1>'+add('event')+'</div><div class="timeline-controls">'+select('timelineFilter','Tipo',[['','Todos'],...pairs(['Tarea','Evento','Cita','Visita','Proveedor','Boda'])],timelineFilter)+
    select('timelineOrder','Orden',[['date','Fecha'],['name','Nombre']],timelineOrder)+select('timelineGroup','Agrupar por lugar',[['no','No'],['yes','Sí']],timelineGroup)+'</div>'+
    (rows.length?[...groups].map(([label,items])=>'<section class="panel">'+(label?'<h2>'+esc(label)+'</h2>':'')+'<ul class="editorial-list">'+items.map(item=>'<li><div>'+rowLink(item)+'<small>'+esc([item.type,item.time,item.place].filter(Boolean).join(' · '))+'</small></div><time>'+date(item.date)+'</time>'+rowMenu(item)+'</li>').join('')+'</ul></section>').join(''):empty('Sin actividades para mostrar.'));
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
const subpages = {'Organización':[['Checklist','Tareas'],['Agenda','Agenda y cronología'],['Mesas','Plano y mesas']], 'Proveedores':[['Explorar','Explorar'],['Proveedores','Mis opciones'],['Comparar','Comparar'],['Presupuesto','Presupuesto']], 'Invitados':[['Invitados','Lista de invitados'],['Invitaciones','Invitaciones y respuestas']], 'Ajustes':[['Ajustes','Preferencias'],['Accesos','Accesos']]};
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
  root.innerHTML = '<div class="shell'+(current?' has-nav':'')+' '+(tab==='Mesas'?'floor-page':'')+'"><header class="topbar"><div class="topbar-inner">'+
    '<div class="sidebar-brand"><img src="/botanical.webp" alt="" class="brand-leaf"><button class="wordmark" type="button" data-action="tab" data-id="Inicio">Nuestra Boda <span aria-hidden="true">♡</span></button>'+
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
  const item = '<label>'+esc(label);
  const defaults = {eventType:['Evento','Cita','Visita'],category:supplierCategories(),state:states,phase:phases,rsvp,external:['Desconocido','Sí','No'],
    contactStage:['','Pendiente','Contactado','Respuesta'],negotiationStage:['','Pendiente','Comparando','Oferta recibida'],
    bookingStage:['','Sin decisión','Reservado','Contratado','Descartado'],paymentStage:['','Pendiente','Anticipo','Pagado']};
  if (key==='category'&&kind==='supplier') return item+'<input name="category" list="supplier-categories" required value="'+esc(value)+'"><datalist id="supplier-categories">'+options(pairs(supplierCategories()))+'</datalist></label>';
  if (key==='catalogId') return '<input type="hidden" name="catalogId" value="'+esc(value)+'">';
  if (key==='done'||key==='fromRsvp') return item+'<input type="checkbox" name="'+key+'"'+(value?' checked':'')+'></label>';
  if (key==='choices') return supplierGroups().map(cat=>formField(kind,'choice:'+cat,cat,value?.[cat])).join('');
  if (key.startsWith('choice:') || key==='supplier' || defaults[key]) {
    const entries = key.startsWith('choice:') ? [['','Sin alternativa'],...list('supplier').filter(s=>serviceKey(s)===label && (supplierState(s)!=='Descartado'||s.id===value)).map(s=>[s.id,s.name])] :
      key==='supplier' ? [['','Selecciona proveedor'],...list('supplier').map(s=>[s.id,s.name])] : pairs(defaults[key]);
    return item+'<select name="'+esc(key)+'"'+(key==='supplier'?' required':'')+'>'+options(entries,value)+'</select></label>';
  }
  if (['notes','conditions','includes','requiredServices'].includes(key)) return item+'<textarea name="'+key+'" maxlength="4000">'+esc(value)+'</textarea></label>';
  const type = key==='content'?'file':numeric.includes(key)?'number':['date','deadline'].includes(key)?'date':key==='time'?'time':'text';
  const required = key==='name'||key==='amount'||key==='content'||key==='date'&&['event','payment'].includes(kind);
  return item+'<input name="'+key+'" type="'+type+'" value="'+esc(value)+'"'+(required?' required':'')+
    (type==='number'?' min="0" step="'+(['headcount','capacity'].includes(key)?'1':'0.01')+'"':type==='text'?' maxlength="'+(key==='name'?160:4000)+'"':'')+'></label>';
}
function open(title,html,mode,kind='',id='') {
  dialog.innerHTML = '<h2 id="editor-title">'+esc(title)+'</h2><form id="edit-form" data-mode="'+mode+'" data-kind="'+kind+'" data-id="'+esc(id)+'">'+html+
    '<p class="error" role="alert"></p><div class="actions"><button class="primary">'+(mode==='delete'||mode==='revoke'?'Confirmar':mode==='invite'?'Generar enlace':'Guardar')+'</button>'+btn('Cancelar','close')+'</div></form>';
  dialog.dataset.kind=kind;
  dialog.showModal();
}
function edit(kind,id,seed='') {
  const item = kind==='wedding' && id ? current.wedding : list(kind).find(r=>r.id===id) ?? {supplier:seed,category:category||'Pazo',state:'Pendiente',rsvp:'Pendiente'};
  const field=key=>formField(kind,key,fields[kind][key],item[key]);
  const row=(...keys)=>'<div class="modal-row">'+keys.map(field).join('')+'</div>';
  let html='<div class="form-grid">'+Object.entries(fields[kind]).filter(([key])=>!(kind==='file'&&key==='name')&&key!=='coverId').map(([key])=>field(key)).join('')+'</div>';
  if(kind==='task'){
    const choices=[...new Set([...supplierCategories(),...(current.taskCategories??[]),...list('task').map(task=>task.category)])].sort((a,b)=>a.localeCompare(b,'es'));
    html='<div class="compact-modal">'+row('name')+'<div class="modal-row">'+field('phase')+
      '<label>Categoría<select name="category">'+options([...pairs(choices),['__new','Nueva categoría']],item.category)+'</select></label></div>'+
      '<div class="modal-row" data-category-entry hidden><label>Nombre de la categoría<input name="newCategory" maxlength="80"></label>'+btn('Confirmar','task-category')+'</div>'+row('date')+row('notes')+'</div>';
  }
  if(kind==='event') html='<div class="compact-modal">'+row('name','eventType')+row('date','time')+
    '<label>Lugar<input name="place" list="event-places" autocomplete="off" value="'+esc(item.place)+'"></label><datalist id="event-places"></datalist>'+row('notes')+'</div>';
  if(kind==='wedding'&&id){
    const places=list('supplier').filter(s=>s.category==='Pazo');
    html+='<fieldset><legend>Fotografía de portada</legend><label>Origen<select name="coverMode"><option value="keep">Conservar la actual</option><option value="default">Restaurar la predeterminada</option><option value="custom">Subir foto personal</option><option value="venue">Subir foto autorizada del espacio</option></select></label>'+
      (places.length?'<label>Espacio<select name="coverVenue">'+options(pairs(places.map(s=>s.name)))+'</select></label>':'')+
      '<label>Archivo JPEG, PNG o WebP hasta 2 MB<input type="file" name="coverFile" accept="image/jpeg,image/png,image/webp"></label><label><input type="checkbox" name="coverAuthorized"> Tengo permiso para usar la fotografía del espacio</label></fieldset>';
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
    dialog.innerHTML = '<h2 id="editor-title">Enlace privado de invitación</h2><p>Compártelo con la persona invitada. Caduca en siete días y se usa una sola vez.</p>'+
      '<label>Enlace<input id="invitation-link" readonly value="'+esc(link)+'"></label><div class="actions">'+btn('Copiar enlace','copy')+btn('Cerrar','close')+'</div>';
    return;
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
      if(values.category==='__new') throw Error('Confirma la nueva categoría antes de guardar.');
      values.done=list('task').find(item=>item.id===id)?.done??false;
    }
    if (kind==='wedding') values.fromRsvp = values.fromRsvp==='on';
    if (kind==='scenario') values.choices = Object.fromEntries(Object.entries(values).filter(([key,value])=>key.startsWith('choice:') && value).map(([key,value])=>[key.slice(7),value]));
    if (kind==='file') {
      values.name = values.content.name;
      values.content = await readFile(values.content);
    }
    if (kind==='wedding') {
      if(id){
        values.coverId=values.coverMode==='default'?'':current.wedding.coverId;
        if(['venue','custom'].includes(values.coverMode)){
          if(values.coverMode==='venue'&&(!values.coverVenue||values.coverAuthorized!=='on')) throw Error('Selecciona el espacio y confirma el permiso de uso.');
          const file=values.coverFile;
          if(!file?.size||file.size>2*1024*1024) throw Error('Elige una fotografía de hasta 2 MB.');
          const result=await fetch(base()+'/private-media',{method:'POST',headers:{'Content-Type':file.type},body:file});
          const uploaded=await result.json();
          if(!result.ok) throw Error(uploaded.error);
          values.coverId=uploaded.id;
        }
      }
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
  if(action==='task-category'){
    const form=dialog.querySelector('form');
    const result=await api(base()+'/task-categories','POST',{name:form.elements.newCategory.value});
    current.taskCategories=result.categories;
    const select=form.elements.category;
    if(![...select.options].some(option=>option.value===result.name)) select.add(new Option(result.name,result.name),select.options.length-1);
    select.value=result.name;form.querySelector('[data-category-entry]').hidden=true;select.focus();return;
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
  const {id,value,dataset,name}=event.target;
  try {
    if(name==='category'&&event.target.form?.dataset.kind==='task'){
      const entry=event.target.form.querySelector('[data-category-entry]');
      entry.hidden=value!=='__new';
      if(!entry.hidden) entry.querySelector('input').focus();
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
    if(id==='timelineFilter'){timelineFilter=value;render();document.getElementById(id)?.focus();}
    if(id==='timelineOrder'){timelineOrder=value;render();document.getElementById(id)?.focus();}
    if(id==='timelineGroup'){timelineGroup=value;render();document.getElementById(id)?.focus();}
    if (id==='wedding') {tab='Inicio';category='';scenario='';reference='';simulation=null;await load(value);}
    if (id==='reference') {reference=value;render();document.querySelector('#reference')?.focus();}
    if (id==='simulation') {simulation=value===''?null:Math.max(0,Math.min(100000,Math.trunc(Number(value))));render();document.querySelector('#simulation')?.focus();}
    if (id==='scenario') {scenario=value;simulation=null;render();document.querySelector('#scenario').focus();}
    if (id==='category') {category=value;render();document.querySelector('#category').focus();}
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
