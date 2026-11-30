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
