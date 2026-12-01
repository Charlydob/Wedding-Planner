import {length,ringArea,setWallEnds,zoneKinds} from './public/plan-geometry.js';
import {roomTypes,tableSummary,weddingRoster,individualSeats} from './public/room-data.js';

export function roomGeometry(raw,check,privateLabels=true,metric=false){
  check(Array.isArray(raw)&&raw.length<=250,'El plano admite hasta 250 elementos.');
  const ids=new Set();
  return raw.map((item,index)=>{
    check(item&&typeof item==='object'&&Object.hasOwn(roomTypes,item.type)&&typeof item.id==='string'&&/^[a-f0-9-]{36}$/.test(item.id)&&!ids.has(item.id),'Elemento de plano inválido.');
    ids.add(item.id);
    const {id,type,x,y,width,height,angle}=item;
    check([[x,0,metric?3000:1000],[y,0,metric?3000:650],[width,6,metric?3000:1000],[height,6,metric?3000:650],[angle,0,359]].every(([v,min,max])=>Number.isFinite(v)&&v>=min&&v<=max),'Medidas de plano inválidas.');
    const name=privateLabels?item.name:roomTypes[type]+' '+(index+1);
    check(typeof name==='string'&&name.trim()&&name.length<=80,'Nombre de elemento inválido.');
    if(type==='table') check(Number.isInteger(item.capacity)&&item.capacity>=1&&item.capacity<=100&&['round','square','rectangle'].includes(item.shape),'Forma o capacidad inválida.');
    if(type==='table'&&item.style!==undefined) check(item.style==='presidential'&&item.shape==='rectangle','La mesa presidencial debe ser rectangular.');
    const object={id,type,x,y,width,height,angle,name,...(type==='table'?{capacity:item.capacity,shape:item.shape,...(['one','all'].includes(item.seatSide)?{seatSide:item.seatSide}:{}),...(item.style?{style:item.style}:{})}:{})};
    if(type==='table'&&item.shape==='square') object.height=object.width;
    if(metric&&type==='wall'&&(item.start||item.end)){
      const {start,end}=item;
      check(validPoint(start)&&validPoint(end)&&length({start,end})>=.12&&length({start,end})<=60,'Extremos de pared inválidos.');
      setWallEnds(object,{start:{x:start.x,y:start.y},end:{x:end.x,y:end.y}});
    }
    if(['door','window'].includes(type)&&typeof item.wallId==='string'&&/^[a-f0-9-]{36}$/.test(item.wallId)) object.wallId=item.wallId;
    return object;
  });
}

const validPoint=point=>point&&[point.x,point.y].every(n=>Number.isFinite(n)&&n>=0&&n<=60);
export function roomZones(raw,check){
  check(Array.isArray(raw)&&raw.length<=40,'El plano admite hasta 40 zonas.');
  const ids=new Set();
  return raw.map(zone=>{
    check(zone&&typeof zone.id==='string'&&/^[a-f0-9-]{36}$/.test(zone.id)&&!ids.has(zone.id)&&Object.hasOwn(zoneKinds,zone.kind),'Zona inválida.');
    ids.add(zone.id);
    const {id,kind,name,points}=zone;
    check(typeof name==='string'&&name.trim()&&name.length<=80&&Array.isArray(points)&&points.length>=3&&points.length<=64&&points.every(validPoint)&&ringArea(points)>=.3,'La zona necesita nombre y una superficie de al menos 0,3 m².');
    return {id,kind,name:name.trim(),points:points.map(({x,y})=>({x,y}))};
  });
}

export function saveRoom(input,guests,check){
  const metric=input.metric===true;
  const items=roomGeometry(input.items,check,true,metric);
  const zones=roomZones(input.zones??[],check);
  const ids=new Set(items.map(item=>item.id));
  check(zones.every(zone=>!ids.has(zone.id)),'El elemento y la zona no pueden compartir identificador.');
  const walls=new Set(items.filter(item=>item.type==='wall').map(item=>item.id));
  for(const item of items) if(item.wallId&&!walls.has(item.wallId)) delete item.wallId;
  check(typeof input.name==='string'&&input.name.trim()&&input.name.length<=100,'Indica el nombre de la sala.');
  const image=input.reference??'';
  check(typeof image==='string'&&image.length<=1450000&&(!image||/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)),'Usa una imagen PNG, JPEG o WebP de hasta 1 MB.');
  if(image){
    const [prefix,base64]=image.split(',');
    const bytes=Buffer.from(base64,'base64');
    check(bytes.length<=1048576&&(
      prefix.includes('png')&&bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))||
      prefix.includes('jpeg')&&bytes.subarray(0,3).equals(Buffer.from('ffd8ff','hex'))||
      prefix.includes('webp')&&bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP'),'Imagen de referencia inválida.');
  }
  const tables=items.filter(item=>item.type==='table');
  const roster=weddingRoster(guests);
  const seen=new Set(),seats=new Set();
  check(Array.isArray(input.assignments)&&input.assignments.length<=1500,'Demasiadas asignaciones.');
  check(input.assignments.every(row=>row&&roster.some(person=>person.id===row.guest)),'Una persona ya no está disponible en esta boda.');
  const entries=input.individual ? input.assignments : individualSeats(input,guests);
  check(entries.length<=1500,'Demasiadas personas asignadas.');
  const assignments=entries.map(row=>{
    const table=tables.find(t=>t.id===row?.table);
    const guest=roster.find(g=>g.id===row?.guest);
    check(table&&guest&&!seen.has(guest.id),'Invitado duplicado o mesa inexistente.');
    seen.add(guest.id);
    const seat=row.seat??null;
    const key=table.id+':'+seat;
    if(seat!==null){
      check(Number.isInteger(seat)&&seat>0&&seat<=table.capacity&&!seats.has(key),'Número de asiento no disponible.');
      seats.add(key);
    }
    return {guest:guest.id,table:table.id,seat};
  });
  for(const table of tables) check(tableSummary(table,assignments,guests).used<=table.capacity,'La mesa '+table.name+' supera su capacidad.');
  const dimensions=input.dimensions??{width:20,length:13};
  check([dimensions.width,dimensions.length].every(value=>Number.isFinite(value)&&value>=3&&value<=60),'Las dimensiones deben estar entre 3 y 60 metros.');
  const perimeter=input.perimeter??[];
  check(Array.isArray(perimeter)&&perimeter.length<=64&&perimeter.every(point=>point&&[point.x,point.y].every(n=>Number.isFinite(n)&&n>=0&&n<=60)),'Perímetro inválido.');
  const referenceBox=input.referenceBox;
  check(!referenceBox||(image&&[referenceBox.x,referenceBox.y,referenceBox.width,referenceBox.height].every(n=>Number.isFinite(n)&&Math.abs(n)<=180)&&referenceBox.width>0&&referenceBox.height>0),'Escala de referencia inválida.');
  return {name:input.name.trim(),items,zones,reference:image,assignments,individual:true,metric,perimeter:perimeter.map(({x,y})=>({x,y})),...(referenceBox?{referenceBox:{x:referenceBox.x,y:referenceBox.y,width:referenceBox.width,height:referenceBox.height}}:{}),dimensions:{width:dimensions.width,length:dimensions.length}};
}
