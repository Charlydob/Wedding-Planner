import {confirmAction,presentDialog} from './interface.js';

const labels={experience:'Experiencia',quote:'Presupuesto comunicado',publicPrice:'Precio público orientativo',menu:'Menú',terms:'Condiciones',photo:'Fotografía propia',layout:'Plantilla de salón'};
const money=new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR'});
export async function bindCatalog({current,api,base,esc,flash,writable,load,prefill,canModerate}){
  const root=document.querySelector('#community-catalog');
  let reportDialog;
  let providers=[],mine={},active='',posts=[],stats=null,queue={},layoutChoices=[];
  const find=()=>providers.find(item=>item.id===active);
  const names=()=>providers.map(item=>'<option value="'+esc(item.id)+'"'+(active===item.id?' selected':'')+'>'+esc(item.name)+' · '+esc(item.location)+'</option>').join('');
  const categories=()=>[...new Set(providers.map(item=>item.category))];
  const loadPosts=async()=>{
    const selected=active;
    const data=selected?await Promise.all([api('/api/catalog/'+selected+'/posts'),api('/api/catalog/'+selected+'/stats')]):[[],null];
    if(selected===active) [posts,stats]=data;
  };
  function draw(){
    const currentProvider=find();
    const existing=current.records.find(item=>item.kind==='supplier'&&item.catalogId===active);
    root.innerHTML='<p><a href="/catalogo" target="_blank" rel="noopener">Ver catálogo público</a></p><div class="toolbar"><label>Buscar proveedor<input type="search" id="catalog-search"></label>'+
      '<label>Categoría<select id="catalog-category"><option value="">Todas</option>'+categories().map(cat=>'<option>'+esc(cat)+'</option>').join('')+'</select></label>'+
      '<label>Proveedor<select id="catalog-choice"><option value="">Selecciona</option>'+names()+'</select></label></div>'+
      '<div id="catalog-results"></div>'+
      (currentProvider?'<section class="panel"><h2>'+esc(currentProvider.name)+'</h2><p>'+esc(currentProvider.location)+' · '+esc(currentProvider.category)+'</p>'+
      '<p>'+esc(currentProvider.confidence)+(currentProvider.consulted?' · Consultada '+esc(currentProvider.consulted):'')+'</p>'+
      (currentProvider.source?'<p><a href="'+esc(currentProvider.source)+'" target="_blank" rel="noopener noreferrer">Consultar fuente</a></p>':'')+
      (currentProvider.publishedPlanSource?'<p><a href="'+esc(currentProvider.publishedPlanSource)+'" target="_blank" rel="noopener noreferrer">Consultar plano en la web del establecimiento</a></p>':'')+
      (writable&&!existing?'<button type="button" data-private class="primary">Guardar en mis opciones</button>':existing?'<p>Ya está guardado en esta boda.</p>':'')+
      ' <button type="button" data-report="'+esc(currentProvider.id)+'" data-report-kind="provider">Denunciar ficha</button>'+
      '<h3>Precios y aportaciones</h3><p class="sub">Consulta las ofertas con el proveedor. Los presupuestos privados y contratos de esta boda permanecen aparte.</p>'+
      (stats?.median!=null?'<p>'+stats.count+' cuentas distintas · Mediana '+money.format(stats.median)+' por persona · Estimación de aportaciones sin verificación documental.</p>':'')+
      (posts.length?'<div class="grid">'+posts.map(post=>'<article class="card"><h3>'+esc(labels[post.type])+'</h3><p>'+esc(post.confidence)+(post.type==='layout'?' · '+esc([post.room,post.count==null?'':post.count+' aportaciones',post.updated?.slice(0,10)].filter(Boolean).join(' · ')):'')+'</p>'+
        (typeof post.total==='number'?'<p><strong>'+money.format(post.total)+'</strong> '+(post.unit==='person'?'por persona':'total')+
          (post.attendees?' · '+post.attendees+' asistentes':'')+(post.perPerson!=null&&post.unit!=='person'?' · '+money.format(post.perPerson)+' por persona':'')+' · '+esc(post.date)+'</p>':'')+
        '<p class="preserve-lines">'+esc(post.text)+'</p>'+
        (post.source?'<p><a href="'+esc(post.source)+'" target="_blank" rel="noopener noreferrer">'+(post.type==='photo'?'Abrir fotografía':'Abrir fuente')+'</a></p>':'')+
        (writable&&post.type==='layout'?'<button type="button" data-use-layout="'+esc(post.id)+'">Usar plantilla en esta boda</button>':'')+
        (!post.id.startsWith('official-')?'<button type="button" data-report="'+esc(post.id)+'" data-report-kind="post">Denunciar aportación</button>':'')+
        '</article>').join('')+'</div>':'<p>Esta ficha aún no tiene aportaciones publicadas.</p>')+
      '<details '+(prefill?'open':'')+'><summary>Añadir aportación pública</summary><form id="catalog-post" class="form-grid">'+
      '<label>Tipo<select name="type">'+Object.entries(labels).map(([key,label])=>'<option value="'+key+'"'+(prefill?.catalogId===active&&key==='quote'?' selected':'')+'>'+label+'</option>').join('')+'</select></label>'+
      '<label>Texto y servicios incluidos<textarea name="text" maxlength="2500"></textarea></label><label>Fuente HTTPS o foto propia<input name="source" type="url"></label>'+
      '<div class="form-grid" data-quote-fields><label>Importe (€)<input name="total" type="number" step="0.01" min="0" value="'+esc(prefill?.fixed??'')+'"></label>'+
      '<label>Unidad<select name="unit"><option value="total">Total</option><option value="person">Por persona</option></select></label><label>Asistentes<input name="attendees" type="number" min="1"></label>'+
      '<label>Fecha del precio<input name="date" type="date"></label></div>'+
      '<div data-layout-consent><label>Plano a compartir<select name="layoutId"><option value="">Elige una distribución</option>'+layoutChoices.filter(plan=>!plan.imported&&(!plan.venue||plan.venue===existing?.id)).map(plan=>'<option value="'+esc(plan.id)+'">'+esc(plan.room+' · '+plan.name)+'</option>').join('')+'</select></label><label>Nombre público del salón<input name="room" maxlength="80"></label><label><input type="checkbox" name="authorized"> Puedo compartir la arquitectura de la distribución elegida. Se excluyen los invitados y el mobiliario.</label></div>'+
      '<label><input type="checkbox" name="consent" required> Quiero publicar esta aportación y he excluido datos privados.</label>'+
      '<button class="primary" type="submit">Enviar aportación</button></form></details></section>':'')+
      '<details class="panel"><summary>Dar de alta un proveedor</summary><form id="catalog-new" class="form-grid">'+
      '<label>Nombre<input name="name" required></label><label>Ubicación<input name="location" required></label><label>Categoría<input name="category" value="Pazo" required></label>'+
      '<label>Fuente HTTPS, si la hay<input type="url" name="source"></label><label><input type="checkbox" name="consent" required> Confirmo que estos datos son públicos.</label>'+
      '<button type="submit" class="primary">Enviar ficha</button></form></details>'+
      '<details class="panel"><summary>Mis aportaciones</summary><ul>'+[...(mine.providers??[]).map(item=>({...item,scope:'provider',label:item.name})),...(mine.posts??[]).map(item=>({...item,scope:'post',label:labels[item.type]}))]
      .map(item=>'<li>'+esc(item.label)+' · '+esc(({published:'Publicada',pending:'En cuarentena',withdrawn:'Retirada',rejected:'Rechazada'})[item.status]??item.status)+
      (item.status!=='withdrawn'?' <button type="button" data-withdraw="'+esc(item.id)+'" data-scope="'+item.scope+'">Retirar</button>':'')+'</li>').join('')+'</ul></details>'+
      (canModerate?'<details class="panel"><summary>Cola de moderación</summary><p>'+((queue.reports??[]).length)+' contenidos con denuncias registradas.</p>'+
        [...(queue.providers??[]).map(item=>({...item,kind:'provider'})),...(queue.posts??[]).map(item=>({...item,kind:'post'}))].map(item=>
          '<article class="card"><h3>'+esc(item.name??labels[item.type])+'</h3><p>'+esc(item.location??item.text)+'</p>'+
          '<p>'+esc((item.flags??[]).join(' · ')||'Sin avisos automáticos')+'</p>'+
          (item.total!=null?'<p>'+money.format(item.total)+' · '+esc(item.unit)+' · '+esc(item.date)+'</p>':'')+
          (item.source?'<p><a href="'+esc(item.source)+'" target="_blank" rel="noopener noreferrer">Fuente aportada</a></p>':'')+
          '<div class="actions">'+['published','rejected'].map(decision=>'<button type="button" data-moderate="'+esc(item.id)+'" data-kind="'+item.kind+'" data-decision="'+decision+'">'+(decision==='published'?'Publicar':'Rechazar')+'</button>').join('')+'</div></article>').join('')+
        '</details>':'');
    filter();configurePost();
  }
  function configurePost(){
    const form=root.querySelector('#catalog-post');
    if(!form) return;
    const type=form.elements.type.value;
    form.querySelector('[data-quote-fields]').hidden=!['quote','publicPrice'].includes(type);
    form.querySelector('[data-layout-consent]').hidden=type!=='layout';
    form.elements.layoutId.required=type==='layout';
  }
  function filter(){
    const q=root.querySelector('#catalog-search').value.toLocaleLowerCase('es');
    const cat=root.querySelector('#catalog-category').value;
    const items=providers.filter(item=>(!cat||item.category===cat)&&(item.name+' '+item.location).toLocaleLowerCase('es').includes(q));
    root.querySelector('#catalog-results').innerHTML='<div class="actions">'+items.slice(0,24).map(item=>
      '<button type="button" data-provider="'+esc(item.id)+'">'+esc(item.name)+'</button>').join('')+'</div>'+(items.length?'':'<p>Sin coincidencias.</p>');
  }
  async function refresh(){
    layoutChoices=writable?(await api(base+'/rooms')).plans:[];
    [providers,mine,queue]=await Promise.all([api('/api/catalog'),api('/api/catalog/mine'),canModerate?api('/api/catalog/moderation'):{}]);
    if(!root.isConnected) return;
    if(!find()) active='';
    await loadPosts();draw();
  }
  async function select(id){active=id;await loadPosts();if(root.isConnected) draw();}
  root.addEventListener('input',event=>{if(event.target.id==='catalog-search') filter();});
  root.addEventListener('change',event=>{
    if(event.target.id==='catalog-category') filter();
    if(event.target.id==='catalog-choice') select(event.target.value).catch(error=>flash(error.message));
    if(event.target.name==='type') configurePost();
  });
  root.addEventListener('submit',async event=>{
    event.preventDefault();
    const button=event.submitter;
    button.disabled=true;
    const values=Object.fromEntries(new FormData(event.target));
    try{
      if(event.target.id==='catalog-new'){
        const response=await api('/api/catalog','POST',{...values,consent:values.consent==='on'});
        active=response.id;
        flash(response.status==='published'?'Ficha publicada sin verificación independiente.':'Ficha en cuarentena automática.');
      }else{
        const data={...values,consent:values.consent==='on',authorized:values.authorized==='on',
          total:Number(values.total),attendees:values.attendees?Number(values.attendees):null};
        if(data.type==='layout'){
          if(!data.layoutId) throw Error('Selecciona la distribución que quieres compartir.');
          data.wedding=current.wedding.id;
        }
        const result=await api('/api/catalog/'+active+'/posts','POST',data);
        prefill=null;
        flash(result.status==='published'?'Aportación publicada sin verificación independiente.':'Aportación en cuarentena automática.');
      }
      await refresh();
    }catch(error){flash(error.message);}
    finally{button.disabled=false;}
  });
  root.addEventListener('click',async event=>{
    const button=event.target.closest('button');
    if(!button) return;
    try{
      if(button.dataset.report){
        reportDialog=document.createElement('dialog');
        root.append(reportDialog);
        presentDialog(reportDialog,{id:'report-title',text:'Denunciar contenido'},'<label>Motivo<select name="reason">'+['Privacidad','Spam','Precio engañoso','Otro'].map(reason=>'<option>'+reason+'</option>').join('')+'</select></label>',
          '<button type="button" data-cancel>Cancelar</button><button class="primary" type="submit">Enviar denuncia</button>','data-report-form');
        const form=reportDialog.querySelector('form');
        reportDialog.addEventListener('close',()=>reportDialog.remove(),{once:true});
        form.querySelector('[data-cancel]').onclick=()=>reportDialog.close();
        form.onsubmit=async event=>{
          event.preventDefault();
          try{
            await api('/api/catalog/report','POST',{id:button.dataset.report,kind:button.dataset.reportKind,reason:form.elements.reason.value});
            reportDialog.close();
            flash('Denuncia registrada.');await refresh();
          }catch(error){reportDialog.close();flash(error.message);}
        };
        return;
      }
      if(button.dataset.moderate){
        await api('/api/catalog/moderation','POST',{id:button.dataset.moderate,kind:button.dataset.kind,decision:button.dataset.decision});
        await refresh();root.querySelector('details:last-child')?.setAttribute('open','');
      }
      if(button.dataset.provider){prefill=null;await select(button.dataset.provider);}
      if(button.matches('[data-private]')){
        const provider=find();
        await api(base+'/supplier','POST',{name:provider.name,category:provider.category,location:provider.location,source:provider.source,state:'Pendiente',catalogId:provider.id});
        await load();flash('Proveedor guardado en la boda.');
      }
      if(button.dataset.withdraw&&await confirmAction('¿Retirar esta aportación del catálogo?')){
        await api('/api/catalog/'+button.dataset.withdraw+'/'+button.dataset.scope,'DELETE');
        await refresh();
      }
      if(button.dataset.useLayout&&await confirmAction('Se creará una distribución nueva a partir de esta arquitectura. ¿Continuar?')){
        const provider=find(),post=posts.find(item=>item.id===button.dataset.useLayout);
        const venue=current.records.find(item=>item.kind==='supplier'&&item.catalogId===provider.id&&item.category==='Pazo');
        const name=('Plantilla de '+provider.name).slice(0,100);
        await api(base+'/rooms','POST',{action:'import',provider:provider.id,template:post.id,name,room:post.room??'Salón',venue:venue?.id??''});
        flash('Plantilla importada. La encontrarás en Organización → Plano y mesas.');
      }
    }catch(error){flash(error.message);}
  });
  if(prefill?.catalogId) active=prefill.catalogId;
  await refresh();
}

