// Las plantillas solo llevan arquitectura. Las coordenadas de mobiliario privado no cruzan este límite.
export const permanentItems=new Set(['wall','door','window','column']);
export function architectureSource(plan){
  const {width,length}=plan.dimensions??{width:20,length:13};
  return {
    metric:!!plan.metric,dimensions:{width,length},perimeter:Array.isArray(plan.perimeter)?plan.perimeter.filter(point=>point&&typeof point==='object').map(({x,y})=>({x,y})):[],
    items:(Array.isArray(plan.items)?plan.items:[]).filter(item=>item&&permanentItems.has(item.type)).map(({id,type,x,y,width,height,angle})=>({id,type,x,y,width,height,angle,name:type}))
  };
}
function describe(plan){
  const {width,length}=plan.dimensions,ring=plan.perimeter.length?plan.perimeter:[{x:0,y:0},{x:width,y:0},{x:width,y:length},{x:0,y:length}];
  const center={x:ring.reduce((sum,p)=>sum+p.x,0)/ring.length,y:ring.reduce((sum,p)=>sum+p.y,0)/ring.length};
  const points=ring.map(p=>({...p,type:'perimeter'})),angles=ring.map((p,i)=>Math.atan2(ring[(i+1)%ring.length].y-p.y,ring[(i+1)%ring.length].x-p.x));
  for(const item of plan.items){
    const x=plan.metric?item.x/50:item.x*width/1000,y=plan.metric?item.y/50:item.y*length/650;
    const span=plan.metric?item.width/50:item.width*width/1000,a=item.angle*Math.PI/180;
    if(item.type==='wall'){
      for(const k of [-1,1]) points.push({type:'wall',x:x+k*Math.cos(a)*span/2,y:y+k*Math.sin(a)*span/2});
      angles.push(a);
    }else points.push({type:item.type,x,y,size:span});
  }
  const types=points.reduce((map,p)=>(map[p.type]=(map[p.type]??0)+1,map),{});
  return {signature:Object.keys(types).sort().map(type=>type+':'+types[type]).join(','),scale:Math.max(width,length),points:points.map(p=>({...p,x:p.x-center.x,y:p.y-center.y})),angles:[...new Set(angles.map(a=>Math.round(a*20)/20))].slice(0,10)};
}
export function similarArchitectures(first,second){
  if(first.signature!==second.signature||Math.abs(first.scale-second.scale)>Math.max(.5,first.scale*.075)) return false;
  const tolerance=Math.max(.28,Math.min(first.scale,second.scale)*.048);
  const angles=new Set([0,Math.PI/2,Math.PI,-Math.PI/2]);
  for(const a of first.angles) if(second.angles.length) angles.add(Math.round((a-second.angles[0])*50)/50);
  for(const angle of angles){
    const c=Math.cos(angle),s=Math.sin(angle), remaining=[...first.points];
    for(const point of second.points){
      const x=point.x*c-point.y*s,y=point.x*s+point.y*c;
      let closest=-1,distance=tolerance;
      for(const [i,candidate] of remaining.entries()){
        if(candidate.type!==point.type||Math.abs((candidate.size??0)-(point.size??0))>tolerance) continue;
        const next=Math.hypot(x-candidate.x,y-candidate.y);
        if(next<distance){closest=i;distance=next;}
      }
      if(closest<0) break;
      remaining.splice(closest,1);
    }
    if(!remaining.length) return true;
  }
  return false;
}
export function recommendArchitectures(entries,normalize){
  const clusters=[];
  for(const row of entries){
    const data=architectureSource(row.data),shape=describe(data),room=normalize(row.data.room??'Salón');
    let group=clusters.find(candidate=>candidate.room===room&&similarArchitectures(candidate.shape,shape));
    if(!group){group={room,shape,representative:row.id,contributors:new Set(),updated:row.created};clusters.push(group);}
    if(row.author) group.contributors.add(row.author);
  }
  return clusters.map(({representative,contributors,updated})=>({representative,count:contributors.size,updated}));
}
