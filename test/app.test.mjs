import {tableSeats,moveSeat,seatChair} from '../public/seating.js';
import {cateringReport,reportDefaults} from '../public/catering.js';
import {architectureSource,recommendArchitectures} from '../public/architecture.js';
import {contributionData} from '../catalog-service.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import { quote,budget } from '../public/model.js';
import { csvRows,exportCsv } from '../public/guest-data.js';
import { communityFlags } from '../catalog-service.mjs';
import { planningSummary } from '../public/dashboard.js';

test('geometría física de sillas y asignación por número',()=>{
  const round=tableSeats({shape:'round',capacity:8,width:90,height:90});
  assert.equal(round.length,8);
  assert.ok(round.every(seat=>Math.abs(Math.hypot(seat.x,seat.y)-60.75)<.001));
  assert.ok(Math.abs((Math.max(...round.map(seat=>seat.x))-Math.min(...round.map(seat=>seat.x))+seatChair.depth)/50-2.86)<.001);
  const square=tableSeats({shape:'square',capacity:8,width:90,height:90});
  assert.deepEqual([...new Set(square.map(seat=>seat.angle))].sort(),[0,180,270,90]);
  for(const a of square) for(const b of square) if(a!==b) assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=25);
  const rectangular=tableSeats({shape:'rectangle',capacity:10,width:140,height:90});
  assert.ok(rectangular.filter(seat=>seat.angle===180).length>rectangular.filter(seat=>seat.angle===270).length);
  const presidential=tableSeats({shape:'rectangle',style:'presidential',capacity:6,width:220,height:65});
  assert.ok(presidential.every(seat=>seat.y<0&&seat.row===0));
  const assignments=[{table:'m',seat:1,guest:'a'},{table:'m',seat:4,guest:'b'}];
  assert.equal(moveSeat(assignments,'m',1,4,4),true);assert.deepEqual(assignments.map(row=>row.seat),[4,1]);
  assert.equal(moveSeat(assignments,'m',0,1,4),false);
});
test('el informe agregado excluye nombres, alergias y notas',()=>{
  const layout={items:[{id:'t',name:'Mesa 1',type:'table'}],assignments:[{guest:'g',table:'t',seat:2}]};
  const guests=[{id:'g',name:'Nombre reservado',rsvp:'Confirmado',menu:'Infantil',allergies:'Alergia reservada',notes:'Nota reservada',childMenu:true},
    {id:'h',name:'Confirmada sin menú',rsvp:'Confirmado'}];
  const report=cateringReport({layout,guests,fields:reportDefaults,wedding:{name:'Boda'}});
  assert.equal(report.total,2);assert.equal(report.missing,1);assert.equal(report.omitted,1);
  assert.equal(report.sections.length,1);assert.doesNotMatch(JSON.stringify(report),/reservad[oa]|Confirmada sin menú/);
});
test('mínimos, IVA, alternativas excluyentes y pagos históricos',()=>{
  const suppliers=[
    {id:'p1',category:'Pazo',state:'Contratado',contract:5000},
    {id:'p2',category:'Pazo',state:'Contactado',fixed:4200},
    {id:'c',category:'Catering',state:'Preseleccionado',per:100,minimum:10000,extras:500,vat:10},
    {id:'x',category:'Catering',state:'Descartado'}
  ];
  assert.equal(quote(suppliers[2],80),1155000);
  assert.equal(quote(suppliers[3],80),null);
  const result=budget(suppliers,[{supplier:'p1',amount:1000},{supplier:'p2',amount:250}],{limit:20000,headcount:50},{headcount:80,choices:{Pazo:'p2',Catering:'c'}});
  assert.deepEqual(result,{estimated:1655000,committed:500000,paid:125000,pending:400000,margin:320000,missing:0});
});

test('CSV, paquete complementario y detección de enlaces privados',()=>{
  assert.deepEqual(csvRows('Nombre;Notas\n"Ana";"a; b"'),[['Nombre','Notas'],['Ana','a; b']]);
  assert.match(exportCsv([{id:'name',label:'Nombre'}],[{name:'=1+1'}]),/"'=1\+1"/);
  const suppliers=[
    {id:'c',category:'Catering',state:'Preseleccionado',fixed:1000,includes:'Decoración'},
    {id:'d',category:'Decoración',state:'Preseleccionado',fixed:300},
    {id:'m',category:'Música',service:'Ceremonia',state:'Contratado',contract:250},
    {id:'f',category:'Música',service:'Fiesta',state:'Contratado',contract:500}
  ];
  assert.equal(budget(suppliers,[],{limit:2000},{choices:{Catering:'c','Decoración':'d'}}).estimated,175000);
  assert.ok(communityFlags({text:'https://example.test/rsvp/#secret'}).includes('Posibles datos privados'));
});

