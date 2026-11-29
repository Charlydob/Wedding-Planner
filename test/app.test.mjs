import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { quote,budget } from '../public/model.js';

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

test('sesiones, aislamiento, invitaciones, referencias, adjuntos y backup',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'wedding-test-'));
  const dbPath=join(dir,'wedding.sqlite');
  const origin='https://wedding.test';
  const code='a-code-for-testing-with-more-than-32-characters';
  const child=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:'0',HOST:'127.0.0.1',NODE_ENV:'production',APP_ORIGIN:origin,DB_PATH:dbPath,SIGNUP_CODE:code}});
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
  const owner=await register('owner',{code});
  assert.match(owner.headers.get('set-cookie'),/^__Host-wedding=.*HttpOnly.*SameSite=Strict.*Secure/);
  const stranger=(await register('stranger',{code})).cookie;
  assert.equal((await request('/api/weddings','POST',{name:'Origen no permitido'},owner.cookie,'https://external.test')).status,403);
  const w=(await request('/api/weddings','POST',{name:'Privada',limit:8000},owner.cookie)).value.id;
  const scoped='/api/w/'+w;
  assert.equal((await request(scoped,'GET',null,stranger)).status,404);
  assert.equal((await request('/api/weddings','GET',null,stranger)).value.length,0);
  const inviter=async(name,role)=>{
    const {value}=await request(scoped+'/access','POST',{email:email(name),role},owner.cookie);
    return new URLSearchParams(new URL(value.link).hash.slice(1)).get('invitation');
  };
  const invite=await inviter('reader','viewer');
  const reader=(await register('reader',{invite})).cookie;
  assert.equal((await request('/api/accept','POST',{token:invite},stranger)).status,403);
  assert.equal((await request('/api/accept','POST',{token:invite},reader)).status,200);
  assert.equal((await request('/api/accept','POST',{token:invite},reader)).status,403);
  assert.equal((await request(scoped,'GET',null,reader)).value.role,'viewer');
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
    assert.equal(restored.prepare('SELECT count(*) AS n FROM weddings').get().n,2);
    assert.equal(restored.prepare("SELECT count(*) AS n FROM records WHERE kind='file'").get().n,1);
  } finally {restored.close();}
  await request('/api/logout','POST',{},owner.cookie);
  assert.equal((await request(scoped,'GET',null,owner.cookie)).status,401);
});
