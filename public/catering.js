import {weddingRoster} from './room-data.js';

export const reportDefaults={summary:true,byTable:false,names:false,seats:false,menus:false,allergies:false,children:false,notes:false};
export const reportFields={summary:'Resumen de menús y cantidades',byTable:'Desglose por mesa',names:'Nombre de los invitados',seats:'Número de asiento',menus:'Menús individuales',allergies:'Alergias e intolerancias',children:'Menús infantiles',notes:'Notas de invitados (revisar antes de enviar)'};
const count=(rows, key)=>[...rows.reduce((groups,row)=>{
  const value=key(row);groups.set(value,(groups.get(value)??0)+1);return groups;
},new Map())].sort(([a],[b])=>a.localeCompare(b,'es'));
const meal=row=>row.menu||'Sin menú';
const children=row=>row.childMenu===true||/(?:^|[^\p{L}])(?:infantil(?:es)?|niñ[oa]s?)(?:$|[^\p{L}])/iu.test(row.menu??'');

export function cateringReport({wedding,venue,layout,guests,fields,generated=new Date()}){
  const byPerson=new Map(layout.assignments.map(assignment=>[assignment.guest,assignment]));
  const confirmed=new Set(guests.filter(guest=>guest.rsvp==='Confirmado').map(guest=>guest.id));
  const tables=new Map(layout.items.filter(item=>item.type==='table').map(item=>[item.id,item.name]));
  const included=weddingRoster(guests).filter(person=>confirmed.has(person.parent)||byPerson.has(person.id)).map(person=>{
    const allocation=byPerson.get(person.id);
    return {...person,confirmed:confirmed.has(person.parent),table:tables.get(allocation?.table)??'Sin mesa',seat:allocation?.seat};
  });
  const sections=[];
  const totals=count(included,meal);
  if(fields.summary) sections.push({title:'Resumen de menús',columns:['Menú','Cantidad'],rows:totals});
  if(fields.byTable){
    const groups=Map.groupBy(included,row=>row.table);
    sections.push({title:'Desglose por mesa',columns:['Mesa','Menú','Cantidad'],rows:[...groups].flatMap(([table,rows])=>count(rows,meal).map(([menu,n])=>[table,menu,n]))});
  }
  if(fields.children) sections.push({title:'Menús infantiles',columns:['Menú infantil','Cantidad'],rows:count(included.filter(children),meal)});
  const details=[['names','Invitado',row=>[row.name,row.surname].filter(Boolean).join(' ')],['seats','Asiento',row=>row.seat??'—'],['menus','Menú',meal],['allergies','Alergias e intolerancias',row=>row.allergies||'—'],['notes','Notas para el servicio',row=>row.notes||'—']].filter(([key])=>fields[key]);
  if(details.length){
    const ordered=[...included].sort((a,b)=>a.table.localeCompare(b.table,'es',{numeric:true})||(a.seat??999)-(b.seat??999));
    sections.push({title:'Detalle de servicio',columns:['Mesa',...details.map(([,label])=>label)],rows:ordered.map(row=>[row.table,...details.map(([, ,value])=>value(row))])});
  }
  const missing=included.filter(person=>person.confirmed&&!person.menu).length;
  const omitted=fields.allergies?0:included.filter(person=>String(person.allergies??'').trim()).length;
  return {wedding:wedding.name??'Nuestra boda',date:wedding.date??'',venue:venue??'',generated:generated.toISOString(),total:included.length,sections,missing,omitted};
}

export const reportDate=iso=>iso?new Intl.DateTimeFormat('es-ES',{dateStyle:'medium'}).format(new Date(iso.length===10?iso+'T12:00:00':iso)):'Por definir';
export function reportMetadata(report){
  return [['Boda',report.wedding],['Fecha de la boda',reportDate(report.date)],...(report.venue?[['Establecimiento',report.venue]]:[]),
    ['Comensales incluidos',report.total],['Generado el',reportDate(report.generated)]];
}
