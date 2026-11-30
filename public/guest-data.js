export const guestTypes = ['text','number','date','boolean','choice','multiple'];
export const standardColumns = [
  ['name','Nombre','text'],['contact','Contacto','text'],['group','Grupo','text'],
  ['rsvp','RSVP','choice',['Pendiente','Confirmado','No asiste']],['companions','Acompañantes','number'],
  ['surname','Apellidos','text'],['menu','Menú','choice',[]],['allergies','Alergias','text'],['table','Mesa','text'],
  ['age','Edad','number'],['childMenu','Menú infantil','boolean'],['pays','Paga su plato','boolean'],
  ['contribution','Importe aportado','number'],['transport','Transporte','text'],['accommodation','Alojamiento','text'],
  ['inviteStatus','Estado de invitación','text'],['gifts','Regalos','text'],['notes','Notas','text']
].map(([id,label,type,options],index)=>({id,label,type,options,hidden:index>=5}));
export function guestColumns(config=[]) {
  const configured = new Map(config.map(item=>[item.id,item]));
  const defaults = new Map(standardColumns.map(item=>[item.id,item]));
  return [...new Set([...config.map(item=>item.id),...defaults.keys()])].map(id=>({...defaults.get(id),...configured.get(id)}));
}
export function fromCell(raw,type) {
  if (raw === '' || raw == null) return null;
  if (type==='number') return Number(String(raw).replace(',','.'));
  if (type==='boolean') return ['true','sí','si','1','yes'].includes(String(raw).trim().toLowerCase());
  if (type==='multiple') return String(raw).split('|').map(s=>s.trim()).filter(Boolean);
  return String(raw);
}
export function csvRows(text) {
  const table=[];
  let row=[], cell='', quoted=false;
  const first=text.split(/\r?\n/,1)[0];
  const separator = first.includes('\t')?'\t': first.split(';').length>first.split(',').length?';':',';
  const content=text.replace(/^\uFEFF/,'');
  for (let i=0;i<content.length;i++) {
    const c=content[i];
    if (c==='"' && quoted && content[i+1]==='"') {cell+='"';i++;}
    else if (c==='"' && (quoted || !cell)) quoted=!quoted;
    else if (c===separator && !quoted) {row.push(cell);cell='';}
    else if ((c==='\n'||c==='\r') && !quoted) {
      if (c==='\r'&&content[i+1]==='\n') i++;
      row.push(cell);table.push(row);row=[];cell='';
    } else cell+=c;
  }
  if (quoted) throw new Error('CSV incompleto: revisa las comillas.');
  if (cell || row.length) table.push([...row,cell]);
  return table.filter(line=>line.some(value=>value.trim()));
}
export function cellText(value) {
  return Array.isArray(value)?value.join(' | '):typeof value==='boolean'?(value?'Sí':'No'):value??'';
}
export function exportCsv(columns,guests) {
  const quote=value=>{
    let text=String(cellText(value));
    if (/^[\s]*[=+@-]|^[\t\r\n]/.test(text)) text="'"+text;
    return '"'+text.replaceAll('"','""')+'"';
  };
  return '\uFEFF'+[columns.map(column=>column.label),...guests.map(guest=>columns.map(column=>guest[column.id]))]
    .map(row=>row.map(quote).join(',')).join('\r\n');
}
