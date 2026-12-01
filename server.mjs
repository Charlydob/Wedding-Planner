import http from 'node:http';
import https from 'node:https';
import {isIP} from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import {architectureSource,recommendArchitectures} from './public/architecture.js';
import { categories, phases, states, committedStates, rsvp, fields, quote, serviceKey, supplierState, includedServices } from './public/model.js';
import { defaultTheme, themes } from './public/themes.js';
import { guestConfig, guestPatch } from './guest-service.mjs';
import { invitationSettings, invitationView, responseFor } from './invitation-service.mjs';
import {saveRoom} from './room-service.mjs';
import {readMedia,sendMedia} from './media.mjs';
import {mailEnabled,sendAccountLink} from './account-mail.mjs';
import {individualSeats} from './public/room-data.js';
import {catalogSeed,consulted} from './catalog-seed.mjs';
import {contributionData,providerData,normalize,domainOf,median,communityFlags} from './catalog-service.mjs';

const port = Number(process.env.PORT ?? 3047);
const origin = new URL(process.env.APP_ORIGIN ?? 'http://localhost:'+port).origin;
const secure = origin.startsWith('https:');
const production = process.env.NODE_ENV === 'production';
const host = process.env.HOST ?? '127.0.0.1';
const lanKey=process.env.WEDDING_LAN_KEY;
const lan=!production&&process.env.WEDDING_PREVIEW==='1'&&!!process.env.DB_PATH&&
  isIP(host)===4&&/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)&&origin==='https://'+host+':'+port&&
  !!process.env.WEDDING_TLS_CERT&&!!process.env.WEDDING_TLS_KEY&&typeof lanKey==='string'&&lanKey.length>=32;
const preview = !production && process.env.WEDDING_PREVIEW === '1' && !!process.env.DB_PATH &&
  (lan||host === '127.0.0.1' && origin === 'http://127.0.0.1:'+port);
