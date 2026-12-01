import {guestColumns} from './public/guest-data.js';
import {guestPatch} from './guest-service.mjs';

export const invitationFields = ['surname','contact','menu','allergies','transport','accommodation'];
export function allowedColumns(config) {
  return guestColumns(config).filter(col=>invitationFields.includes(col.id)||col.id.startsWith('custom-'));
}
export function invitationSettings(input,config,pro,check) {
  const text=(key,max)=>{
    const value=input[key]??'';
    check(typeof value==='string'&&value.length<=max,'Revisa '+key+'.');
    return value.trim();
  };
  const media=key=>{
    const value=text(key,1500);
    if(!value) return '';
    let url;
    try {url=new URL(value);} catch {}
    check(url?.protocol==='https:'&&!url.username&&!url.password,'Usa enlaces HTTPS para fotos, vídeo y música.');
    return url.href;
  };
  const fields=input.fields??[];
  const required=input.required??[];
  const allowed=allowedColumns(config).map(col=>col.id);
  check(Array.isArray(fields)&&Array.isArray(required)&&fields.length<=allowed.length&&fields.every(id=>allowed.includes(id))&&required.every(id=>fields.includes(id)),'Campos de respuesta inválidos.');
  const max=input.max??0;
  check(Number.isInteger(max)&&max>=0&&max<=30,'El máximo de acompañantes debe estar entre 0 y 30.');
  const template=input.template??'classic';
  const envelope=input.envelope===true;
  const video=media('video');
  const mediaId=key=>{
    const value=input[key]??'';
    check(typeof value==='string'&&(!value||/^[a-f0-9-]{36}$/.test(value)),'Identificador de medio no válido.');
    return value;
  };
  const photoId=mediaId('photoId'),videoId=mediaId('videoId');
  check(['classic','garden','editorial'].includes(template)&&(pro||!video&&!videoId&&!envelope&&template==='classic'),'Esta opción requiere el plan Pro.');
  return {title:text('title',160),message:text('message',4000),schedule:text('schedule',1000),
    photo:media('photo'),photoId,video,videoId,music:media('music'),template,envelope,max,fields:[...new Set(fields)],
    required:[...new Set(required)],requireNames:input.requireNames===true,editable:input.editable===true};
}
export function invitationView(settings,guest,config) {
  const columns=allowedColumns(config).filter(col=>settings.fields.includes(col.id));
  return {columns,values:Object.fromEntries(columns.map(col=>[col.id,guest[col.id]??null])),
    state:guest.rsvp??'Pendiente',companions:Array.from({length:Math.min(settings.max,guest.companions??guest.party?.length??0)},(_,index)=>guest.party?.[index]??{}).map(person=>({
      name:person.name, ...(settings.fields.includes('menu')?{menu:person.menu}:{}),
      ...(settings.fields.includes('allergies')?{allergies:person.allergies}:{})}))};
}
export function responseFor(input,settings,guest,config,check) {
  check(['Confirmado','No asiste'].includes(input.state),'Indica si asistirás.');
  const accepting=input.state==='Confirmado';
  const values=input.values??{};
  check(values&&typeof values==='object'&&!Array.isArray(values)&&Object.keys(values).every(id=>settings.fields.includes(id)),'Campos de respuesta inválidos.');
  if(accepting) for(const id of settings.required) check(values[id]!=null&&values[id]!==''&&(!Array.isArray(values[id])||values[id].length),'Completa los campos obligatorios.');
  const draft=accepting?(input.companions??[]):[];
  check(Array.isArray(draft)&&draft.length<=settings.max,'Superas el máximo de acompañantes.');
  const menus=guestColumns(config).find(col=>col.id==='menu').options??[];
  const party=accepting?draft.map((entry,index)=>{
    check(entry&&typeof entry==='object','Acompañante inválido.');
    const {name='',menu='',allergies=''}=entry;
    check(typeof name==='string'&&name.length<=160&&(!settings.requireNames||name.trim()),'Indica los nombres de los acompañantes.');
    check(typeof menu==='string'&&(!menu||settings.fields.includes('menu')&&(menus.includes(menu)||guest.party?.[index]?.menu===menu)),'Menú de acompañante inválido.');
    check(typeof allergies==='string'&&allergies.length<=600&&(!allergies||settings.fields.includes('allergies')),'Alergias de acompañante inválidas.');
    if(settings.required.includes('menu')) check(menu,'Elige el menú de cada acompañante.');
    return {name:name.trim(),menu,allergies:allergies.trim(),...(guest.party?.[index]?.photoId?{photoId:guest.party[index].photoId}:{})};
  }):[];
  return {...guestPatch({...accepting&&values,rsvp:input.state,companions:party.length},guest,config,check),
    party,reviewPending:true};
}
