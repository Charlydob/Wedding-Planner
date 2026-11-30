import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { categories, phases, states, committedStates, rsvp, fields, quote, serviceKey, supplierState, includedServices } from './public/model.js';
import { defaultTheme, themes } from './public/themes.js';
import { guestConfig, guestPatch } from './guest-service.mjs';
import { invitationSettings, invitationView, responseFor } from './invitation-service.mjs';
import {saveRoom} from './room-service.mjs';
import {catalogSeed,consulted} from './catalog-seed.mjs';
import {contributionData,providerData,normalize,domainOf,median,communityFlags} from './catalog-service.mjs';

const port = Number(process.env.PORT ?? 3047);
const origin = new URL(process.env.APP_ORIGIN ?? 'http://localhost:'+port).origin;
const secure = origin.startsWith('https:');
const production = process.env.NODE_ENV === 'production';
const host = process.env.HOST ?? '127.0.0.1';
const preview = !production && process.env.WEDDING_PREVIEW === '1' && !!process.env.DB_PATH &&
  host === '127.0.0.1' && origin === 'http://127.0.0.1:'+port;
if (production && !secure) throw new Error('Configura APP_ORIGIN con HTTPS.');
process.umask(0o077);
const dbPath = process.env.DB_PATH ?? 'data/wedding.sqlite';
mkdirSync(dirname(dbPath), {recursive:true});
const db = new DatabaseSync(dbPath);
db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
const schemaVersion = db.prepare('PRAGMA user_version').get().user_version;
db.exec(`
  BEGIN IMMEDIATE;
  CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, password TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,user TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS weddings(id TEXT PRIMARY KEY,data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS members(wedding TEXT REFERENCES weddings(id),user TEXT REFERENCES users(id),role TEXT NOT NULL, PRIMARY KEY(wedding,user));
  CREATE TABLE IF NOT EXISTS invites(hash TEXT PRIMARY KEY,wedding TEXT REFERENCES weddings(id),email TEXT NOT NULL,role TEXT NOT NULL,expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY,wedding TEXT NOT NULL REFERENCES weddings(id), kind TEXT NOT NULL,data TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS records_scope ON records(wedding,kind);
  CREATE TABLE IF NOT EXISTS initial_access(id INTEGER PRIMARY KEY CHECK(id=1), hash TEXT NOT NULL, expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS catalog_entries(id TEXT PRIMARY KEY, owner TEXT REFERENCES users(id), data TEXT NOT NULL, status TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS catalog_posts(id TEXT PRIMARY KEY, provider TEXT NOT NULL REFERENCES catalog_entries(id),
    author TEXT NOT NULL REFERENCES users(id), data TEXT NOT NULL, status TEXT NOT NULL, created TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS catalog_posts_provider ON catalog_posts(provider,status,created DESC);
  CREATE TABLE IF NOT EXISTS guest_invites(
    wedding TEXT REFERENCES weddings(id), guest TEXT PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
    hash TEXT UNIQUE NOT NULL, data TEXT NOT NULL, responded INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS wedding_settings(wedding TEXT REFERENCES weddings(id), key TEXT, data TEXT NOT NULL, PRIMARY KEY(wedding,key));
  CREATE TABLE IF NOT EXISTS preferences(user TEXT PRIMARY KEY REFERENCES users(id), theme TEXT NOT NULL DEFAULT 'journey', plan TEXT NOT NULL DEFAULT 'free');
  CREATE TABLE IF NOT EXISTS activity(
    id INTEGER PRIMARY KEY, wedding TEXT NOT NULL REFERENCES weddings(id), kind TEXT NOT NULL,
    operation TEXT NOT NULL, name TEXT NOT NULL, response TEXT, created TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS activity_scope ON activity(wedding,id DESC);
  CREATE TRIGGER IF NOT EXISTS activity_record_insert AFTER INSERT ON records
    WHEN new.kind IN ('guest','supplier','task','event','payment','scenario','file')
    BEGIN
      INSERT INTO activity(wedding,kind,operation,name,response) VALUES
      (new.wedding,new.kind,'add',json_extract(new.data,'$.name'),json_extract(new.data,'$.rsvp'));
    END;
  CREATE TRIGGER IF NOT EXISTS activity_record_update AFTER UPDATE OF data ON records WHEN new.data<>old.data
    BEGIN
      INSERT INTO activity(wedding,kind,operation,name,response) VALUES
      (new.wedding,new.kind,'edit',json_extract(new.data,'$.name'),
       CASE WHEN new.kind='guest' AND json_extract(new.data,'$.rsvp') IS NOT json_extract(old.data,'$.rsvp')
         THEN json_extract(new.data,'$.rsvp') END);
    END;
  CREATE TRIGGER IF NOT EXISTS activity_record_delete AFTER DELETE ON records
    BEGIN
      INSERT INTO activity(wedding,kind,operation,name) VALUES (old.wedding,old.kind,'remove',json_extract(old.data,'$.name'));
    END;
  CREATE TRIGGER IF NOT EXISTS activity_wedding_update AFTER UPDATE OF data ON weddings WHEN new.data<>old.data
    BEGIN
      INSERT INTO activity(wedding,kind,operation,name) VALUES (new.id,'wedding','edit',json_extract(new.data,'$.name'));
    END;
  CREATE TRIGGER IF NOT EXISTS activity_retention AFTER INSERT ON activity
    BEGIN
      DELETE FROM activity WHERE wedding=new.wedding AND id <= (
        SELECT id FROM activity WHERE wedding=new.wedding ORDER BY id DESC LIMIT 1 OFFSET 100
      );
    END;
  ${schemaVersion < 4 ? 'PRAGMA user_version=4;' : ''}
  COMMIT;
`);
const hash = value => createHash('sha256').update(value).digest('hex');
const random = () => randomBytes(32).toString('base64url');
const derive = promisify(scrypt);
const passwordSettings = {N:32768,r:8,p:3,maxmem:64*1024*1024};
const passwordKey = (password,salt,legacy=false) =>
  legacy ? derive(password,salt,64) : derive(password,salt,64,passwordSettings);
