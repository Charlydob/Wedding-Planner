// Pure coordinate transforms adapted from FastTable web/editor/geometry.js and gesture.js.
export const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
export const normalizeAngle=degrees=>((Math.round(degrees)%360)+360)%360;
export function toLocal(point,item){
  const angle=-item.angle*Math.PI/180,dx=point.x-item.x,dy=point.y-item.y;
  return {x:dx*Math.cos(angle)-dy*Math.sin(angle),y:dx*Math.sin(angle)+dy*Math.cos(angle)};
}
export const roomTypes={table:'Mesa',wall:'Pared',door:'Puerta',chair:'Silla',dance:'Pista de baile',stage:'Escenario'};
export const seatsNeeded=guest=>1+Math.max(guest.party?.length??0,guest.companions??0);
export function tableSummary(table,assignments,guests){
  const occupants=assignments.filter(row=>row.table===table.id).map(row=>({...row,guest:guests.find(guest=>guest.id===row.guest)})).filter(row=>row.guest);
  const menus={};
  const allergies=[];
  let used=0;
  for(const {guest} of occupants){
    used+=seatsNeeded(guest);
    for(const person of [guest,...guest.party??[]]){
      if(person.menu) Object.defineProperty(menus,person.menu,{value:(Object.hasOwn(menus,person.menu)?menus[person.menu]:0)+1,enumerable:true,configurable:true});
      if(person.allergies) allergies.push((person.name||guest.name+' · acompañante')+': '+person.allergies);
    }
  }
  return {used,occupants,menus,allergies};
}