export async function publicCatalog(root,api,esc){
  const providers=await api('/api/catalog');
  root.innerHTML='<main class="rsvp-page" id="main"><p><a href="/">Cuaderno de boda</a></p><h1>Catálogo de proveedores</h1><p class="sub">Fichas públicas y aportaciones de la comunidad.</p>'+
    '<label>Proveedor<select><option value="">Selecciona un proveedor</option>'+providers.map(item=>'<option value="'+esc(item.id)+'">'+esc(item.name)+' · '+esc(item.location)+'</option>').join('')+
    '</select></label><div id="catalog-public-detail" aria-live="polite"></div></main>';
  const target=root.querySelector('#catalog-public-detail');
  const select=root.querySelector('select');
  select.addEventListener('change',async()=>{
    const provider=providers.find(item=>item.id===select.value);
    target.textContent='';
    if(!provider) return;
    try{
      const [posts,stats]=await Promise.all([api('/api/catalog/'+provider.id+'/posts'),api('/api/catalog/'+provider.id+'/stats')]);
      if(select.value!==provider.id) return;
      target.innerHTML='<section class="panel"><h2>'+esc(provider.name)+'</h2><p>'+esc(provider.location)+' · '+esc(provider.confidence)+'</p>'+
        (provider.source?'<p><a href="'+esc(provider.source)+'" rel="noopener noreferrer" target="_blank">Fuente pública</a></p>':'')+
        (stats.median!=null?'<p>Mediana '+money.format(stats.median)+' por persona · '+stats.count+' cuentas · Sin verificación documental.</p>':'')+
        (posts.length?posts.map(post=>'<article class="card"><h3>'+esc(labels[post.type])+'</h3><p>'+esc(post.confidence)+(post.type==='layout'?' · '+esc(({official:'Plano oficial',approximate:'Aproximado · aportaciones coincidentes',community:'Plano comunitario'})[post.provenance]??'Plano compartido'):'')+'</p>'+
          (post.total!=null?'<p>'+money.format(post.total)+(post.unit==='person'?' por persona':' total')+' · '+esc(post.date)+'</p>':'')+
          '<p class="preserve-lines">'+esc(post.text)+'</p>'+
          (post.source?'<a href="'+esc(post.source)+'" rel="noopener noreferrer" target="_blank">Consultar fuente</a>':'')+'</article>').join(''):'<p>Sin aportaciones publicadas.</p>')+'</section>';
    }catch(error){if(select.value===provider.id) target.textContent=error.message;}
  });
}
