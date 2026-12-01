// 50 drawing units per metre, shared by the plan, the scene and seat numbering.
const UNIT=50;
export const seatChair={width:.42*UNIT,depth:.43*UNIT};
const gap=.10*UNIT, pitch=.50*UNIT, radialPitch=.65*UNIT;

export const tableLabel=table=>table.name.match(/^Mesa (\d+)$/)?.[1]??table.name;
export function initials(name){
  return name.trim().split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0,4).map(part=>[...part][0]).join('').toLocaleUpperCase('es');
}

export function tableSeats(table){
  const seats=[];
  let remaining=table.capacity, row=0;
  const add=(x,y,angle)=>seats.push({number:seats.length+1,x,y,angle,row});
  const offset=gap+seatChair.depth/2;
  if(table.shape==='round'){
    while(remaining>0){
      const rx=table.width/2+offset+row*radialPitch,ry=table.height/2+offset+row*radialPitch;
      const limit=Math.max(1,Math.floor(Math.PI/Math.asin(Math.min(1,radialPitch/(2*Math.min(rx,ry))))));
      const count=Math.min(limit,remaining);
      for(let i=0;i<count;i++){
        const a=-Math.PI/2+i*2*Math.PI/count,x=Math.cos(a)*rx,y=Math.sin(a)*ry;
        add(x,y,Math.atan2(y,x)*180/Math.PI-90);
      }
      remaining-=count;row++;
    }
    return seats;
  }
  const oneSide=table.seatSide==='one'||table.seatSide!=='all'&&table.style==='presidential';
  const sides=oneSide?[table.width]:[table.width,table.height,table.width,table.height];
  while(remaining>0){
    const limits=sides.map(length=>Math.max(1,Math.floor(length/pitch)));
    const counts=sides.map(()=>0);
    for(let i=0,portion=Math.min(remaining,limits.reduce((a,b)=>a+b,0));i<portion;i++){
      let side=-1;
      for(let j=0;j<sides.length;j++) if(counts[j]<limits[j]&&(side<0||sides[j]/(counts[j]+1)>sides[side]/(counts[side]+1))) side=j;
      counts[side]++;
    }
    const shift=offset+row*radialPitch;
    counts.forEach((count,side)=>{
      for(let i=0;i<count;i++){
        const position=(i-(count-1)/2)*pitch;
        const placements=[[position,-table.height/2-shift,180],[table.width/2+shift,position,270],[-position,table.height/2+shift,0],[-table.width/2-shift,-position,90]];
        add(...placements[side]);
      }
    });
    remaining-=counts.reduce((a,b)=>a+b,0);row++;
  }
  return seats;
}

export function seatWorld(table,seat){
  const angle=table.angle*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  return {x:table.x+c*seat.x-s*seat.y,y:table.y+s*seat.x+c*seat.y};
}

export function assignSeatNumbers(layout){
  for(const table of layout.items.filter(item=>item.type==='table')){
    const rows=layout.assignments.filter(row=>row.table===table.id);
    const occupied=new Set(rows.map(row=>row.seat).filter(Boolean));
    let number=1;
    for(const row of rows.filter(row=>!row.seat)){
      while(occupied.has(number)) number++;
      if(number<=table.capacity){row.seat=number;occupied.add(number);}
    }
  }
}
export function moveSeat(rows,tableId,from,to,capacity){
  if(!Number.isInteger(from)||from<1||from>capacity||!Number.isInteger(to)||to<1||to>capacity||to===from) return false;
  const origin=rows.find(row=>row.table===tableId&&row.seat===from);
  if(!origin) return false;
  const target=rows.find(row=>row.table===tableId&&row.seat===to);
  origin.seat=to;
  if(target) target.seat=from;
  return true;
}
