import {guestColumns,standardColumns,guestTypes} from './public/guest-data.js';

export function guestConfig(input, check) {
  check(Array.isArray(input.columns) && input.columns.length <= 55,'Demasiadas columnas.');
  const ids=new Set();
  return input.columns.map(column=>{
    const id=column?.id;
    const standard=standardColumns.find(item=>item.id===id);
    check(typeof id==='string' && (standard || /^custom-[a-f0-9-]{36}$/.test(id)) && !ids.has(id),'Columna inválida o duplicada.');
    ids.add(id);
    const label=standard?.label ?? (typeof column.label==='string'?column.label.trim():'');
    const type=standard?.type ?? column.type;
    const options=id==='rsvp'?standard.options:column.options??[];
    check(label && label.length<=70 && guestTypes.includes(type),'Nombre o tipo de columna inválido.');
    check(Array.isArray(options)&&options.length<=60&&options.every(x=>typeof x==='string'&&x.trim()&&x.length<=80),'Opciones inválidas.');
    return {id,label,type,hidden:id!=='name'&&column.hidden===true,options:[...new Set(options)]};
  });
}

export function guestPatch(input, before, config, check) {
  check(input&&typeof input==='object'&&!Array.isArray(input),'Fila inválida.');
  const result={...before};
  delete result.id;
  const columns=new Map(guestColumns(config).map(item=>[item.id,item]));
  for (const [key,value] of Object.entries(input)) {
    const column=columns.get(key);
    check(column,'Columna desconocida.');
    if (value===null || value==='') {delete result[key];continue;}
    if (value===before[key]) continue;
    const valid = {
      text:()=>typeof value==='string'&&value.length<=4000,
      date:()=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!isNaN(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value,
      number:()=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1000000&&(!['age','companions'].includes(key)||Number.isInteger(value))&&(key!=='companions'||value<=30),
      boolean:()=>typeof value==='boolean',
      choice:()=>typeof value==='string'&&column.options?.includes(value),
      multiple:()=>Array.isArray(value)&&value.length<=60&&value.every(item=>column.options?.includes(item)||(Array.isArray(before[key])&&before[key].includes(item)))
    };
    check(valid[column.type](),'Valor inválido para '+column.label+'.');
    result[key]=typeof value==='string'?value.trim():value;
  }
  check(typeof result.name==='string'&&result.name.length<=160&&result.name.trim(),'Añade un nombre para guardar la fila.');
  result.rsvp??='Pendiente';
  return result;
}