if(lanKey&&!lan) throw Error('Vista LAN: se requiere IP privada, TLS y una base de pruebas explícita.');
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
  CREATE TABLE IF NOT EXISTS verified_email(user TEXT PRIMARY KEY REFERENCES users(id),verified INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS email_links(email TEXT NOT NULL,purpose TEXT NOT NULL,hash TEXT UNIQUE NOT NULL,expires INTEGER NOT NULL,PRIMARY KEY(email,purpose));
  CREATE TABLE IF NOT EXISTS invitation_media(id TEXT PRIMARY KEY,wedding TEXT NOT NULL REFERENCES weddings(id),mime TEXT NOT NULL,bytes BLOB NOT NULL);
  CREATE TABLE IF NOT EXISTS private_media(id TEXT PRIMARY KEY REFERENCES invitation_media(id) ON DELETE CASCADE);
  CREATE INDEX IF NOT EXISTS invitation_media_scope ON invitation_media(wedding);
  CREATE TABLE IF NOT EXISTS catalog_entries(id TEXT PRIMARY KEY, owner TEXT REFERENCES users(id), data TEXT NOT NULL, status TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS catalog_posts(id TEXT PRIMARY KEY, provider TEXT NOT NULL REFERENCES catalog_entries(id),
    author TEXT NOT NULL REFERENCES users(id), data TEXT NOT NULL, status TEXT NOT NULL, created TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS catalog_reports(target TEXT NOT NULL,kind TEXT NOT NULL,reporter TEXT NOT NULL REFERENCES users(id),
    reason TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(target,kind,reporter));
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
  ${schemaVersion < 6 ? 'PRAGMA user_version=6;' : ''}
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
for(const item of catalogSeed) run('INSERT OR IGNORE INTO catalog_entries VALUES(?,NULL,?,?)',item.id,JSON.stringify({...item,consulted:item.consulted??consulted,confidence:'Fuente oficial'}),'published');
const moderators=new Set((process.env.CATALOG_MODERATORS??'').split(',').map(id=>id.trim()).filter(Boolean));
const canModerate=user=>!!user&&(preview||moderators.has(user.id));
const publicProviders = () => all("SELECT id,data FROM catalog_entries WHERE status='published' ORDER BY rowid DESC LIMIT 300").map(row=>{const {flags,...data}=unpack(row);return data;});
const layoutSuggestions=new Map();
const publishedPosts = id => {
  const provider=unpack(get('SELECT id,data FROM catalog_entries WHERE id=?',id));
  const official=[...(provider.prices??[]),...(provider.officialLayouts??[]).map(plan=>({id:plan.id,room:plan.room,type:'layout',...architectureSource(plan),provenance:'official',confidence:'Plano oficial',updated:plan.updated}))];
  const posts=all("SELECT id,author,data,created FROM catalog_posts WHERE provider=? AND status='published' ORDER BY created DESC LIMIT 100",id)
    .map(row=>({...row,data:JSON.parse(row.data)}));
  const layouts=posts.filter(row=>row.data.type==='layout').filter(row=>architectureSource(row.data).items.length||row.data.perimeter?.length>=3);
  const fingerprint=layouts.map(row=>row.id).join(',');
  let cache=layoutSuggestions.get(id);
  if(!cache||cache.fingerprint!==fingerprint){
    const plans=recommendArchitectures(layouts,normalize).map(group=>{
    const row=layouts.find(item=>item.id===group.representative);
    return {id:row.id,type:'layout',room:row.data.room??'Salón',...architectureSource(row.data),updated:group.updated,count:group.count,
      provenance:group.count>=2?'corroborated':'approximate',confidence:group.count>=2?'Plano comunitario corroborado':'Plano comunitario aproximado'};
    });
    cache={fingerprint,plans};
    if(layoutSuggestions.size>=64) layoutSuggestions.delete(layoutSuggestions.keys().next().value);
    layoutSuggestions.set(id,cache);
  }
  return [...official,...cache.plans,...posts.filter(row=>row.data.type!=='layout').map(row=>{
    const {flags,...data}=row.data;return {...data,id:row.id,created:row.created,confidence:'Aportación no verificada'};
  })];
};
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
    if (key === 'done'||key==='fromRsvp') {if(value!==undefined||key==='done') data[key]=value===true;continue;}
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
  if (kind === 'task') check(typeof data.phase==='string' && data.phase.length<=80 && typeof data.category==='string' && data.category.length<=80,'Selecciona fase y categoría.');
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
const optionDefaults={category:categories,phase:phases,eventType:['Evento','Cita','Visita']};
const weddingData=w=>JSON.parse(get('SELECT data FROM weddings WHERE id=?',w).data);
const updateWedding=(w,data)=>run('UPDATE weddings SET data=? WHERE id=?',JSON.stringify(data),w);
const coverOptions=w=>setting(w,'cover-gallery',[]);
function weddingOptions(w,items=records(w).map(unpack)){
  const overrides=setting(w,'editor-options',{});
  return Object.fromEntries(Object.entries(optionDefaults).map(([key,defaults])=>{
    const labels=new Map([...new Set([...defaults,...(key==='category'?setting(w,'task-categories',[]):[]),...items.map(item=>item[key]).filter(Boolean)])].map(value=>[value,value]));
    for(const [id,label] of Object.entries(overrides[key]??{})) label===null?labels.delete(id):labels.set(id,label);
    return [key,[...labels].map(([id,name])=>({id,name}))];
  }));
}
function resolvedCover(w,data,items){
  const venue=coverOptions(w).findLast(cover=>cover.supplier&&items.some(item=>item.id===cover.supplier&&item.kind==='supplier'&&item.category==='Pazo'&&['Contratado','Pagado'].includes(supplierState(item))));
  const automatic=data.coverManual===false||(!data.coverId&&!data.coverManual);
  return {id:automatic?venue?.id??'':data.coverId??'',venueId:venue?.id??'',automatic};
}
function weddingRooms(w){
  const blank={name:'Salón',items:[],assignments:[],reference:'',rev:0,individual:true};
  const set=setting(w,'room-set',{active:'original',plans:{original:setting(w,'room',blank)}});
  const current=set.plans[set.active];
  set.activeRooms??={[current.room??current.name]:set.active};
  return set;
}
const activeRooms=(set,venue=set.plans[set.active]?.venue??'')=>[...new Set(Object.values(set.activeRooms))].map(id=>set.plans[id]).filter(plan=>plan&&(plan.venue??'')===venue);
function activeSeats(set,guests){
  const result=new Map();
  const rooms=activeRooms(set);
  for(const plan of rooms){
    for(const row of individualSeats(plan,guests)){
      const table=plan.items.find(item=>item.id===row.table);
      if(table) result.set(row.guest,{room:plan.room??plan.name,table:table.name,seat:row.seat});
    }
  }
  return result;
}
function accountPreferences(user) {
  const stored = get('SELECT theme,plan FROM preferences WHERE user=?',user);
  const plan = stored?.plan === 'pro' ? 'pro' : 'free';
  const allowed = themes.filter(theme => !theme.pro || plan === 'pro' || preview);
  const theme = allowed.some(item => item.id === stored?.theme) ? stored.theme : defaultTheme;
  return {theme,plan,availableThemes:allowed.map(item => item.id),features:{
    premiumThemes:plan==='pro'||preview,premiumInvitations:plan==='pro'||preview,advancedLayouts:plan==='pro'||preview,videoUploads:plan==='pro'||preview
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
    const examples=[['Iria Souto','Lasaña'],['Martín Rey','Arroz'],['Noa Vidal','Lasaña'],['Bruno Paz','Arroz'],['Sara Lago','Lasaña'],['Leo Castro','Arroz']];
    examples.forEach(([name,menu],index)=>add(wedding,'guest',{name:name+' · ejemplo',menu,rsvp:index<4?'Confirmado':'Pendiente'}));
    saveSetting(wedding,'guests',[{id:'menu',label:'Menú',type:'choice',options:['Lasaña','Arroz'],hidden:false}]);
    setSession(res,user,null);
  });
  return {email,preview:true,setupRequired:false,canModerate:true,...accountPreferences(user)};
}
const developerGeometry=preview&&!lan&&process.env.NODE_ENV==='development'&&process.env.WEDDING_DEV_PLAN_FILE
  ? JSON.parse(readFileSync(process.env.WEDDING_DEV_PLAN_FILE,'utf8')) : null;
const staticFiles = {
  '/catering-dialog.js':['catering-dialog.js','text/javascript; charset=utf-8'],
  '/floor-materials.js':['floor-materials.js','text/javascript; charset=utf-8'],
  '/seating.js':['seating.js','text/javascript; charset=utf-8'], '/catering.js':['catering.js','text/javascript; charset=utf-8'], '/catering-files.js':['catering-files.js','text/javascript; charset=utf-8'],
  '/':['index.html','text/html; charset=utf-8'], '/style.css':['style.css','text/css; charset=utf-8'],
  '/app.js':['app.js','text/javascript; charset=utf-8'], '/model.js':['model.js','text/javascript; charset=utf-8'],
  '/account.js':['account.js','text/javascript; charset=utf-8'],
  '/catalog.js':['catalog.js','text/javascript; charset=utf-8'],
  '/places.json':['places.json','application/json; charset=utf-8'],
  '/room-art.js':['room-art.js','text/javascript; charset=utf-8'],
  '/interface.js':['interface.js','text/javascript; charset=utf-8'],
  '/architecture.js':['architecture.js','text/javascript; charset=utf-8'],
  '/room-3d.js':['room-3d.js','text/javascript; charset=utf-8'], '/plan-geometry.js':['plan-geometry.js','text/javascript; charset=utf-8'], '/plan-gestures.js':['plan-gestures.js','text/javascript; charset=utf-8'],
  '/editor-options.js':['editor-options.js','text/javascript; charset=utf-8'],
  '/floor-garden.webp':['floor-garden.webp','image/webp'], '/floor-terrace.webp':['floor-terrace.webp','image/webp'], '/floor-interior.webp':['floor-interior.webp','image/webp'], '/floor-dance.webp':['floor-dance.webp','image/webp'],
  '/room-atlas.webp':['room-atlas.webp','image/webp'], '/pazo.webp':['pazo.webp','image/webp'],
  '/room.js':['room.js','text/javascript; charset=utf-8'], '/room-data.js':['room-data.js','text/javascript; charset=utf-8'],
  '/invitation.js':['invitation.js','text/javascript; charset=utf-8'],
  '/guest-data.js':['guest-data.js','text/javascript; charset=utf-8'], '/guest-grid.js':['guest-grid.js','text/javascript; charset=utf-8'],
  '/themes.js':['themes.js','text/javascript; charset=utf-8'], '/dashboard.js':['dashboard.js','text/javascript; charset=utf-8'],
  '/editorial.webp':['editorial.webp','image/webp'], '/botanical.webp':['botanical.webp','image/webp'],
  '/manifest.webmanifest':['manifest.webmanifest','application/manifest+json'], '/sw.js':['sw.js','text/javascript'],
  '/icon-192.png':['icon-192.png','image/png'], '/icon-512.png':['icon-512.png','image/png'], '/offline.html':['offline.html','text/html; charset=utf-8']
};
const assets = Object.fromEntries(Object.entries(staticFiles).map(([path,[file,mime]])=>[path,[readFileSync(new URL('./public/'+file,import.meta.url)),mime]]));
const vendorFiles={
  '/vendor/fflate.js':'fflate/esm/browser.js','/vendor/jspdf.js':'jspdf/dist/jspdf.umd.min.js',
  '/vendor/three.module.js':'three/build/three.module.js','/vendor/three.core.js':'three/build/three.core.js',
  '/vendor/OrbitControls.js':'three/examples/jsm/controls/OrbitControls.js',
  '/vendor/pdf.min.mjs':'pdfjs-dist/build/pdf.min.mjs','/vendor/pdf.worker.min.mjs':'pdfjs-dist/build/pdf.worker.min.mjs'
};
for(const [path,file] of Object.entries(vendorFiles)){
  const source=readFileSync(new URL('./node_modules/'+file,import.meta.url),'utf8');
  assets[path]=[Buffer.from(file.endsWith('/OrbitControls.js')?source.replace("from 'three'","from './three.module.js'"):source),'text/javascript; charset=utf-8'];
}
for(const [name,file] of Object.entries({'three':'three/LICENSE','pdfjs':'pdfjs-dist/LICENSE','jspdf':'jspdf/LICENSE','fflate':'fflate/LICENSE'}))
  assets['/vendor/'+name+'.license.txt']=[readFileSync(new URL('./node_modules/'+file,import.meta.url)),'text/plain; charset=utf-8'];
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
  const asset = ['/setup','/login','/rsvp','/catalogo','/cuenta'].includes(path) ? assets['/'] : assets[path];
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
  if (method==='POST'&&['/api/rsvp/view','/api/rsvp/respond','/api/rsvp/media'].includes(path)) {
    throttle('rsvp:'+(production?req.headers['x-forwarded-for']?.split(',').at(-1)?.trim()??req.socket.remoteAddress:req.socket.remoteAddress),90,600000);
    const input=await body(req);
    if(typeof input.token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(input.token)) fail(404,'Esta invitación no está disponible.');
    const invite=get('SELECT * FROM guest_invites WHERE hash=?',hash(input.token));
    if(!invite) fail(404,'Esta invitación no está disponible.');
    const guest=unpack(record(invite.wedding,invite.guest,'guest'));
    const settings=JSON.parse(invite.data);
    if(path.endsWith('/media')){
      if(!['photoId','videoId'].includes(input.kind)||!settings[input.kind]) fail(404,'Medio no disponible.');
      const media=get('SELECT mime,bytes FROM invitation_media WHERE id=? AND wedding=? AND id NOT IN (SELECT id FROM private_media)',settings[input.kind],invite.wedding);
      if(!media) fail(404,'Medio no disponible.');
      return sendMedia(req,res,media,fail);
    }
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
    return send({email:user?.email,setupRequired:noAccounts(),mail:!lan&&mailEnabled(preview),...(preview?{preview:true}:{}),
      ...(user?{...accountPreferences(user.id),canModerate:canModerate(user),emailVerified:!!get('SELECT 1 FROM verified_email WHERE user=?',user.id)}:{})});
  }
  if (preview && path === '/api/preview' && method === 'POST') {
    if(lan&&!user){
      throttle('lan:'+req.socket.remoteAddress,20,600000);
      const {key}=await body(req);
      if(typeof key!=='string'||!timingSafeEqual(Buffer.from(hash(key)),Buffer.from(hash(lanKey)))) fail(403,'Abre el enlace privado de la vista local.');
    }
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
  if(method==='POST'&&['/api/account/request','/api/account/finish'].includes(path)){
    if(lan||!mailEnabled(preview)||(!preview&&noAccounts())) fail(503,'El acceso por correo todavía no está habilitado.');
    const client=production?(req.headers['x-forwarded-for']?.split(',').at(-1)?.trim()??req.socket.remoteAddress):req.socket.remoteAddress;
    throttle('account:'+client,24,600000);
    const input=await body(req);
    if(path.endsWith('/request')){
      const purpose=input.purpose;
      check(['signup','reset','verify'].includes(purpose),'Solicitud inválida.');
      const signed=userOf(req);
      if(purpose==='verify'&&!signed) fail(401,'Inicia sesión para verificar tu correo.');
      const email=purpose==='verify'?signed.email:emailOf(input.email);
      throttle('account-email:'+email,4,600000);
      const existing=get('SELECT id FROM users WHERE email=?',email);
      const verified=existing&&get('SELECT 1 FROM verified_email WHERE user=?',existing.id);
      const eligible=purpose==='signup'?!existing:purpose==='reset'?verified:!verified;
      if(!eligible) return send({ok:true});
      const token=random(),fingerprint=hash(token);
      run('DELETE FROM email_links WHERE expires<=?',Date.now());
      run('INSERT INTO email_links VALUES(?,?,?,?) ON CONFLICT(email,purpose) DO UPDATE SET hash=excluded.hash,expires=excluded.expires',email,purpose,fingerprint,Date.now()+1800000);
      const link=origin+'/cuenta#'+purpose+'='+token;
      if(preview){
        const previewLink=await sendAccountLink(email,link,purpose,true);
        return send({ok:true,...(previewLink?{previewLink}:{})});
      }
      void sendAccountLink(email,link,purpose,false).catch(()=>run('DELETE FROM email_links WHERE hash=?',fingerprint));
      return send({ok:true});
    }
    const {token,purpose,password,confirmation}=input;
    check(['signup','reset','verify'].includes(purpose)&&typeof token==='string'&&/^[A-Za-z0-9_-]{43}$/.test(token),'Enlace inválido o caducado.');
    const fingerprint=hash(token);
    const link=()=>get('SELECT email FROM email_links WHERE hash=? AND purpose=? AND expires>?',fingerprint,purpose,Date.now());
    const request=link();
    if(!request) fail(404,'Enlace inválido, usado o caducado.');
    if(purpose!=='verify') check(typeof password==='string'&&password.length>=12&&password.length<=128&&password===confirmation,'Las contraseñas deben coincidir y tener entre 12 y 128 caracteres.');
    const salt=random(),key=purpose==='verify'?null:await digestPassword(password,salt);
    return send(tx(()=>{
      if(!link()) fail(404,'Enlace inválido, usado o caducado.');
      const account=get('SELECT id FROM users WHERE email=?',request.email);
      const active=userOf(req);
      if(purpose==='verify'&&(!account||active?.id!==account.id)) fail(403,'Abre el enlace con la cuenta que solicitó la verificación.');
      if(purpose==='signup'&&account||purpose==='reset'&&(!account||!get('SELECT 1 FROM verified_email WHERE user=?',account.id))) fail(404,'Enlace no disponible.');
      const id=account?.id??randomUUID();
      if(purpose==='signup') run('INSERT INTO users VALUES(?,?,?,?)',id,request.email,salt,key);
      if(purpose==='reset'){
        run('UPDATE users SET salt=?,password=? WHERE id=?',salt,key,id);
        run('DELETE FROM sessions WHERE user=?',id);
      }
      run('INSERT OR IGNORE INTO verified_email VALUES(?,?)',id,Date.now());
      run('DELETE FROM email_links WHERE email=? AND purpose=?',request.email,purpose);
      if(purpose!=='verify') setSession(res,id,active);
      return {ok:true};
    }));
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
      tx(()=>{
        const current=get('SELECT salt,password FROM users WHERE id=?',existing.id);
        if(!current||current.salt!==existing.salt||current.password!==existing.password) fail(401,'La contraseña cambió. Vuelve a iniciar sesión.');
        setSession(res,existing.id,user);
      });
    }
    return send({email,setupRequired:false});
  }
  if (!user) fail(401,'Inicia sesión.');
  if(catalogScope==='catalog'){
    if(path==='/api/catalog/report'&&method==='POST'){
      const {id,kind,reason}=await body(req);
      if(!userOf(req)) fail(401,'Tu sesión ha caducado.');
      if(!preview&&!get('SELECT 1 FROM verified_email WHERE user=?',user.id)) fail(403,'Verifica tu correo antes de denunciar.');
      check(typeof id==='string'&&['provider','post'].includes(kind)&&['Privacidad','Spam','Precio engañoso','Otro'].includes(reason),'Denuncia inválida.');
      throttle('report:'+user.id,12,600000);
      return send(tx(()=>{
        const table=kind==='provider'?'catalog_entries':'catalog_posts';
        const target=get('SELECT * FROM '+table+' WHERE id=? AND status=?',id,'published');
        if(!target) fail(404,'Contenido no disponible.');
        if((target.owner??target.author)===user.id) fail(400,'Puedes retirar tu propia aportación.');
        run('INSERT OR IGNORE INTO catalog_reports VALUES(?,?,?,?,?)',id,kind,user.id,reason,new Date().toISOString());
        const count=get('SELECT count(*) AS n FROM catalog_reports WHERE target=? AND kind=?',id,kind).n;
        if(count>=2&&(kind==='post'||target.owner)){
          const data=JSON.parse(target.data);
          data.flags=[...new Set([...(data.flags??[]),'Dos cuentas denunciaron el contenido'])];
          run('UPDATE '+table+' SET data=?,status=? WHERE id=?',JSON.stringify(data),'pending',id);
        }
        return {ok:true};
      }));
    }
    if(path==='/api/catalog/moderation'){
      if(!canModerate(user)) fail(403,'Se requiere permiso de moderación.');
      if(method==='GET') return send({
        providers:all("SELECT id,data FROM catalog_entries WHERE status='pending' ORDER BY rowid LIMIT 100").map(unpack),
        posts:all("SELECT id,data,provider FROM catalog_posts WHERE status='pending' ORDER BY created LIMIT 150").map(row=>({...unpack(row),provider:row.provider})),
        reports:all('SELECT target,kind,count(*) AS count FROM catalog_reports GROUP BY target,kind ORDER BY max(created) DESC LIMIT 100')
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
          run('DELETE FROM catalog_reports WHERE target=? AND kind=?',id,kind);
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
      if(old) fail(409,'Ya existe una ficha similar o una propuesta pendiente para este proveedor.');
      const id=randomUUID();
      const flags=communityFlags(data);
      if(!preview&&!get('SELECT 1 FROM verified_email WHERE user=?',user.id)) flags.push('Correo del autor sin verificar');
      const status=flags.length?'pending':'published';
      run('INSERT INTO catalog_entries VALUES(?,?,?,?)',id,user.id,JSON.stringify({...data,confidence:'Aportación no verificada',flags}),status);
      return send({id,status});
    }
    if(provider&&catalogAction==='posts'&&method==='POST'){
      const input=await body(req);
      check(userOf(req),'Tu sesión ha caducado.');
      if(!get("SELECT 1 FROM catalog_entries WHERE id=? AND status='published'",provider)) fail(404,'Proveedor no disponible.');
      throttle('catalog:'+user.id,12,600000);
      if(input.type==='layout'){
        const wedding=input.wedding;
        const access=typeof wedding==='string'&&get('SELECT role FROM members WHERE wedding=? AND user=?',wedding,user.id);
        check(access&&access.role!=='viewer','La distribución debe pertenecer a una boda en la que puedes editar.');
        const set=weddingRooms(wedding),id=input.layoutId;
        const plan=typeof id==='string'&&Object.hasOwn(set.plans,id)&&set.plans[id];
        check(plan&&!plan.provenance,'La geometría importada es privada y necesita autorización de reutilización antes de compartirla.');
        const venue=plan.venue&&record(wedding,plan.venue,'supplier');
        check(!plan.venue||venue&&unpack(venue).catalogId===provider,'La distribución pertenece a otro establecimiento.');
        Object.assign(input,architectureSource(plan));
      }
      const data=contributionData(input,check);
      const since=new Date(Date.now()-86400000).toISOString();
      const recent=all("SELECT data FROM catalog_posts WHERE author=? AND provider=? AND status NOT IN ('withdrawn','rejected') LIMIT 100",user.id,provider)
        .map(row=>{const {flags,...entry}=JSON.parse(row.data);return entry;});
      const submissionCount=get('SELECT count(*) AS n FROM catalog_posts WHERE author=? AND created>?',user.id,since).n;
      const flags=communityFlags(data,{recent,submissionCount,reference:communityStats(provider).median});
      if(!preview&&!get('SELECT 1 FROM verified_email WHERE user=?',user.id)) flags.push('Correo del autor sin verificar');
      const id=randomUUID();
      const status=flags.length?'pending':'published';
      run('INSERT INTO catalog_posts VALUES(?,?,?,?,?,?)',id,provider,user.id,JSON.stringify({...data,flags}),status,new Date().toISOString());
      return send({id,status});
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
    const items=records(w).map(row=>({...unpack(row),kind:row.kind}));
    const guests=items.filter(row=>row.kind==='guest');
    const set=weddingRooms(w),layouts=activeRooms(set),seats=activeSeats(set,guests);
    if(layouts.some(plan=>plan.items.length)){
      for(const guest of guests){
        const assigned=seats.get(guest.id);
        guest.table=assigned?(layouts.length>1?assigned.room+' · ':'')+assigned.table:undefined;
        guest.seating=[...seats].filter(([key])=>key===guest.id||key.startsWith(guest.id+':')).map(([person,seat])=>({person,...seat}));
      }
    }
    const wedding={...weddingData(w),id:w};
    return send({wedding,cover:resolvedCover(w,wedding,items),coverGallery:coverOptions(w),editorOptions:weddingOptions(w,items),role:member.role,
      guestColumns:setting(w,'guests',[]),taskCategories:setting(w,'task-categories',[]),
      records:items,
      activity:all('SELECT kind,operation,name,response,created FROM activity WHERE wedding=? ORDER BY id DESC LIMIT 12',w)});
  }
  if (!kind && method === 'PUT') {
    const input=await scopedBody();
    const previous=weddingData(w);
    const data = validate('wedding',input);
    for(const key of ['fromRsvp','requiredServices','coverId','coverManual']) if(previous[key]!==undefined && !(key in input)) data[key]=previous[key];
    if('coverManual' in input) data.coverManual=input.coverManual===true;
    if(data.coverId) check(get("SELECT 1 FROM invitation_media WHERE wedding=? AND id=? AND mime LIKE 'image/%'",w,data.coverId),'Fotografía no disponible.');
    if (get("SELECT json_extract(data,'$.demo') AS demo FROM weddings WHERE id=?",w).demo) data.demo = true;
    run('UPDATE weddings SET data=? WHERE id=?',JSON.stringify(data),w);
    return send({ok:true});
  }
  if(kind==='editor-options'&&method==='POST'){
    const {key,action,id,name,replacement}=await scopedBody();
    check(Object.hasOwn(optionDefaults,key)&&['add','rename','delete'].includes(action),'Opción inválida.');
    return send(tx(()=>{
      const entries=weddingOptions(w)[key], overrides=setting(w,'editor-options',{});
      const changes=new Map(Object.entries(overrides[key]??{}));
      if(action!=='add') check(entries.some(entry=>entry.id===id),'La opción ya no está disponible.');
      let selected=id;
      if(action==='delete'){
        const rows=records(w), affected=rows.filter(row=>unpack(row)[key]===id);
        check(entries.some(entry=>entry.id!==id),'Debe quedar al menos una opción.');
        const valid=entries.some(entry=>entry.id===replacement&&entry.id!==id);
        check(!affected.length||valid,'Selecciona un destino para los registros en uso.');
        if(key==='category'){
          const remap=value=>value===id?(valid?replacement:''):value.startsWith(id+' / ')?(valid?replacement+value.slice(id.length):''):value;
          const suppliers=rows.filter(row=>row.kind==='supplier').map(unpack);
          const keys=suppliers.filter(s=>committedStates.includes(supplierState(s))).map(s=>remap(serviceKey(s)));
          check(new Set(keys).size===keys.length,'Hay compromisos para el mismo servicio. Resuélvelos en Proveedores antes de reasignar.');
          const catalogKeys=suppliers.filter(s=>s.catalogId).map(s=>JSON.stringify([s.catalogId,remap(serviceKey(s))]));
          check(new Set(catalogKeys).size===catalogKeys.length,'Se duplicaría una opción del catálogo. Revisa los proveedores antes de reasignar.');
          const required=weddingData(w).requiredServices;
          const dependent=typeof required==='string'&&required.split(/\n|;/).some(value=>remap(value.trim())==='');
          const packages=suppliers.some(s=>includedServices(s).some(value=>remap(value)===''));
          check(!dependent&&!packages,'Selecciona un destino para los servicios y paquetes que usan esta categoría.');
          const wedding=weddingData(w);
          if(wedding.requiredServices) updateWedding(w,{...wedding,requiredServices:wedding.requiredServices.split(/\n|;/).map(value=>remap(value.trim())).filter(Boolean).join('\n')});
          for(const entry of rows){
            const data=JSON.parse(entry.data);
            if(data.includes) data.includes=includedServices(data).map(remap).filter(Boolean).join('\n');
            if(data.choices){
              const choices=new Map();
              for(const [value,provider] of Object.entries(data.choices)){
                const next=remap(value);
                check(next&&!choices.has(next),'Hay alternativas para ambos servicios en un escenario. Revisa el escenario antes de reasignar.');
                choices.set(next,provider);
              }
              data.choices=Object.fromEntries(choices);
            }
            if(data.category===id) data.category=replacement;
            check(entry.kind!=='supplier'||!includedServices(data).includes(serviceKey(data)),'La reasignación incluye un servicio dentro de sí mismo.');
            if(JSON.stringify(data)!==entry.data) run('UPDATE records SET data=? WHERE wedding=? AND id=?',JSON.stringify(data),w,entry.id);
          }
        }else for(const row of affected){
          const data=JSON.parse(row.data);data[key]=replacement;
          run('UPDATE records SET data=? WHERE wedding=? AND id=?',JSON.stringify(data),w,row.id);
        }
        changes.set(id,null);selected=valid?replacement:'';
      }else{
        check(typeof name==='string'&&name.trim()&&name.length<=80&&!/[;/]/.test(name),'Introduce un nombre de hasta 80 caracteres sin barras ni punto y coma.');
        check(!entries.some(entry=>entry.id!==id&&normalize(entry.name)===normalize(name)),'Ya hay una opción con ese nombre.');
        check(action!=='add'||entries.length<100,'Se ha alcanzado el límite de opciones.');
        selected=action==='add'?randomUUID():id;
        changes.set(selected,name.trim());
      }
      overrides[key]=Object.fromEntries(changes);
      saveSetting(w,'editor-options',overrides);
      return {id:selected,options:weddingOptions(w)};
    }));
  }
  if(kind==='wedding-preferences'&&method==='PUT'){
    const input=await scopedBody(),data=weddingData(w);
    if(typeof input.fromRsvp==='boolean') data.fromRsvp=input.fromRsvp;
    if(Array.isArray(input.requiredServices)){
      check(input.requiredServices.length<=100&&input.requiredServices.every(value=>typeof value==='string'&&value.length<=162),'Servicios inválidos.');
      data.requiredServices=[...new Set(input.requiredServices)].join('\n');
    }
    updateWedding(w,data);return send({ok:true});
  }
  if(kind==='cover-gallery'){
    if(member.role!=='owner') fail(403,'Solo el propietario gestiona las fotografías de portada.');
    if(method==='POST'){
      const {media,supplier,authorized}=await scopedBody();
      check(typeof media==='string'&&get("SELECT 1 FROM invitation_media JOIN private_media USING(id) WHERE wedding=? AND id=? AND mime LIKE 'image/%'",w,media),'Fotografía no disponible.');
      if(supplier) check(authorized===true&&typeof supplier==='string'&&record(w,supplier,'supplier')&&unpack(record(w,supplier,'supplier')).category==='Pazo','Confirma que tienes permiso para usar la foto de este espacio.');
      return send(tx(()=>{
        const gallery=coverOptions(w);
        check(gallery.length<16,'Puedes conservar hasta 16 fotografías de portada.');
        check(!gallery.some(cover=>cover.id===media),'La fotografía ya está en la galería.');
        gallery.push({id:media,...(supplier?{supplier}:{})});saveSetting(w,'cover-gallery',gallery);
        return gallery;
      }));
    }
    if(method==='DELETE'&&id) return send(tx(()=>{
      const data=weddingData(w),gallery=coverOptions(w);
      check(gallery.some(cover=>cover.id===id)||data.coverId===id,'Fotografía no disponible.');
      const next=gallery.filter(cover=>cover.id!==id);
      saveSetting(w,'cover-gallery',next);
      if(data.coverId===id) updateWedding(w,{...data,coverManual:data.coverManual??true,coverId:''});
      if(!get("SELECT 1 FROM records WHERE wedding=? AND kind='guest' AND (json_extract(data,'$.photoId')=? OR EXISTS (SELECT 1 FROM json_each(data,'$.party') WHERE json_extract(value,'$.photoId')=?))",w,id,id))
        run('DELETE FROM invitation_media WHERE wedding=? AND id=? AND id IN (SELECT id FROM private_media)',w,id);
      return next;
    }));
  }
  if(['room-menu','room-photo'].includes(kind)&&id&&method==='PUT'){
    const {menu,photoId}=await scopedBody();
    const photo=kind==='room-photo';
    if(photo&&member.role!=='owner') fail(403,'Solo el propietario gestiona fotos privadas.');
    if(photo&&photoId) check(typeof photoId==='string'&&get("SELECT 1 FROM invitation_media WHERE wedding=? AND id=? AND mime LIKE 'image/%' AND id IN (SELECT id FROM private_media)",w,photoId),'Fotografía no disponible.');
    const [guestId,companion]=id.split(':');
    const entry=record(w,guestId,'guest');
    if(!entry) fail(404,'Persona no disponible.');
    const guest=unpack(entry);delete guest.id;
    const config=setting(w,'guests',[]);
    if(companion){
      const number=Number(companion);
      check(Number.isInteger(number)&&number>=1&&number<=Math.min(30,guest.companions??guest.party?.length??0),'Acompañante no disponible.');
      const party=guest.party??[];
      while(party.length<number) party.push({});
      if(photo) party[number-1]={...party[number-1],photoId:photoId||''};
      else {
        const data=guestPatch({menu:menu||null},{name:'Acompañante',menu:party[number-1].menu},config,check);
        party[number-1]={...party[number-1],menu:data.menu??''};
      }
      guest.party=party;
    }else{
      if(photo) guest.photoId=photoId||'';
      else guest.menu=guestPatch({menu:menu||null},guest,config,check).menu??'';
    }
    run('UPDATE records SET data=? WHERE wedding=? AND id=?',JSON.stringify(guest),w,guestId);
    return send({...guest,id:guestId});
  }
  if(kind==='room'||kind==='rooms'){
    const blank={name:'Salón',items:[],assignments:[],reference:'',rev:0,individual:true};
    const collection=()=>weddingRooms(w);
    const people=()=>all("SELECT id,data FROM records WHERE wedding=? AND kind='guest'",w).map(unpack);
    const snapshot=(plan,guests)=>({...plan,assignments:individualSeats(plan,guests),individual:true});
    const developerExample=!!developerGeometry?.geometry&&weddingData(w).demo===true;
    const summary=set=>({developerGeometry:developerExample,active:set.active,activePlans:activeRooms(set).map(plan=>Object.entries(set.plans).find(([,item])=>item===plan)[0]),plans:Object.entries(set.plans).map(([id,plan])=>({id,name:plan.name,room:plan.room??plan.name,venue:plan.venue??'',updated:plan.updated,preview:(plan.items??[]).filter(item=>item.type==='table').slice(0,35).map(({x,y,shape})=>({x,y,shape})),dimensions:plan.dimensions,metric:plan.metric,imported:!!plan.provenance}))});
    const checkActive=(set,guests,venue)=>{
      const seen=new Set();
      for(const plan of activeRooms(set,venue)){
        for(const row of individualSeats(plan,guests)){
          check(!seen.has(row.guest),'Una persona ya tiene asiento en otra sala activa.');
          seen.add(row.guest);
        }
      }
    };
    if(kind==='rooms'&&method==='GET') return send(summary(collection()));
    if(kind==='rooms'&&method==='POST'){
      const input=await scopedBody();
      return send(tx(()=>{
        const set=collection();
        if(input.action==='activate'){
          check(typeof input.id==='string'&&Object.hasOwn(set.plans,input.id),'Distribución inexistente.');
          set.active=input.id;
          const plan=set.plans[input.id];
          set.activeRooms={...set.activeRooms,[plan.venue?plan.venue+'\u0001'+(plan.room??plan.name):plan.room??plan.name]:input.id};
          checkActive(set,people());
        }else if(input.action==='rename'){
          check(Object.hasOwn(set.plans,input.id)&&typeof input.name==='string'&&input.name.trim()&&input.name.length<=100,'Indica un nombre para la distribución.');
          set.plans[input.id]={...set.plans[input.id],name:input.name.trim(),rev:set.plans[input.id].rev+1,updated:new Date().toISOString()};
        }else if(input.action==='delete'){
          check(typeof input.id==='string'&&!Object.values(set.activeRooms).includes(input.id)&&Object.hasOwn(set.plans,input.id),'Activa otra distribución antes de eliminar esta.');
          delete set.plans[input.id];
        }else{
          const limit=accountPreferences(user.id).features.advancedLayouts?12:4;
          check(['create','copy','import','import-geometry','import-dev'].includes(input.action)&&Object.keys(set.plans).length<limit,'Has alcanzado el límite de distribuciones de tu plan.');
          check(typeof input.name==='string'&&input.name.trim()&&input.name.length<=100&&typeof input.room==='string'&&input.room.trim()&&input.room.length<=100&&!/[\u0000-\u001f]/u.test(input.room),'Indica sala y nombre de distribución.');
          if(input.action==='copy') check(typeof input.id==='string'&&Object.hasOwn(set.plans,input.id),'Distribución inexistente.');
          const key=randomUUID();
          let from=input.action==='copy'?set.plans[input.id]:{...blank,metric:true,dimensions:{width:10,length:10},perimeter:[]};
          let venue=input.venue??from.venue??'';
          if(input.action==='import-dev'){
            check(developerExample&&developerGeometry.version===1,'La reconstrucción local no está configurada.');
            const provider=unpack(get("SELECT id,data FROM catalog_entries WHERE id='san-lorenzo-santiago'"));
            venue=records(w).filter(row=>row.kind==='supplier').map(unpack).find(s=>s.catalogId===provider.id)?.id??add(w,'supplier',{name:provider.name,category:'Pazo',location:provider.location,source:provider.source,catalogId:provider.id,state:'Pendiente'});
          }
          const venueRecord=typeof venue==='string'&&venue?record(w,venue,'supplier'):null;
          check(typeof venue==='string'&&(!venue||venueRecord&&unpack(venueRecord).category==='Pazo'||input.action==='copy'&&venue===from.venue),'Establecimiento inexistente en esta boda.');
          if(input.action==='import'){
            check(typeof input.provider==='string'&&get("SELECT 1 FROM catalog_entries WHERE id=? AND status='published'",input.provider),'Establecimiento del catálogo inexistente.');
            check(!venueRecord||unpack(venueRecord).catalogId===input.provider,'La plantilla pertenece a otro establecimiento.');
            const template=publishedPosts(input.provider).find(post=>post.type==='layout'&&post.id===input.template);
            check(template,'Plantilla publicada no disponible.');
            from={...from,...saveRoom({...template,name:input.name,assignments:[],individual:true},people(),check),
              provenance:{catalog:input.provider,template:template.id,confidence:'Copia de una plantilla',permissions:'No cuenta como aportación independiente.'}};
          }
          if(['import-geometry','import-dev'].includes(input.action)){
            const file=input.action==='import-dev'?developerGeometry:input.geometry;
            check(file&&file.version===1&&file.geometry?.metric===true,'Formato de geometría no reconocido.');
            const source=file.provenance??{};
            const link=typeof source.source==='string'&&/^https:\/\//.test(source.source)?source.source.slice(0,600):'';
            from={...from,...saveRoom({name:input.name,metric:true,items:file.geometry.items,zones:file.geometry.zones,perimeter:file.geometry.perimeter,dimensions:file.geometry.dimensions,assignments:[],individual:true},people(),check),
              provenance:{source:link,date:typeof source.date==='string'?source.date.slice(0,10):'',confidence:'Reconstrucción para revisión',permissions:'Uso privado. Publicación sin autorización desactivada.'}};
          }
          set.plans[key]={...from,venue,name:input.name.trim(),room:input.room.trim(),rev:0,updated:new Date().toISOString()};
          saveSetting(w,'room-set',set);
          return {...summary(set),created:key};
        }
        saveSetting(w,'room-set',set);
        return summary(set);
      }));
    }
    if(kind==='room'&&method==='GET'){
      const set=collection(), selected=id??set.active;
      if(!Object.hasOwn(set.plans,selected)) fail(404,'Distribución inexistente.');
      return send(snapshot(set.plans[selected],people()));
    }
    if(kind==='room'&&method==='PUT'){
      const input=await scopedBody();
      return send(tx(()=>{
        const set=collection(), selected=id??set.active;
        if(!Object.hasOwn(set.plans,selected)) fail(404,'Distribución inexistente.');
        const old=set.plans[selected];
        if(input.rev!==old.rev) fail(409,'El plano cambió en otra sesión. Vuelve a abrirlo antes de guardar.');
        const guests=people();
        const result={...saveRoom(input,guests,check),...(old.provenance?{provenance:old.provenance}:{}),room:old.room??old.name,venue:old.venue??'',updated:new Date().toISOString(),rev:old.rev+1};
        set.plans[selected]=result;
        if(Object.values(set.activeRooms).includes(selected)) checkActive(set,guests,result.venue);
        saveSetting(w,'room-set',set);
        return result;
      }));
    }
  }
  if(kind==='invitation-media'||kind==='private-media'){
    if(method==='GET'&&id){
      const media=get('SELECT mime,bytes FROM invitation_media WHERE id=? AND wedding=?',id,w);
      if(!media) fail(404,'Medio no disponible.');
      return sendMedia(req,res,media,fail);
    }
    if(method==='GET') return send(all('SELECT id,mime,length(bytes) AS size FROM invitation_media WHERE wedding=? AND id NOT IN (SELECT id FROM private_media) ORDER BY rowid DESC',w));
    if(member.role!=='owner') fail(403,'Solo el propietario gestiona los medios de invitaciones.');
    if(method==='POST'){
      const features=accountPreferences(user.id).features;
      const media=await readMedia(req,kind==='invitation-media'&&features.videoUploads,fail);
      if(!userOf(req)||membership()?.role!=='owner') fail(403,'Tu acceso ha cambiado.');
      return send(tx(()=>{
        const existing=get('SELECT count(*) AS n,coalesce(sum(length(bytes)),0) AS bytes FROM invitation_media WHERE wedding=?',w);
        check(existing.n<(features.videoUploads?60:20)&&existing.bytes+media.bytes.length<=(features.videoUploads?60:12)*1024*1024,'Has alcanzado el límite de medios de tu plan.');
        const key=randomUUID();
        run('INSERT INTO invitation_media VALUES(?,?,?,?)',key,w,media.mime,media.bytes);
        if(kind==='private-media') run('INSERT INTO private_media VALUES(?)',key);
        return {id:key,mime:media.mime,size:media.bytes.length};
      }));
    }
    if(method==='DELETE'&&id){
      if(get("SELECT 1 FROM records WHERE wedding=? AND kind='guest' AND (json_extract(data,'$.photoId')=? OR EXISTS (SELECT 1 FROM json_each(data,'$.party') WHERE json_extract(value,'$.photoId')=?))",w,id,id)) fail(409,'Retira la fotografía de la persona antes de borrarla.');
      if(coverOptions(w).some(cover=>cover.id===id)||get("SELECT 1 FROM weddings WHERE id=? AND json_extract(data,'$.coverId')=?",w,id))
        fail(409,'Retira la fotografía desde la galería de portada.');
      if(get("SELECT 1 FROM guest_invites WHERE wedding=? AND (json_extract(data,'$.photoId')=? OR json_extract(data,'$.videoId')=?)",w,id,id)) fail(409,'Retira el archivo de las invitaciones publicadas antes de borrarlo.');
      if(!run('DELETE FROM invitation_media WHERE wedding=? AND id=?',w,id).changes) fail(404,'Medio no disponible.');
      return send({ok:true});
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
      for(const [key,type] of [['photoId','image/'],['videoId','video/']]){
        if(config[key]) check(get('SELECT mime FROM invitation_media WHERE id=? AND wedding=? AND id NOT IN (SELECT id FROM private_media)',config[key],w)?.mime.startsWith(type),'Archivo de invitación no disponible en esta boda.');
      }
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
  if(kind==='task-categories'&&method==='POST'){
    const {name}=await scopedBody();
    check(typeof name==='string'&&name.trim()&&name.length<=80,'Introduce una categoría de hasta 80 caracteres.');
    return send(tx(()=>{
      const existing=setting(w,'task-categories',[]);
      const match=[...categories,...existing,...records(w).map(record=>unpack(record).category).filter(Boolean)].find(category=>normalize(category)===normalize(name));
      if(match) return {name:match,categories:existing};
      existing.push(name.trim());saveSetting(w,'task-categories',existing);
      return {name:name.trim(),categories:existing};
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
      if(kind==='task'||kind==='event'||kind==='supplier'){
        const overrides=setting(w,'editor-options',{});
        const known=weddingOptions(w);
        for(const key of Object.keys(optionDefaults).filter(key=>data[key])){
          const value=data[key], registered=known[key].some(entry=>entry.id===value);
          const privateId=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
          check(registered||(!privateId&&key!=='phase'&&!Object.hasOwn(overrides[key]??{},value)),'Una opción ya no está disponible. Vuelve a abrir el formulario.');
        }
      }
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
const createServer=lan?https.createServer.bind(https,{cert:readFileSync(process.env.WEDDING_TLS_CERT),key:readFileSync(process.env.WEDDING_TLS_KEY)}):http.createServer;
const server=createServer((req,res)=>{
  if(lan&&req.headers.host!==new URL(origin).host){reply(res,421,{error:'Usa la dirección privada de la vista local.'});return;}
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Content-Type-Options','nosniff');
  const publicCard=/^\/rsvp\/*(?:\?|$)/.test(req.url);
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"+(publicCard?"; img-src 'self' https: blob:; media-src https: blob:":"; img-src 'self' data: blob:; media-src 'self' blob:"));
  handle(req,res).catch(error=>{
    if (res.headersSent) return res.destroy();
    if (!error.status) console.error(error);
    reply(res,error.status ?? 500,{error:error.status ? error.message : 'Error interno.'});
  });
});
server.requestTimeout = 30000;
server.listen(port,host,()=>console.log('Wedding Planner '+server.address().port));