const digestPassword = async (password,salt) => 's2:'+(await passwordKey(password,salt)).toString('hex');
const noAccounts = () => !get('SELECT 1 FROM users LIMIT 1');
const get = (sql,...args) => db.prepare(sql).get(...args);
const all = (sql,...args) => db.prepare(sql).all(...args);
const run = (sql,...args) => db.prepare(sql).run(...args);
const unpack = row => ({...JSON.parse(row.data),id:row.id});
for(const item of catalogSeed) run('INSERT OR IGNORE INTO catalog_entries VALUES(?,NULL,?,?)',item.id,JSON.stringify({...item,consulted,confidence:'Fuente oficial'}),'published');
const moderators=new Set((process.env.CATALOG_MODERATORS??'').split(',').map(id=>id.trim()).filter(Boolean));
const canModerate=user=>!!user&&(preview||moderators.has(user.id));
const publicProviders = () => all("SELECT id,data FROM catalog_entries WHERE status='published' ORDER BY rowid DESC LIMIT 300").map(row=>{const {flags,...data}=unpack(row);return data;});
const publishedPosts = id => all("SELECT id,data,created FROM catalog_posts WHERE provider=? AND status='published' ORDER BY created DESC LIMIT 100",id)
  .map(row=>{const {flags,...data}=unpack(row);return {...data,created:row.created,confidence:'Aportación no verificada'};});
