import { roomObjects } from './room-data.js';

const cells=['round','rect','chair','floral','floor','wall','door','window','plant','light','dance','decor'];
const units=192;
export function roomPainter(canvas,onReady){
  const pen=canvas.getContext('2d');
  const atlas=new Image();
  atlas.onload=onReady;
  atlas.src='/room-atlas.webp';
  const tile=document.createElement('canvas');
  tile.width=units;tile.height=units;
  let pattern;
  function sprite(key,x,y,w,h){
    if(!atlas.naturalWidth) return;
    const i=cells.indexOf(key);
    pen.drawImage(atlas,i%4*units,Math.floor(i/4)*units,units,units,x,y,w,h);
  }
  function ground(background,layout){
    const {width,length}=layout.dimensions;
    const ring=layout.perimeter?.length>=3?layout.perimeter:[{x:0,y:0},{x:width,y:0},{x:width,y:length},{x:0,y:length}];
    pen.save();pen.beginPath();ring.forEach((p,i)=>i?pen.lineTo(p.x*50,p.y*50):pen.moveTo(p.x*50,p.y*50));pen.closePath();
    pen.fillStyle='#e5cba8';pen.fill();pen.strokeStyle='#947052';pen.lineWidth=4;pen.stroke();pen.clip();
    if(atlas.naturalWidth&&!pattern){
      tile.getContext('2d').drawImage(atlas,0,units,units,units,0,0,units,units);
      pattern=pen.createPattern(tile,'repeat');
    }
    if(pattern){pen.globalAlpha=.56;pen.fillStyle=pattern;pen.fillRect(0,0,3000,3000);pen.globalAlpha=1;}
    pen.beginPath();pen.strokeStyle='#785b402e';pen.lineWidth=1;
    for(let x=0;x<width*50;x+=40){pen.moveTo(x,0);pen.lineTo(x,length*50);}
    for(let y=0;y<length*50;y+=40){pen.moveTo(0,y);pen.lineTo(width*50,y);}
    pen.stroke();pen.restore();
    if(background?.naturalWidth&&background.complete){
      const scale=Math.min(width/background.naturalWidth,length/background.naturalHeight);
      const w=background.naturalWidth*scale,h=background.naturalHeight*scale;
      const ref=layout.referenceBox??{x:(width-w)/2,y:(length-h)/2,width:w,height:h};
      pen.globalAlpha=.66;pen.drawImage(background,ref.x*50,ref.y*50,ref.width*50,ref.height*50);pen.globalAlpha=1;
    }
  }
  function item(object,selected,used){
    const {x,y,width:w,height:h,type,shape,capacity}=object;
    const key=type==='table'&&shape!=='round'?'rect':roomObjects[type].asset;
    pen.save();pen.translate(x,y);pen.rotate(object.angle*Math.PI/180);
    if(type==='table'){
      const count=Math.min(capacity,16);
      const radiusX=w*.56,radiusY=h*.53;
      for(let i=0;i<count;i++){
        const angle=i*Math.PI*2/count;
        pen.save();pen.translate(Math.cos(angle)*radiusX,Math.sin(angle)*radiusY);
        pen.rotate(angle+Math.PI/2);sprite('chair',-21,-22,42,44);pen.restore();
      }
    }
    if(atlas.naturalWidth){
      if(type==='wall'){
        const segments=Math.max(1,Math.round(w/115));
        for(let i=0;i<segments;i++) sprite(key,-w/2+i*w/segments,-h*.95,w/segments+7,h*1.9);
      }else if(type==='floor'&&pattern){
        pen.fillStyle=pattern;pen.fillRect(-w/2,-h/2,w,h);
      }else{
        const factor=type==='table'?1.19:1;
        sprite(key,-w*factor/2,-h*factor/2,w*factor,h*factor);
      }
    }else{
      pen.fillStyle='#f1debf';pen.strokeStyle='#8b6a53';pen.lineWidth=1.5;pen.beginPath();
      if(shape==='round') pen.ellipse(0,0,w/2,h/2,0,0,2*Math.PI);
      else pen.rect(-w/2,-h/2,w,h);
      pen.fill();pen.stroke();
    }
    if(selected){
      pen.strokeStyle='#9b523e';pen.lineWidth=2;pen.setLineDash([6,4]);pen.strokeRect(-w/2-4,-h/2-4,w+8,h+8);
    }
    pen.restore();
    if(type!=='table') return;
    const compact=canvas.clientWidth<550;
    pen.font=(compact?'600 24px':'600 15px')+' system-ui';pen.textAlign='center';pen.textBaseline='middle';
    const occupancy=used+'/'+capacity;
    const label=object.name.match(/^Mesa (\\d+)$/)?.[1]??object.name;
    const labelWidth=Math.min(compact?Math.max(94,w+3):158,pen.measureText(label).width+14);
    const labelHeight=compact?48:38;
    pen.fillStyle='#fff8ea';pen.beginPath();pen.roundRect(x-labelWidth/2,y-labelHeight/2,labelWidth,labelHeight,6);pen.fill();
    pen.fillStyle='#3e281d';
    pen.fillText(label,x,y-(compact?10:8),labelWidth-9);
    pen.fillText(occupancy,x,y+(compact?12:9),labelWidth-9);
  }
  return {ground,item};
}
export function sceneOrder(layout){
  const ranks={floor:0,wall:1,column:1,dance:2,stage:2,door:3,window:3,chair:4,table:5,plant:6,decor:6,floral:7,light:8};
  return [...layout.items].sort((first,second)=>ranks[first.type]-ranks[second.type]);
}
export function storyRoom(create,rectangular=false){
  const make=(type,x,y,more)=>({...create(type,x,y),...more});
  const tables=[[248,235],[420,235],[590,235],[760,235],[238,365],[408,365],[578,365],[748,365],[350,505],[630,505]];
  return [
    make('floor',500,324,{width:901,height:580}),
    make('wall',502,36,{width:895,height:33}),make('wall',52,321,{width:565,height:32,angle:90}),
    make('wall',949,316,{width:560,height:32,angle:90}),make('wall',270,610,{width:427,height:32}),make('wall',740,610,{width:427,height:32}),
    make('door',500,606,{width:108,height:68}),
    ...[275,500,722].map(x=>make('window',x,42,{width:108,height:57})),
    make('table',500,136,{name:'Mesa presidencial',width:254,height:62,style:'presidential',capacity:6,shape:'rectangle'}),
    ...tables.map(([x,y],i)=>make('table',x,y,{name:'Mesa '+(i+1),shape:rectangular?'rectangle':'round',capacity:i%2===0?8:10,width:114,height:106})),
    ...[[92,129],[908,127],[89,321],[909,322],[99,552],[905,546]].map(([x,y])=>make('plant',x,y,{width:82,height:82})),
    ...[165,345,653,837].map(x=>make('light',x,93,{})),
    make('floral',129,588,{}),make('floral',865,582,{}),make('decor',813,520,{})
  ];
}