test('las plantillas agrupan orientaciones y excluyen la distribución privada',()=>{
  const rect=[{x:1,y:1},{x:11,y:1},{x:11,y:7},{x:1,y:7}];
  const door={id:'601f611c-54be-4b63-92af-d73389210d5c',type:'door',x:50,y:200,width:55,height:30,angle:90,name:'Privado'};
  const initial={metric:true,dimensions:{width:12,length:8,notes:'Privado'},perimeter:rect,items:[door,{type:'table',name:'Nombre privado'}],assignments:[{guest:'Privado'}]};
  const shape=architectureSource(initial);
  assert.deepEqual(shape.dimensions,{width:12,length:8});
  assert.equal(shape.items.length,1);
  assert.equal(shape.items[0].name,'door');
  assert.equal(shape.assignments,undefined);
  const published=contributionData({...initial,type:'layout',consent:true,authorized:true,room:'Salón de prueba',text:'Nota privada'},(value,message)=>assert.ok(value,message));
  assert.equal(published.text,undefined);assert.equal(published.dimensions.notes,undefined);
  const rotated={...published, dimensions:{width:8,length:12},perimeter:rect.map(p=>({x:8-p.y,y:p.x})),items:[{...door,x:200,y:50,angle:180}]};
  const far={...published,items:[{...door,x:550,y:100}]};
  const records=[published,rotated,far].map((data,i)=>({id:'p'+i,author:'u'+i,created:'2026-12-01',data}));
  assert.deepEqual(recommendArchitectures(records,String).map(item=>item.count),[2,1]);
});

test('el progreso no cambia al añadir otra alternativa de la misma categoría',()=>{
  const tasks=[{done:true},{done:false}];
  const suppliers=[{category:'Pazo',state:'Reservado'},{category:'Catering',state:'Contactado'}];
  const before=planningSummary(tasks,suppliers);
  assert.equal(before.percent,25);
  assert.equal(planningSummary([], [{category:'Catering',state:'Contratado'}], 'Catering\nPazo\nMúsica\nFlorista\nOtros').percent,20);
  assert.deepEqual(before.pending,['Pazo','Catering']);
  assert.deepEqual(planningSummary(tasks,[...suppliers,{category:'Pazo',state:'Preseleccionado'}]),before);
});