function communityStats(id){
  const rows=all("SELECT author,data FROM catalog_posts WHERE provider=? AND status='published' ORDER BY created DESC LIMIT 500",id);
  const latest=new Map();
  for(const row of rows) {
    const data=JSON.parse(row.data);
    if(data.type==='quote'&&data.perPerson>0&&!latest.has(row.author)) latest.set(row.author,data.perPerson);
  }
  return {count:latest.size,median:latest.size>=3?median([...latest.values()]):null};
}
const fail = (status,message) => { throw Object.assign(new Error(message),{status}); };
const check = (condition,message) => {if (!condition) fail(400,message);};
const tx = fn => {
  db.exec('BEGIN IMMEDIATE');
  try {const result = fn(); db.exec('COMMIT'); return result;}
  catch (error) {db.exec('ROLLBACK'); throw error;}
};
const emailOf = value => {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  check(email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Introduce un correo válido.');
  return email;
};
const numbers = new Set(['limit','headcount','fixed','per','minimum','extras','vat','deposit','contract','capacity','amount']);
const roles = ['owner','editor','viewer'];
function validate(kind,input) {
  const data = {};
  for (const key of Object.keys(fields[kind])) {
    const value = input[key];
    if (key === 'done') {data.done = value === true; continue;}
    if (value == null || value === '') continue;
    if (key === 'choices') {
      check(typeof value === 'object' && !Array.isArray(value) && Object.entries(value).every(([cat,id])=>cat.length > 0 && cat.length <= 162 && typeof id === 'string'),'Alternativas inválidas.');
    } else if (numbers.has(key)) {
      check(typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= (key === 'vat' ? 100 : ['capacity','headcount'].includes(key) ? 100000 : 100000000),'Revisa los importes y cantidades.');
      check(value === Number(value.toFixed(['capacity','headcount'].includes(key) ? 0 : 2)),'Revisa los decimales.');
    } else {
      check(typeof value === 'string' && value.length <= (key === 'content' ? 2800000 : key === 'name' ? 160 : 4000),'Revisa la longitud de los campos.');
    }
    data[key] = typeof value === 'string' ? value.trim() : value;
  }
  check(data.name,'El nombre es obligatorio.');
  if (data.date || data.deadline) {
    for (const day of [data.date,data.deadline].filter(Boolean)) {
      const parsed = new Date(day + 'T00:00:00Z');
      check(/^\d{4}-\d{2}-\d{2}$/.test(day) && !isNaN(parsed) && parsed.toISOString().slice(0,10) === day,'Fecha inválida.');
    }
  }
  if (kind === 'supplier' && data.category !== 'Pazo') {
    for (const key of ['external','compatible']) delete data[key];
  }
  if (data.time) check(/^([01]\d|2[0-3]):[0-5]\d$/.test(data.time),'Hora inválida.');
  if (kind === 'supplier') {
    check(data.category && data.category.length<=80 && (!data.service||data.service.length<=80) && states.includes(data.state),'Selecciona categoría y estado.');
    for(const [key,values] of Object.entries({contactStage:['Pendiente','Contactado','Respuesta'],negotiationStage:['Pendiente','Comparando','Oferta recibida'],bookingStage:['Sin decisión','Reservado','Contratado','Descartado'],paymentStage:['Pendiente','Anticipo','Pagado']})) {
      if(data[key]) check(values.includes(data[key]),'Estado inválido.');
    }
    if(data.includes) check(!includedServices(data).includes(serviceKey(data)),'Un paquete no puede incluir su propio servicio.');
    if (data.external) check(['Sí','No','Desconocido'].includes(data.external),'Indica si admite catering externo.');
    if (committedStates.includes(supplierState(data))) check(data.contract != null,'Indica el importe acordado con IVA, aunque sea 0.');
  }
  if (kind === 'task') check(phases.includes(data.phase) && categories.includes(data.category),'Selecciona fase y categoría.');
  if (kind === 'event') check(data.date,'La fecha es obligatoria.');
  if (kind === 'guest') check(rsvp.includes(data.rsvp),'Selecciona el RSVP.');
  if (kind === 'payment') check(data.amount > 0 && data.date && data.supplier,'Indica proveedor, fecha e importe positivo.');
  if (kind === 'file') check(data.supplier && /^[A-Za-z0-9+/]+={0,2}$/.test(data.content ?? '') && Buffer.from(data.content,'base64').length <= 2*1024*1024,'Selecciona un archivo de hasta 2 MB.');
  return data;
}
function setSession(res,id,previous) {
  const token = random();
  if (previous) run('DELETE FROM sessions WHERE hash=?',previous.hash);
  run('DELETE FROM sessions WHERE expires<=?',Date.now());
  run('INSERT INTO sessions VALUES(?,?,?)',hash(token),id,Date.now()+604800000);
  res.setHeader('Set-Cookie',cookie(token,604800));
}
const cookieName = secure ? '__Host-wedding' : preview ? 'wedding-preview' : 'wedding';
const cookie = (token,age) => cookieName+'='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+age+(secure?'; Secure':'');
function userOf(req) {
  const name = cookieName;
  const token = (req.headers.cookie ?? '').split(/;\s*/).find(entry => entry.startsWith(name+'='))?.slice(name.length+1);
  if (token?.length === 43) return get('SELECT users.id, email, sessions.hash FROM sessions JOIN users ON users.id=sessions.user WHERE hash=? AND expires>?',hash(token),Date.now());
}
const attempts = new Map();
function throttle(key, limit, window) {
  const now = Date.now();
  if (attempts.size >= 10000) for (const [name,v] of attempts) if (v.until <= now) attempts.delete(name);
  if (attempts.size >= 10000 && !attempts.has(key)) fail(429,'Inténtalo en unos minutos.');
  const old = attempts.get(key);
  const entry = old?.until > now ? old : {count:0,until:now+window};
  attempts.set(key,entry);
  if (++entry.count > limit) fail(429,'Demasiados intentos. Vuelve a intentarlo más tarde.');
}
const inviteOf = token => typeof token === 'string' && token.length === 43 && get('SELECT * FROM invites WHERE hash=? AND expires>?',hash(token),Date.now());
const record = (w,id,kind) => get('SELECT id,data FROM records WHERE wedding=? AND id=? AND kind=?',w,id,kind);
function records(w) {
  return all("SELECT id,kind,CASE WHEN kind='file' THEN json_remove(data,'$.content') ELSE data END AS data FROM records WHERE wedding=? ORDER BY rowid",w);
}
function add(w,kind,data,id=randomUUID()) {
  run('INSERT INTO records VALUES(?,?,?,?)',id,w,kind,JSON.stringify(data));
  return id;
}
function clearAlternatives(w,id) {
  for (const entry of all("SELECT id,data FROM records WHERE wedding=? AND kind='scenario'",w)) {
    const scenario = JSON.parse(entry.data);
    const choices = Object.entries(scenario.choices ?? {});
    if (!choices.some(([,value])=>value===id)) continue;
    scenario.choices = Object.fromEntries(choices.filter(([,value])=>value!==id));
    run('UPDATE records SET data=? WHERE id=? AND wedding=?',JSON.stringify(scenario),entry.id,w);
  }
}
const setting = (w,key,fallback) => JSON.parse(get('SELECT data FROM wedding_settings WHERE wedding=? AND key=?',w,key)?.data ?? JSON.stringify(fallback));
const saveSetting = (w,key,data) => run('INSERT INTO wedding_settings VALUES(?,?,?) ON CONFLICT(wedding,key) DO UPDATE SET data=excluded.data',w,key,JSON.stringify(data));
function accountPreferences(user) {
  const stored = get('SELECT theme,plan FROM preferences WHERE user=?',user);
  const plan = stored?.plan === 'pro' ? 'pro' : 'free';
  const allowed = themes.filter(theme => !theme.pro || plan === 'pro' || preview);
  const theme = allowed.some(item => item.id === stored?.theme) ? stored.theme : defaultTheme;
  return {theme,plan,availableThemes:allowed.map(item => item.id),features:{
    premiumThemes:plan==='pro'||preview,premiumInvitations:plan==='pro'||preview
  }};
}
function example(w) {
  const p = add(w,'supplier',{name:'Pazo da Brétema · ficticio',category:'Pazo',state:'Presupuesto recibido',fixed:4200,vat:21,external:'Sí',compatible:'Catering Atlántico · ficticio',capacity:140});
  const alt = add(w,'supplier',{name:'Pazo da Fonte · ficticio',category:'Pazo',state:'Contactado',fixed:3900,vat:21,external:'Desconocido',capacity:90});
  const c = add(w,'supplier',{name:'Catering Atlántico · ficticio',category:'Catering',state:'Preseleccionado',per:105,minimum:8500,extras:350,vat:10});
  add(w,'scenario',{name:'Pazo da Brétema',choices:{Pazo:p,Catering:c}});
  add(w,'scenario',{name:'Pazo da Fonte',choices:{Pazo:alt,Catering:c}});
  add(w,'task',{name:'Definir lista provisional',phase:'Planificación',category:'Otros',done:true});
  add(w,'task',{name:'Confirmar catering externo',phase:'Contratación',category:'Pazo',done:false});
  add(w,'task',{name:'Probar el menú',phase:'Preparativos',category:'Catering',done:false});
  add(w,'guest',{name:'Invitada de ejemplo',rsvp:'Confirmado'});
}
function previewWedding(res) {
  const user = randomUUID();
  const wedding = randomUUID();
  const email = 'demo-'+user+'@example.invalid';
  const dateFromNow = days => new Date(Date.now()+86400000*days).toISOString().slice(0,10);
  tx(()=>{
    run('INSERT INTO users VALUES(?,?,?,?)',user,email,random(),'!preview');
    run('INSERT INTO weddings VALUES(?,?)',wedding,JSON.stringify({
      name:'Clara y Mateo',place:'A Coruña',date:dateFromNow(248),limit:24000,headcount:100,demo:true
    }));
    run('INSERT INTO members VALUES(?,?,?)',wedding,user,'owner');
    example(wedding);
    add(wedding,'task',{name:'Preparar la lista de música',phase:'Preparativos',category:'Música',done:false,date:dateFromNow(14)});
    add(wedding,'event',{name:'Visita al pazo',date:dateFromNow(9),time:'17:30',place:'A Coruña'});
    add(wedding,'guest',{name:'Lucía · ejemplo',rsvp:'Confirmado'});
    add(wedding,'guest',{name:'Dani · ejemplo',rsvp:'Pendiente'});
    setSession(res,user,null);
  });
  return {email,preview:true,setupRequired:false,canModerate:true,...accountPreferences(user)};
}
const staticFiles = {
  '/':['index.html','text/html; charset=utf-8'], '/style.css':['style.css','text/css; charset=utf-8'],
  '/app.js':['app.js','text/javascript; charset=utf-8'], '/model.js':['model.js','text/javascript; charset=utf-8'],
  '/catalog.js':['catalog.js','text/javascript; charset=utf-8'],
  '/room.js':['room.js','text/javascript; charset=utf-8'], '/room-data.js':['room-data.js','text/javascript; charset=utf-8'],
  '/invitation.js':['invitation.js','text/javascript; charset=utf-8'],
  '/guest-data.js':['guest-data.js','text/javascript; charset=utf-8'], '/guest-grid.js':['guest-grid.js','text/javascript; charset=utf-8'],
  '/themes.js':['themes.js','text/javascript; charset=utf-8'], '/dashboard.js':['dashboard.js','text/javascript; charset=utf-8'],
  '/editorial.webp':['editorial.webp','image/webp'], '/botanical.webp':['botanical.webp','image/webp'],
  '/manifest.webmanifest':['manifest.webmanifest','application/manifest+json'], '/sw.js':['sw.js','text/javascript'],
  '/icon-192.png':['icon-192.png','image/png'], '/icon-512.png':['icon-512.png','image/png'], '/offline.html':['offline.html','text/html; charset=utf-8']
};
const assets = Object.fromEntries(Object.entries(staticFiles).map(([path,[file,mime]])=>[path,[readFileSync(new URL('./public/'+file,import.meta.url)),mime]]));
const reply = (res,status,data) => {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(data));
};
async function body(req) {
  check(req.headers['content-type']?.split(';')[0] === 'application/json','Se requiere JSON.');
  let bytes = 0;
  const chunks = [];
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 3000000) fail(413,'Solicitud demasiado grande.');
    chunks.push(chunk);
  }
  let result;
  try {result = JSON.parse(Buffer.concat(chunks));} catch {fail(400,'JSON inválido.');}
  check(result && typeof result === 'object' && !Array.isArray(result),'Formulario inválido.');
  return result;
}
async function handle(req,res) {
  const path = new URL(req.url,origin).pathname.replace(/\/+$/,'') || '/';
  const method = req.method;
  const asset = ['/setup','/login','/rsvp','/catalogo'].includes(path) ? assets['/'] : assets[path];
  if (['GET','HEAD'].includes(method) && asset) {
    const [data,mime] = asset;
    res.writeHead(200,{'Content-Type':mime,'Content-Length':data.length});
    return res.end(method === 'HEAD' ? undefined : data);
  }
  if (['GET','HEAD'].includes(method) && path === '/healthz') {
    get('SELECT 1 FROM weddings LIMIT 1'); return reply(res,200,{ok:true});
  }
  if (!path.startsWith('/api/')) fail(404,'Página inexistente.');
  const write = method !== 'GET';
  if (write && req.headers.origin !== origin) fail(403,'Origen de solicitud inválido.');
  const user = userOf(req);
  const send = data => reply(res,200,data);
  if (method==='POST'&&['/api/rsvp/view','/api/rsvp/respond'].includes(path)) {
    throttle('rsvp:'+(production?req.headers['x-forwarded-for']?.split(',').at(-1)?.trim()??req.socket.remoteAddress:req.socket.remoteAddress),90,600000);
    const input=await body(req);
    if(typeof input.token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(input.token)) fail(404,'Esta invitación no está disponible.');
    const invite=get('SELECT * FROM guest_invites WHERE hash=?',hash(input.token));
    if(!invite) fail(404,'Esta invitación no está disponible.');
    const guest=unpack(record(invite.wedding,invite.guest,'guest'));
    const settings=JSON.parse(invite.data);
    const config=setting(invite.wedding,'guests',[]);
    const wedding=unpack(get('SELECT * FROM weddings WHERE id=?',invite.wedding));
    if(path.endsWith('/view')) return send({settings,wedding:{name:wedding.name,date:wedding.date,place:wedding.place},
      ...invitationView(settings,guest,config),locked:!!invite.responded&&!settings.editable});
    if(invite.responded&&!settings.editable) fail(409,'Ya enviaste tu respuesta.');
    const result=responseFor(input,settings,guest,config,check);
    return send(tx(()=>{
      run('UPDATE records SET data=? WHERE wedding=? AND id=?',JSON.stringify(result),invite.wedding,invite.guest);
      run('UPDATE guest_invites SET responded=1 WHERE guest=?',invite.guest);
      return {ok:true};
    }));
  }
  if(path==='/api/catalog'&&method==='GET') return send(publicProviders());
  const [, , catalogScope, provider, catalogAction]=path.split('/');
  if(catalogScope==='catalog'&&provider&&['posts','stats'].includes(catalogAction)&&method==='GET'){
    if(!get("SELECT 1 FROM catalog_entries WHERE id=? AND status='published'",provider)) fail(404,'Proveedor no disponible.');
    return send(catalogAction==='stats'?communityStats(provider):publishedPosts(provider));
  }
  if (path === '/api/session' && method === 'GET') {
    return send({email:user?.email,setupRequired:noAccounts(),...(preview?{preview:true}:{}),
      ...(user?{...accountPreferences(user.id),canModerate:canModerate(user)}:{})});
  }
  if (preview && path === '/api/preview' && method === 'POST') {
    if (user) return send({email:user.email,preview:true,setupRequired:false,canModerate:true,...accountPreferences(user.id)});
    throttle('preview',60,600000);
    return send(previewWedding(res));
  }
  if (path === '/api/preferences' && method === 'PUT' && user) {
    const {theme} = await body(req);
    if (!userOf(req)) fail(401,'Tu sesión ha caducado.');
    const account = accountPreferences(user.id);
    if (!account.availableThemes.includes(theme)) fail(403,'Este tema requiere el plan Pro.');
    run('INSERT INTO preferences(user,theme) VALUES(?,?) ON CONFLICT(user) DO UPDATE SET theme=excluded.theme',user.id,theme);
    return send(accountPreferences(user.id));
  }
  if (method === 'POST' && ['/api/register','/api/login','/api/setup'].includes(path)) {
    const client = production ? (req.headers['x-forwarded-for']?.split(',').at(-1)?.trim() || req.socket.remoteAddress) : req.socket.remoteAddress;
    throttle('ip:'+client,40,600000);
    const input = await body(req);
    const email = emailOf(input.email);
    throttle('email:'+email,10,600000);
    const password = input.password;
    check(typeof password === 'string' && password.length >= 12 && password.length <= 128,'Usa entre 12 y 128 caracteres de contraseña.');
    if (path === '/api/setup') {
      check(input.confirmation === password,'Las contraseñas deben coincidir.');
      const invalid = () => fail(403,'La invitación inicial no es válida, ya se usó o ha caducado. Si aún necesitas acceso, solicita un enlace nuevo.');
      if (!noAccounts() || typeof input.token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(input.token)) invalid();
      const fingerprint = hash(input.token);
      if (!get('SELECT 1 FROM initial_access WHERE id=1 AND hash=? AND expires>?',fingerprint,Date.now())) invalid();
      const id = randomUUID();
      const salt = random();
      const key = await digestPassword(password,salt);
      tx(()=>{
        if (!noAccounts() || !run('DELETE FROM initial_access WHERE id=1 AND hash=? AND expires>?',fingerprint,Date.now()).changes) invalid();
        run('INSERT INTO users VALUES(?,?,?,?)',id,email,salt,key);
        setSession(res,id,user);
      });
      return send({email,setupRequired:false});
    }
    const existing = get('SELECT * FROM users WHERE email=?',email);
    if (path === '/api/register') {
      check(!noAccounts() && inviteOf(input.invite)?.email === email,'Hace falta una invitación válida para este correo.');
      check(!existing,'No se pudo crear la cuenta. Si ya tienes acceso, inicia sesión.');
      const id = randomUUID();
      const salt = random();
      const key = await digestPassword(password,salt);
      tx(()=>{
        if (inviteOf(input.invite)?.email !== email) fail(403,'La invitación ya no está disponible.');
        if (!run('INSERT OR IGNORE INTO users VALUES(?,?,?,?)',id,email,salt,key).changes) fail(409,'No se pudo crear la cuenta.');
        setSession(res,id,user);
      });
    } else {
      const legacy = !!existing && /^[a-f0-9]{128}$/.test(existing.password);
      const encoded = existing?.password.startsWith('s2:') ? existing.password.slice(3) : legacy ? existing.password : null;
      const key = await passwordKey(password,existing?.salt ?? 'invalid-account-salt',legacy);
      if (!encoded || !timingSafeEqual(key,Buffer.from(encoded,'hex'))) fail(401,'Correo o contraseña incorrectos.');
      tx(()=>setSession(res,existing.id,user));
    }
    return send({email,setupRequired:false});
  }
  if (!user) fail(401,'Inicia sesión.');
  if(catalogScope==='catalog'){
    if(path==='/api/catalog/moderation'){
      if(!canModerate(user)) fail(403,'Se requiere permiso de moderación.');
      if(method==='GET') return send({
        providers:all("SELECT id,data FROM catalog_entries WHERE status='pending' ORDER BY rowid LIMIT 100").map(unpack),
        posts:all("SELECT id,data,provider FROM catalog_posts WHERE status='pending' ORDER BY created LIMIT 150").map(row=>({...unpack(row),provider:row.provider}))
      });
      if(method==='POST'){
        const {id,kind,decision}=await body(req);
        if(!userOf(req)) fail(401,'Tu sesión ha caducado.');
        check(typeof id==='string'&&['provider','post'].includes(kind)&&['published','rejected'].includes(decision),'Decisión inválida.');
        const table=kind==='provider'?'catalog_entries':'catalog_posts';
        return send(tx(()=>{
          const item=get('SELECT data,status FROM '+table+' WHERE id=?',id);
          if(!item||item.status!=='pending') fail(409,'La aportación ya no está en revisión.');
          if(decision==='published') check(!JSON.parse(item.data).flags?.includes('Posibles datos privados'),'Rechaza y solicita una versión sin datos privados.');
          run('UPDATE '+table+' SET status=? WHERE id=?',decision,id);
          return {ok:true};
        }));
      }
    }
    if(path==='/api/catalog'&&method==='POST'){
      const input=await body(req);
      check(userOf(req)&&input.consent===true,'Confirma que quieres publicar una ficha de proveedor.');
      const data=providerData(input,check);
      throttle('catalog:'+user.id,12,600000);
      const old=all("SELECT id,data FROM catalog_entries WHERE status IN ('published','pending')").map(unpack)
        .find(item=>normalize(item.name)===normalize(data.name)&&(normalize(item.location)===normalize(data.location)||
          (item.source&&data.source&&domainOf(item.source)===domainOf(data.source))));
      if(old) fail(409,'Ya existe una ficha similar: '+old.name);
      const id=randomUUID();
      run('INSERT INTO catalog_entries VALUES(?,?,?,?)',id,user.id,JSON.stringify({...data,confidence:'Aportación no verificada',flags:communityFlags(data)}),'pending');
      return send({id});
    }
    if(provider&&catalogAction==='posts'&&method==='POST'){
      const input=await body(req);
      check(userOf(req),'Tu sesión ha caducado.');
      if(!get("SELECT 1 FROM catalog_entries WHERE id=? AND status='published'",provider)) fail(404,'Proveedor no disponible.');
      throttle('catalog:'+user.id,12,600000);
      const data=contributionData(input,check);
      const since=new Date(Date.now()-86400000).toISOString();
      const recent=all("SELECT data FROM catalog_posts WHERE author=? AND provider=? AND status NOT IN ('withdrawn','rejected') LIMIT 100",user.id,provider)
        .map(row=>{const {flags,...entry}=JSON.parse(row.data);return entry;});
      const submissionCount=get('SELECT count(*) AS n FROM catalog_posts WHERE author=? AND created>?',user.id,since).n;
      const flags=communityFlags(data,{recent,submissionCount,reference:communityStats(provider).median});
      const id=randomUUID();
      run('INSERT INTO catalog_posts VALUES(?,?,?,?,?,?)',id,provider,user.id,JSON.stringify({...data,flags}),'pending',new Date().toISOString());
      return send({id});
    }
    if(path==='/api/catalog/mine'&&method==='GET') return send({
      providers:all('SELECT id,data,status FROM catalog_entries WHERE owner=? ORDER BY rowid DESC LIMIT 100',user.id).map(row=>({...unpack(row),status:row.status})),
      posts:all('SELECT id,data,status,provider FROM catalog_posts WHERE author=? ORDER BY rowid DESC LIMIT 200',user.id).map(row=>({...unpack(row),status:row.status,provider:row.provider}))
    });
    if(provider&&['post','provider'].includes(catalogAction)&&method==='DELETE'){
      const result=catalogAction==='post'?run("UPDATE catalog_posts SET status='withdrawn' WHERE id=? AND author=?",provider,user.id):
        run("UPDATE catalog_entries SET status='withdrawn' WHERE id=? AND owner=?",provider,user.id);
      if(!result.changes) fail(404,'Aportación inexistente.');
      return send({ok:true});
    }
  }
  if (path === '/api/logout' && method === 'POST') {
    run('DELETE FROM sessions WHERE hash=?',user.hash);
    res.setHeader('Set-Cookie',cookie('',0)); return send({ok:true});
  }
  if (path === '/api/accept' && method === 'POST') {
    const {token} = await body(req);
    return send(tx(()=>{
      const invite = inviteOf(token);
      if (!invite || invite.email !== user.email) fail(403,'Invitación caducada, usada o asociada a otro correo.');
      run('INSERT OR IGNORE INTO members VALUES(?,?,?)',invite.wedding,user.id,invite.role);
      run('DELETE FROM invites WHERE hash=?',invite.hash);
      return {id:invite.wedding};
    }));
  }
  if (path === '/api/weddings') {
    if (method === 'GET') return send(all('SELECT weddings.id,data,role FROM weddings JOIN members ON weddings.id=members.wedding WHERE members.user=? ORDER BY weddings.rowid',user.id).map(row=>({...unpack(row),role:row.role})));
    if (method === 'POST') {
      const input = await body(req);
      const demo = input.demo === true;
      const data = demo ? {name:'Boda de ejemplo',place:'A Coruña · ejemplo',limit:24000,headcount:100,demo} : validate('wedding',input);
      const id = randomUUID();
      tx(()=>{
        if (demo && get("SELECT 1 FROM weddings JOIN members ON weddings.id=members.wedding WHERE members.user=? AND json_extract(data,'$.demo')=1",user.id)) fail(409,'Ya tienes una boda de ejemplo.');
        run('INSERT INTO weddings VALUES(?,?)',id,JSON.stringify(data));
        run('INSERT INTO members VALUES(?,?,?)',id,user.id,'owner');
        if (demo) example(id);
      });
      return send({id});
    }
  }
  const [, , scope,w,kind,id] = path.split('/');
  if (scope !== 'w' || !w) fail(404,'Página inexistente.');
  const membership = () => get('SELECT role FROM members WHERE wedding=? AND user=?',w,user.id);
  const member = membership();
  async function scopedBody() {
    const input = await body(req);
    if (!userOf(req) || membership()?.role !== member.role) fail(403,'Tu acceso ha cambiado. Vuelve a abrir la boda.');
    return input;
  }
  if (!member) fail(404,'Boda inexistente.');
  if (write && member.role === 'viewer') fail(403,'Tienes acceso de lectura.');
  if (!kind && method === 'GET') {
    return send({wedding:unpack(get('SELECT * FROM weddings WHERE id=?',w)), role:member.role,
      guestColumns:setting(w,'guests',[]),
      records:records(w).map(row=>({...unpack(row),kind:row.kind})),
      activity:all('SELECT kind,operation,name,response,created FROM activity WHERE wedding=? ORDER BY id DESC LIMIT 12',w)});
  }
  if (!kind && method === 'PUT') {
    const data = validate('wedding',await scopedBody());
    if (get("SELECT json_extract(data,'$.demo') AS demo FROM weddings WHERE id=?",w).demo) data.demo = true;
    run('UPDATE weddings SET data=? WHERE id=?',JSON.stringify(data),w);
    return send({ok:true});
  }
  if(kind==='room'){
    const fallback={name:'Salón',items:[],assignments:[],reference:'',rev:0};
    const guests=()=>all("SELECT id,data FROM records WHERE wedding=? AND kind='guest'",w).map(unpack);
    if(method==='GET'){
      const layout=setting(w,'room',fallback);
      const existing=new Set(guests().map(guest=>guest.id));
      layout.assignments=layout.assignments.filter(item=>existing.has(item.guest));
      return send(layout);
    }
    if(method==='PUT'){
      const input=await scopedBody();
      return send(tx(()=>{
        const old=setting(w,'room',fallback);
        if(input.rev!==old.rev) fail(409,'El plano cambió en otra sesión. Vuelve a abrirlo antes de guardar.');
        const people=guests();
        const result={...saveRoom(input,people,check),rev:old.rev+1};
        const assign=(layout,guest)=>layout.items.find(table=>table.id===layout.assignments.find(row=>row.guest===guest.id)?.table)?.name;
        for(const person of people){
          const before=assign(old,person),after=assign(result,person);
          if(after===person.table||(!after&&(!before||before!==person.table))) continue;
          if(after) person.table=after;else delete person.table;
          const id=person.id;delete person.id;
          run('UPDATE records SET data=? WHERE wedding=? AND id=?',JSON.stringify(person),w,id);
        }
        saveSetting(w,'room',result);
        return result;
      }));
    }
  }
  if(kind==='guest-invitations'){
    if(method==='GET') return send(all('SELECT guest,data,responded FROM guest_invites WHERE wedding=?',w).map(item=>({...item,data:JSON.parse(item.data)})));
    if(member.role!=='owner') fail(403,'Solo el propietario publica o revoca enlaces de invitados.');
    check(typeof id==='string'&&record(w,id,'guest'),'Invitado inexistente.');
    if(method==='POST'){
      const input=await scopedBody();
      if(!record(w,id,'guest')) fail(404,'Invitado inexistente.');
      const config=invitationSettings(input,setting(w,'guests',[]),accountPreferences(user.id).features.premiumInvitations,check);
      const token=random();
      run('INSERT INTO guest_invites(wedding,guest,hash,data) VALUES(?,?,?,?) ON CONFLICT(guest) DO UPDATE SET hash=excluded.hash,data=excluded.data',w,id,hash(token),JSON.stringify(config));
      return send({link:origin+'/rsvp#'+token});
    }
    if(method==='DELETE'){
      run('DELETE FROM guest_invites WHERE wedding=? AND guest=?',w,id);
      return send({ok:true});
    }
  }
  if(kind==='guest-review'&&id&&method==='PUT'){
    const entry=record(w,id,'guest');
    if(!entry) fail(404,'Invitado inexistente.');
    const guest=unpack(entry);delete guest.id;delete guest.reviewPending;
    run('UPDATE records SET data=? WHERE wedding=? AND id=?',JSON.stringify(guest),w,id);
    return send({ok:true});
  }
  if (kind === 'guest-columns' && method === 'PUT') {
    const columns=guestConfig(await scopedBody(),check);
    saveSetting(w,'guests',columns);
    return send(columns);
  }
  if (kind === 'guest-batch' && method === 'POST') {
    const {rows=[],remove=[]}=await scopedBody();
    check(Array.isArray(rows)&&Array.isArray(remove)&&rows.length+remove.length<=500,'El límite por operación es de 500 filas.');
    const config=setting(w,'guests',[]);
    return send(tx(()=>{
      for (const id of remove) {
        check(typeof id==='string'&&record(w,id,'guest'),'La fila ya no está disponible.');
        run("DELETE FROM records WHERE wedding=? AND id=? AND kind='guest'",w,id);
      }
      return rows.map(row=>{
        const previous=row?.id&&typeof row.id==='string'&&record(w,row.id,'guest');
        check(row&&!Array.isArray(row)&&typeof row==='object'&&(!row.id||previous),'La fila ya no está disponible.');
        const data=guestPatch(row.values,previous?unpack(previous):{},config,check);
        const id=previous?.id??add(w,'guest',data);
        if(previous) run('UPDATE records SET data=? WHERE wedding=? AND id=?',JSON.stringify(data),w,id);
        return {...data,id,kind:'guest'};
      });
    }));
  }
  if (kind === 'access') {
    if (member.role !== 'owner') fail(403,'Solo el propietario gestiona accesos.');
    if (method === 'GET') {
      return send({
        members:all('SELECT users.id,email,role FROM members JOIN users ON members.user=users.id WHERE wedding=?',w),
        invites:all('SELECT email,role,expires FROM invites WHERE wedding=? AND expires>?',w,Date.now())
      });
    }
    if (method === 'POST') {
      const input = await scopedBody();
      const email = emailOf(input.email);
      check(roles.slice(1).includes(input.role),'Permiso inválido.');
      const token = random();
      tx(()=>{
        run('DELETE FROM invites WHERE wedding=? AND (email=? OR expires<=?)',w,email,Date.now());
        run('INSERT INTO invites VALUES(?,?,?,?,?)',hash(token),w,email,input.role,Date.now()+604800000);
      });
      return send({link:origin+'/#invitation='+token});
    }
    if (method === 'DELETE' && id) {
      const input = await scopedBody();
      if (id === 'invite') run('DELETE FROM invites WHERE wedding=? AND email=?',w,emailOf(input.email));
      else run("DELETE FROM members WHERE wedding=? AND user=? AND role<>'owner'",w,id);
      return send({ok:true});
    }
  }
  if (!Object.hasOwn(fields,kind ?? '') || kind === 'wedding') fail(404,'Tipo inexistente.');
  if (kind === 'file' && id && method === 'GET') {
    const item = record(w,id,kind);
    if (!item) fail(404,'Archivo inexistente.');
    const data = unpack(item);
    res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(data.name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16))});
    return res.end(Buffer.from(data.content,'base64'));
  }
  if (method === 'DELETE' && id) {
    tx(()=>{
      if (!record(w,id,kind)) fail(404,'Registro inexistente.');
      if (kind === 'supplier') {
        if (get("SELECT 1 FROM records WHERE wedding=? AND kind IN ('payment','file') AND json_extract(data,'$.supplier')=?",w,id)) fail(409,'Retira antes los pagos y adjuntos asociados.');
        clearAlternatives(w,id);
      }
      run('DELETE FROM records WHERE wedding=? AND id=? AND kind=?',w,id,kind);
    });
    return send({ok:true});
  }
  if ((method === 'POST' && !id) || (method === 'PUT' && id)) {
    const input = await scopedBody();
    return send(tx(()=>{
      const data = kind==='guest' ? guestPatch(input,id&&record(w,id,kind)?unpack(record(w,id,kind)):{},setting(w,'guests',[]),check) : validate(kind,input);
      const previous = id && record(w,id,kind);
      if (id && !previous) fail(404,'Registro inexistente.');
      if (data.supplier) check(record(w,data.supplier,'supplier'),'El proveedor debe pertenecer a esta boda.');
      if (kind === 'scenario') {
        for (const [category,supplier] of Object.entries(data.choices ?? {})) {
          const entry = record(w,supplier,'supplier');
          check(entry && serviceKey(unpack(entry)) === category && supplierState(unpack(entry)) !== 'Descartado','La alternativa debe estar activa y pertenecer a su categoría.');
        }
      }
      if (kind === 'supplier') {
        if(data.catalogId&&(!previous||unpack(previous).catalogId!==data.catalogId))
          check(get("SELECT 1 FROM catalog_entries WHERE id=? AND status='published'",data.catalogId),'Proveedor comunitario desconocido.');
        if (id && (supplierState(data) === 'Descartado' || serviceKey(unpack(previous)) !== serviceKey(data))) clearAlternatives(w,id);
        const list = all("SELECT id,data FROM records WHERE wedding=? AND kind='supplier'",w).map(unpack);
        if(data.catalogId&&list.some(item=>item.id!==id&&item.catalogId===data.catalogId&&serviceKey(item)===serviceKey(data)))
          fail(409,'Este proveedor ya está en tus opciones para ese servicio.');
        if (committedStates.includes(supplierState(data))) check(!list.some(s=>s.id!==id && serviceKey(s)===serviceKey(data) && committedStates.includes(supplierState(s))),'Ya existe un compromiso para este servicio. Usa otro nombre de servicio si son complementarios.');
      }
      if (kind === 'file' && !id) check(get("SELECT COUNT(*) AS n FROM records WHERE wedding=? AND kind='file'",w).n < 50,'La boda admite hasta 50 adjuntos.');
      const key = id || add(w,kind,data);
      if (id) run('UPDATE records SET data=? WHERE id=? AND wedding=?',JSON.stringify(data),id,w);
      return {id:key};
    }));
  }
  fail(404,'Ruta inexistente.');
}
const server = http.createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Content-Type-Options','nosniff');
  const publicCard=/^\/rsvp\/*(?:\?|$)/.test(req.url);
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"+(publicCard?"; img-src 'self' https:; media-src https:":"; img-src 'self' data:"));
  handle(req,res).catch(error=>{
    if (res.headersSent) return res.destroy();
    if (!error.status) console.error(error);
    reply(res,error.status ?? 500,{error:error.status ? error.message : 'Error interno.'});
  });
});
server.requestTimeout = 30000;
server.listen(port,host,()=>console.log('Wedding Planner '+server.address().port));
