import {roomGeometry} from './room-service.mjs';

export function normalize(value){
  return String(value??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
}
export function catalogUrl(raw,check){
  if(!raw) return '';
  let url;
  try{url=new URL(raw);}catch{}
  check(url?.protocol==='https:'&&!url.username&&!url.password&&url.href.length<1000,'Usa una dirección HTTPS válida.');
  url.hash='';
  return url.href;
}
const dateValid=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!isNaN(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
export const domainOf=url=>url?new URL(url).hostname.replace(/^www\./,''):'';

export function providerData(input,check){
  const string=(key,max)=>{
    check(typeof input[key]==='string'&&input[key].trim()&&input[key].length<=max,'Completa '+key+'.');
    return input[key].trim();
  };
  return {name:string('name',125),category:string('category',80),location:string('location',125),source:catalogUrl(input.source,check)};
}
export function median(values){
  if(!values.length) return null;
  const sorted=[...values].sort((a,b)=>a-b);
  const mid=Math.floor(sorted.length/2);
  return sorted.length%2?sorted[mid]:Math.round((sorted[mid-1]+sorted[mid])*50)/100;
}
export function communityFlags(data,{recent=[],submissionCount=0,reference=null}={}){
  const text=[data.name,data.location,data.category,data.text].filter(Boolean).join(' ');
  const search=(text+' '+(data.source??'')).replace(/%25/gi,'%').replace(/%2f/gi,'/').replace(/%23/gi,'#').replace(/%3d/gi,'=');
  const flags=[];
  if (/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|\b(?:\+?\d[\s().-]*){9,}\b|#(?:activate|invitation|signup|reset|verify)=|\/rsvp\/*#/i.test(search)) flags.push('Posibles datos privados');
  if (/(.)\1{10}|(?:https?:\/\/[^\s]+[\s\S]*?){3}/i.test(text)||submissionCount>=6) flags.push('Posible spam o frecuencia alta');
  if (recent.some(item=>item.type===data.type&&normalize(item.text)===normalize(data.text)&&item.source===data.source&&item.total===data.total&&item.attendees===data.attendees&&item.unit===data.unit&&item.date===data.date)) flags.push('Posible duplicado');
  if (data.source&&['bit.ly','tinyurl.com','t.co'].includes(domainOf(data.source))) flags.push('Enlace acortado');
  if(data.type==='quote'&&data.perPerson&&(data.perPerson<1||data.perPerson>2000)) flags.push('Precio por persona atípico');
  if (reference>0&&data.perPerson&&(data.perPerson<reference/4||data.perPerson>reference*4)) flags.push('Precio fuera del rango orientativo');
  return flags;
}
export const contributionTypes={
  experience:'Experiencia',quote:'Presupuesto comunicado',publicPrice:'Precio público orientativo',menu:'Menú',terms:'Condiciones',photo:'Fotografía propia',layout:'Plantilla de salón'
};
export function contributionData(input,check){
  const type=input.type;
  const text=typeof input.text==='string'?input.text.trim():'';
  check(input.consent===true&&Object.hasOwn(contributionTypes,type)&&text.length<=2500,'Confirma que quieres publicar contenido autorizado.');
  const source=catalogUrl(input.source,check);
  const data={type,text,source};
  if(type==='photo') check(source,'Añade el enlace a tu propia fotografía.');
  if(['quote','publicPrice'].includes(type)){
    check(type!=='publicPrice'||source,'Añade la fuente del precio público.');
    const {total,attendees,unit,date}=input;
    check(typeof total==='number'&&Number.isFinite(total)&&total>0&&total<=10000000&&['total','person'].includes(unit)&&dateValid(date),'Indica importe, unidad y fecha del presupuesto.');
    check(attendees==null||Number.isInteger(attendees)&&attendees>0&&attendees<=100000,'El número de asistentes no es válido.');
    Object.assign(data,{total,attendees:attendees??null,unit,date,perPerson:unit==='person'?total:attendees?Math.round(total*100/attendees)/100:null});
  }
  if(type==='layout'){
    check(input.authorized===true,'Confirma que puedes compartir el plano.');
    data.items=roomGeometry(input.items,check,false);
    check(data.items.length,'Añade elementos al plano antes de compartir.');
  }
  check(text||source||Object.hasOwn(data,'total')||data.items?.length,'Añade el contenido de la aportación.');
  return data;
}
