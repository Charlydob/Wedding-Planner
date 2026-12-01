// Pure coordinate transforms adapted from FastTable web/editor/geometry.js and gesture.js.
export const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
export const normalizeAngle=degrees=>((Math.round(degrees)%360)+360)%360;
export function toLocal(point,item){
  const angle=-item.angle*Math.PI/180,dx=point.x-item.x,dy=point.y-item.y;
  return {x:dx*Math.cos(angle)-dy*Math.sin(angle),y:dx*Math.sin(angle)+dy*Math.cos(angle)};
}
export const roomObjects={
  table:{label:'Mesa',size:[110,92],asset:'round'},
  column:{label:'Columna',size:[26,26],asset:'wall'},
  chair:{label:'Silla',size:[35,35],asset:'chair'},
  floral:{label:'Centro floral',size:[45,37],asset:'floral'},
  floor:{label:'Suelo',size:[350,250],asset:'floor'},
  wall:{label:'Pared',size:[218,24],asset:'wall'},
  door:{label:'Puerta',size:[85,46],asset:'door'},
  window:{label:'Ventana',size:[77,34],asset:'window'},
  plant:{label:'Vegetación',size:[60,60],asset:'plant'},
  light:{label:'Iluminación',size:[32,40],asset:'light'},
  dance:{label:'Pista de baile',size:[175,140],asset:'dance'},
  stage:{label:'Escenario',size:[185,76],asset:'dance'},
  decor:{label:'Decoración',size:[62,62],asset:'decor'}
};
export const roomTypes=Object.fromEntries(Object.entries(roomObjects).map(([type,item])=>[type,item.label]));
export const seatsNeeded=guest=>1+Math.min(30,guest.companions??guest.party?.length??0);
export function weddingRoster(guests) {
  return guests.filter(guest=>guest.rsvp!=='No asiste').flatMap(guest=>[
    {...guest,parent:guest.id},
    ...Array.from({length:Math.min(30,seatsNeeded(guest)-1)},(_,index)=>{
      const person=guest.party?.[index]??{};
      return {...person,group:person.group??guest.group,id:guest.id+':'+(index+1),parent:guest.id,name:person.name||guest.name+' · Acompañante '+(index+1)};
    })
  ]);
}
export function weddingAttendance(guests){
  return weddingRoster(guests.filter(guest=>guest.rsvp==='Confirmado')).length;
}
export function individualSeats(layout,guests) {
  const roster=weddingRoster(guests);
  const valid=new Set(roster.map(person=>person.id));
  const items=layout.assignments.filter(row=>valid.has(row.guest));
  if(layout.individual) return items;
  const claimed=new Set(items.map(row=>row.guest));
  return items.flatMap(row=>[row,...roster.filter(person=>person.parent===row.guest&&!claimed.has(person.id))
    .map(person=>({guest:person.id,table:row.table,seat:null}))]);
}
export function tableSummary(table,assignments,guests){
  const roster=weddingRoster(guests);
  const occupants=assignments.filter(row=>row.table===table.id).map(row=>({...row,guest:roster.find(person=>person.id===row.guest)})).filter(row=>row.guest);
  const menus={};
  const allergies=[];
  let used=0;
  for(const {guest} of occupants){
    used++;
    if(guest.menu) Object.defineProperty(menus,guest.menu,{value:(Object.hasOwn(menus,guest.menu)?menus[guest.menu]:0)+1,enumerable:true,configurable:true});
    if(guest.allergies) allergies.push(guest.name+': '+guest.allergies);
  }
  return {used,occupants,menus,allergies};
}