test('sesiones, aislamiento, invitaciones, referencias, adjuntos y backup',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'wedding-test-'));
  const dbPath=join(dir,'wedding.sqlite');
  const origin='https://wedding.test';
  const child=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:'0',HOST:'127.0.0.1',NODE_ENV:'production',APP_ORIGIN:origin,DB_PATH:dbPath}});
  t.after(async()=>{
    if (child.exitCode===null && child.signalCode===null) {
      const exit=once(child,'exit');
      child.kill();
      await exit;
    }
    await rm(dir,{recursive:true,force:true});
  });
  let stderr='';
  child.stderr.on('data',chunk=>{stderr+=chunk;});
  const [ready]=await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw new Error(stderr);})]);
  const address='http://127.0.0.1:'+String(ready).trim().split(' ').at(-1);
  async function request(path, method='GET', data, cookie, from=origin) {
    const response=await fetch(address+path,{method,headers:{origin:from,...(data?{'content-type':'application/json'}:{}),...(cookie?{cookie}:{})},body:data?JSON.stringify(data):undefined});
    const content=response.headers.get('content-type');
    return {status:response.status,headers:response.headers,cookie:response.headers.get('set-cookie')?.split(';')[0],
      value:content.startsWith('application/json')?await response.json():await response.text()};
  }
  const password='testing-only-password';
  const email=name=>name+'@example.org';
  const register=(name,values)=>request('/api/register','POST',{email:email(name),password,...values});
  assert.equal((await request('/healthz')).status,200);
  const homepage = await request('/','HEAD');
  assert.equal(homepage.status,200);
  assert.equal(homepage.value,'');
  assert.equal((await request('/api/weddings')).status,401);
  assert.equal((await register('closed')).status,400);
  assert.equal((await request('/api/session')).value.setupRequired,true);
  for (const route of ['/setup','/setup/','/login','/login/']) assert.equal((await request(route)).status,200);
  const token = () => randomBytes(32).toString('base64url');
  const issue = value => execFileSync(process.execPath,['initial-access.mjs',createHash('sha256').update(value).digest('hex')],{env:{...process.env,DB_PATH:dbPath},stdio:'pipe'});
  const activate = (name,value,confirmation=password) => request('/api/setup/','POST',{email:email(name),password,confirmation,token:value});
  assert.equal((await activate('anonymous',token())).status,403);
  const expired = token();
  issue(expired);
  const connection = new DatabaseSync(dbPath);
  try { connection.exec('UPDATE initial_access SET expires=0'); }
  finally { connection.close(); }
  assert.equal((await activate('expired',expired)).status,403);
  const replaced = token();
  const valid = token();
  issue(replaced);
  issue(valid);
  assert.equal((await activate('replaced',replaced)).status,403);
  assert.equal((await activate('mismatch',valid,'wrong-password-123')).status,400);
  const attempts=await Promise.all([activate('owner-a',valid),activate('owner-b',valid)]);
  assert.deepEqual(attempts.map(attempt=>attempt.status).sort(),[200,403]);
  const owner=attempts.find(attempt=>attempt.status===200);
  assert.match(owner.headers.get('set-cookie'),/^__Host-wedding=.*HttpOnly.*SameSite=Strict.*Secure/);
  assert.equal((await activate('replay',valid)).status,403);
  assert.throws(()=>issue(token()));
  assert.equal((await request('/api/session')).value.setupRequired,false);
  assert.equal((await request('/api/weddings','POST',{name:'Origen no permitido'},owner.cookie,'https://external.test')).status,403);
  const w=(await request('/api/weddings','POST',{name:'Privada',limit:8000},owner.cookie)).value.id;
  const scoped='/api/w/'+w;
  assert.equal((await request('/api/preview','POST',{})).status,401);
  assert.equal((await request('/api/preferences','PUT',{theme:'diary'},owner.cookie)).status,403);
  assert.deepEqual((await request('/api/preferences','PUT',{theme:'journey'},owner.cookie)).value,
    {theme:'journey',plan:'free',availableThemes:['journey'],features:{premiumThemes:false,premiumInvitations:false,advancedLayouts:false,videoUploads:false}});
  const inviter=async(name,role)=>{
    const {value}=await request(scoped+'/access','POST',{email:email(name),role},owner.cookie);
    return new URLSearchParams(new URL(value.link).hash.slice(1)).get('invitation');
  };
  const strangerInvite=await inviter('stranger','viewer');
  const stranger=(await register('stranger',{invite:strangerInvite})).cookie;
  assert.equal((await request(scoped,'GET',null,stranger)).status,404);
  assert.equal((await request('/api/weddings','GET',null,stranger)).value.length,0);
  const invite=await inviter('reader','viewer');
  const reader=(await register('reader',{invite})).cookie;
  assert.equal((await request('/api/accept','POST',{token:invite},stranger)).status,403);
  assert.equal((await request('/api/accept','POST',{token:invite},reader)).status,200);
  assert.equal((await request('/api/accept','POST',{token:invite},reader)).status,403);
  assert.equal((await request(scoped,'GET',null,reader)).value.role,'viewer');
  assert.equal((await request('/api/session','GET',null,reader)).value.theme,'journey');
  const guest=(await request(scoped+'/guest','POST',{name:'Una invitada',rsvp:'Pendiente'},owner.cookie)).value.id;
  await request(scoped+'/guest/'+guest,'PUT',{name:'Una invitada',rsvp:'Confirmado'},owner.cookie);
  const addRows=await request(scoped+'/guest-batch','POST',{rows:[{values:{name:'Fila CSV',group:'Familia',companions:2}}]},owner.cookie);
  assert.equal(addRows.value[0].companions,2);
  assert.equal((await request(scoped+'/guest-batch','POST',{remove:[addRows.value[0].id]},reader)).status,403);
  assert.equal((await request(scoped+'/guest-batch','POST',{remove:[addRows.value[0].id]},owner.cookie)).status,200);
  await request(scoped+'/guest/'+guest,'PUT',{name:'Una invitada',rsvp:'Pendiente'},owner.cookie);
  await request(scoped+'/guest/'+guest,'PUT',{name:'Una invitada',rsvp:'Confirmado'},owner.cookie);
  const activity=(await request(scoped,'GET',null,reader)).value.activity;
  assert.equal(activity[0].response,'Confirmado');
  await request(scoped+'/guest-columns','PUT',{columns:[{id:'menu',options:['Arroz','Pasta'],hidden:false}]},owner.cookie);
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXY8AAAAASUVORK5CYII=','base64');
  const uploaded=await fetch(address+scoped+'/invitation-media',{method:'POST',headers:{origin,cookie:owner.cookie,'Content-Type':'image/png'},body:png});
  assert.equal(uploaded.status,200);
  const media=(await uploaded.json()).id;
  const privatePhoto=await fetch(address+scoped+'/private-media',{method:'POST',headers:{origin,cookie:owner.cookie,'Content-Type':'image/png'},body:png});
  assert.equal(privatePhoto.status,200);
  const portrait=(await privatePhoto.json()).id;
  assert.equal((await request(scoped+'/guest-invitations/'+guest,'POST',{photoId:portrait},owner.cookie)).status,400);
  assert.equal((await request(scoped+'/room-photo/'+guest,'PUT',{photoId:portrait},owner.cookie)).status,200);
  assert.equal((await request(scoped+'/invitation-media/'+media,'GET',null,stranger)).status,404);
  const inviteResponse=await request(scoped+'/guest-invitations/'+guest,'POST',{photoId:media,fields:['menu','allergies'],required:['menu'],max:1,editable:false,requireNames:true},owner.cookie);
  assert.equal(inviteResponse.status,200);
  const rsvpToken=new URL(inviteResponse.value.link).hash.slice(1);
  const view=await request('/api/rsvp/view','POST',{token:rsvpToken});
  assert.deepEqual(view.value.columns.find(col=>col.id==='menu').options,['Arroz','Pasta']);
  assert.equal(view.value.wedding.limit,undefined);
  assert.equal(view.value.guest,undefined);
  assert.equal((await request('/api/rsvp/media','POST',{token:rsvpToken,kind:'videoId'})).status,404);
  const photo=await fetch(address+'/api/rsvp/media',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify({token:rsvpToken,kind:'photoId'})});
  assert.deepEqual(Buffer.from(await photo.arrayBuffer()),png);
  const reply={token:rsvpToken,state:'Confirmado',values:{menu:'Arroz'},companions:[{name:'Alex',menu:'Pasta',allergies:'Lácteos'}]};
  assert.equal((await request('/api/rsvp/respond','POST',{...reply,values:{name:'No autorizado'} })).status,400);
  assert.equal((await request('/api/rsvp/respond','POST',reply)).status,200);
  assert.equal((await request('/api/rsvp/respond','POST',reply)).status,409);
  assert.equal((await request(scoped+'/guest-invitations/'+guest,'DELETE',null,owner.cookie)).status,200);
  assert.equal((await request('/api/rsvp/view','POST',{token:rsvpToken})).status,404);
  const table={id:'9c29a3ea-c524-4380-948d-be1d8df2f269',name:'Mesa 1',type:'table',capacity:1,shape:'round',x:500,y:325,width:100,height:100,angle:0};
  const room={name:'Sala',rev:0,items:[table],assignments:[{guest,table:table.id,seat:1}]};
  assert.equal((await request(scoped+'/room','PUT',room,owner.cookie)).status,400);
  table.capacity=2;
  assert.equal((await request(scoped+'/room','PUT',room,reader)).status,403);
  assert.equal((await request(scoped+'/room','PUT',room,owner.cookie)).status,200);
  assert.equal((await request(scoped+'/room','PUT',room,owner.cookie)).status,409);
  const alternate=(await request(scoped+'/rooms','POST',{action:'create',name:'Otra distribución',room:'Terraza'},owner.cookie)).value.created;
  const companion=guest+':1';
  const secondLayout={...room,rev:0,individual:true,assignments:[{guest:companion,table:table.id,seat:2}]};
  assert.equal((await request(scoped+'/room/'+alternate,'PUT',secondLayout,owner.cookie)).status,200);
  assert.equal((await request(scoped+'/rooms','POST',{action:'activate',id:alternate},owner.cookie)).status,400);
  const original=(await request(scoped+'/room/original','GET',null,owner.cookie)).value;
  original.assignments=original.assignments.filter(row=>row.guest===guest);
  assert.equal((await request(scoped+'/room/original','PUT',original,owner.cookie)).status,200);
  const active=await request(scoped+'/rooms','POST',{action:'activate',id:alternate},owner.cookie);
  assert.equal(active.value.activePlans.length,2);
  assert.equal((await request(scoped,'GET',null,owner.cookie)).value.records.find(row=>row.id===guest).seating.length,2);
  const catalog=await request('/api/catalog');
  assert.ok(catalog.value.some(item=>item.id==='vilaboa'&&item.source));
  const post=await request('/api/catalog/vilaboa/posts','POST',{type:'quote',total:1000,attendees:50,unit:'total',date:'2026-11-30',consent:true},owner.cookie);
  assert.equal(post.value.status,'pending');
  assert.equal((await request('/api/catalog/vilaboa/posts')).value.length,0);
  const official=await request('/api/catalog/spinoff-photo/posts');
  assert.equal(official.value[0].total,1800);
  assert.equal((await request('/api/catalog/moderation','GET',null,owner.cookie)).status,403);
  assert.equal((await request(scoped,'GET',null,stranger)).status,404);
  assert.equal((await request(scoped,'PUT',{name:'Prohibido'},reader)).status,403);
  const editorInvite=await inviter('editor','editor');
  const editor=(await register('editor',{invite:editorInvite})).cookie;
  await request('/api/accept','POST',{token:editorInvite},editor);
  assert.equal((await request(scoped+'/access','GET',null,editor)).status,403);
  const supplier={category:'Pazo',name:'Pazo de prueba',state:'Reservado',contract:5000,external:'Sí'};
  const saved=await request(scoped+'/supplier','POST',supplier,editor);
  assert.equal(saved.status,200);
  assert.equal((await request(scoped+'/supplier','POST',{...supplier,name:'Otro'},owner.cookie)).status,400);
  const p=saved.value.id;
  const other=(await request('/api/weddings','POST',{name:'Otra boda'},stranger)).value.id;
  const options=scoped+'/editor-options';
  const create={key:'category',action:'add',name:'Ilustración privada'};
  assert.equal((await request(options,'POST',create,reader)).status,403);
  const custom=(await request(options,'POST',create,editor)).value.id;
  const task=(await request(scoped+'/task','POST',{name:'Preparar la portada',category:custom,phase:'Planificación'},editor)).value.id;
  const renamed=await request(options,'POST',{key:'category',action:'rename',id:custom,name:'Portada'},editor);
  assert.ok(renamed.value.options.category.some(item=>item.id===custom&&item.name==='Portada'));
  const foreignTask=await request('/api/w/'+other+'/task','POST',{name:'Cruce',category:custom,phase:'Planificación'},stranger);
  assert.equal(foreignTask.status,400);
  assert.equal((await request(options,'POST',{key:'category',action:'delete',id:custom},editor)).status,400);
  assert.equal((await request(options,'POST',{key:'category',action:'delete',id:custom,replacement:'Otros'},editor)).status,200);
  assert.equal((await request(scoped,'GET',null,reader)).value.records.find(item=>item.id===task).category,'Otros');

  const gallery=scoped+'/cover-gallery';
  const privatePlan={action:'create',venue:p,name:'Distribución privada',room:'Salón'};
  assert.equal((await request('/api/w/'+other+'/rooms','POST',privatePlan,stranger)).status,400);
  const created=(await request(scoped+'/rooms','POST',privatePlan,editor)).value.created;
  const beforeRename=(await request(scoped+'/room/'+created,'GET',null,reader)).value;
  assert.equal(beforeRename.venue,p);
  assert.deepEqual(beforeRename.dimensions,{width:10,length:10});
  assert.equal((await request(scoped+'/rooms','POST',{action:'rename',id:created,name:'Alternativa privada'},editor)).status,200);
  assert.equal((await request(scoped+'/room/'+created,'PUT',beforeRename,editor)).status,409);
  assert.equal((await request('/api/w/'+other+'/room/'+created,'GET',null,stranger)).status,404);
  const geometry={version:1,geometry:{metric:true,dimensions:{width:10,length:10},
    items:[{id:'736a7ffa-ab92-4e09-8d91-68631fcc0620',type:'wall',name:'Pared',x:200,y:75,width:300,height:12,angle:0,start:{x:1,y:1.5},end:{x:7,y:1.5}}],
    perimeter:[{x:1,y:1},{x:7,y:1},{x:7,y:5},{x:1,y:5}],
    zones:[{id:'f7c4487a-3223-4b63-a289-1c2f6986c635',kind:'terrace',name:'Terraza',points:[{x:1,y:1},{x:7,y:1},{x:7,y:5}]}]},
    provenance:{source:'https://example.invalid/plano.pdf'}};
  const layoutImport={action:'import-geometry',venue:p,name:'Borrador privado',room:'Terraza',geometry};
  assert.equal((await request(scoped+'/rooms','POST',{...layoutImport,action:'import-dev'},editor)).status,400);
  assert.equal((await request(scoped+'/rooms','POST',layoutImport,reader)).status,403);
  const imported=await request(scoped+'/rooms','POST',layoutImport,editor);
  assert.equal(imported.status,200);
  const copied=(await request(scoped+'/room/'+imported.value.created,'GET',null,reader)).value;
  assert.deepEqual(copied.perimeter,geometry.geometry.perimeter);
  assert.deepEqual(copied.zones,geometry.geometry.zones);
  assert.deepEqual(copied.assignments,[]);
  const shared=await request('/api/catalog/vilaboa/posts','POST',{type:'layout',room:'Terraza',consent:true,authorized:true,wedding:w,layoutId:imported.value.created},owner.cookie);
  assert.equal(shared.status,400);assert.match(shared.value.error,/geometría importada/);
  const venuePhoto={media:portrait,supplier:p,authorized:true};
  assert.equal((await request(gallery,'POST',venuePhoto,editor)).status,403);
  assert.equal((await request(gallery,'POST',{...venuePhoto,authorized:false},owner.cookie)).status,400);
  assert.equal((await request(gallery,'POST',venuePhoto,owner.cookie)).status,200);
  assert.equal((await request(scoped+'/supplier/'+p,'PUT',{...supplier,state:'Contratado'},editor)).status,200);
  assert.equal((await request(scoped,'GET',null,reader)).value.cover.id,portrait);
  assert.equal((await request(scoped,'PUT',{name:'Privada',limit:8000,coverManual:true,coverId:''},editor)).status,200);
  assert.equal((await request(scoped,'GET',null,reader)).value.cover.id,'');
  assert.equal((await request(scoped+'/private-media/'+portrait,'DELETE',{},owner.cookie)).status,409);
  assert.equal((await request(gallery+'/'+portrait,'DELETE',{},owner.cookie)).status,200);
  assert.equal((await request(scoped+'/invitation-media/'+portrait,'GET',null,reader)).status,200);
  assert.equal((await request('/api/w/'+other+'/scenario','POST',{name:'Cruce',choices:{Pazo:p}},stranger)).status,400);
  assert.equal((await request('/api/w/'+other+'/payment','POST',{name:'Cruce',supplier:p,amount:4,date:'2028-04-30'},stranger)).status,400);
  const file=await request(scoped+'/file','POST',{name:'oferta.txt',supplier:p,content:Buffer.from('Oferta privada').toString('base64')},editor);
  assert.equal(file.status,200);
  assert.equal((await request(scoped+'/file/'+file.value.id,'GET',null,stranger)).status,404);
  assert.equal((await request(scoped+'/file/'+file.value.id,'GET',null,reader)).value,'Oferta privada');
  assert.ok(!(await request(scoped,'GET',null,reader)).value.records.find(item=>item.kind==='file').content);
  const users=(await request(scoped+'/access','GET',null,owner.cookie)).value.members;
  await request(scoped+'/access/'+users.find(u=>u.role==='editor').id,'DELETE',{},owner.cookie);
  assert.equal((await request(scoped,'GET',null,editor)).status,404);
  const snapshot=join(dir,'snapshot.sqlite');
  execFileSync(process.execPath,['backup.mjs',snapshot],{env:{...process.env,DB_PATH:dbPath}});
  const restored=new DatabaseSync(snapshot,{readOnly:true});
  try {
    assert.equal(restored.prepare('PRAGMA user_version').get().user_version,6);
    assert.equal(restored.prepare('SELECT count(*) AS n FROM weddings').get().n,2);
    assert.equal(restored.prepare("SELECT count(*) AS n FROM records WHERE kind='file'").get().n,1);
  } finally {restored.close();}
  await request('/api/logout','POST',{},owner.cookie);
  assert.equal((await request(scoped,'GET',null,owner.cookie)).status,401);
  const login=await request('/api/login','POST',{email:owner.value.email,password});
  assert.equal(login.status,200);
  assert.equal((await request(scoped,'GET',null,login.cookie)).status,200);
  execFileSync(process.execPath,['plan-admin.mjs',owner.value.email,'pro'],{env:{...process.env,DB_PATH:dbPath},stdio:'pipe'});
  const pro=(await request('/api/session','GET',null,login.cookie)).value;
  assert.equal(pro.plan,'pro');
  assert.equal(pro.features.videoUploads,true);
});
