import { roomObjects } from './room-data.js';
import {seatChair,tableLabel,tableSeats} from './seating.js';
import {floorMaps} from './floor-materials.js';
import {ringCentroid,wallEnds,zoneColors} from './plan-geometry.js';

const cells=['round','rect','chair','floral','floor','wall','door','window','plant','light','dance','decor'];
const units=192;
export function roomPainter(canvas,onReady){
  const pen=canvas.getContext('2d');
  const atlas=new Image();
  atlas.onload=onReady;
  atlas.src='/room-atlas.webp';
  const textures={};
  for(const [kind,src] of Object.entries(floorMaps)){
    const image=new Image();image.onload=()=>{const pattern=pen.createPattern(image,'repeat');pattern?.setTransform?.(new DOMMatrix().scale(145/image.width));textures[kind]=pattern;onReady();};image.src=src;
  }

  function sprite(key,x,y,w,h){
    if(!atlas.naturalWidth) return;
    const i=cells.indexOf(key);
    pen.drawImage(atlas,i%4*units,Math.floor(i/4)*units,units,units,x,y,w,h);
  }
  function ground(background,layout){
    const {width,length}=layout.dimensions;
    const ring=layout.perimeter?.length>=3?layout.perimeter:[{x:0,y:0},{x:width,y:0},{x:width,y:length},{x:0,y:length}];
    pen.save();pen.beginPath();ring.forEach((p,i)=>i?pen.lineTo(p.x*50,p.y*50):pen.moveTo(p.x*50,p.y*50));pen.closePath();
    pen.fillStyle='#f0e9df';pen.fill();pen.strokeStyle='#c5b7a8';pen.lineWidth=2;pen.stroke();
    pen.restore();
    if(background?.naturalWidth&&background.complete){
      const scale=Math.min(width/background.naturalWidth,length/background.naturalHeight);
      const w=background.naturalWidth*scale,h=background.naturalHeight*scale;
      const ref=layout.referenceBox??{x:(width-w)/2,y:(length-h)/2,width:w,height:h};
      pen.globalAlpha=.66;pen.drawImage(background,ref.x*50,ref.y*50,ref.width*50,ref.height*50);pen.globalAlpha=1;
    }
  }
  function zone(zone,selected){
    const {points,kind,name}=zone,center=ringCentroid(points);
    pen.save();pen.beginPath();points.forEach((p,i)=>i?pen.lineTo(p.x*50,p.y*50):pen.moveTo(p.x*50,p.y*50));pen.closePath();
    pen.globalAlpha=.82;pen.fillStyle=zoneColors[kind];pen.fill();
    if(textures[kind]){pen.globalAlpha=.23;pen.fillStyle=textures[kind];pen.fill();}
    pen.globalAlpha=1;
    pen.strokeStyle=selected?'#9b523e':'#9b8877';pen.lineWidth=selected?5:2;pen.setLineDash(selected?[]:[8,5]);pen.stroke();
    pen.font='600 19px system-ui';pen.textAlign='center';pen.textBaseline='middle';pen.fillStyle='#54342a';
    pen.fillText(name,center.x*50,center.y*50,Math.max(48,(Math.max(...points.map(p=>p.x))-Math.min(...points.map(p=>p.x)))*43));pen.restore();
  }
  function item(object,selected,used,worldPerScreen=1){
    if(object.type==='wall'){
      const {start,end}=wallEnds(object);
      pen.save();pen.beginPath();pen.moveTo(start.x*50,start.y*50);pen.lineTo(end.x*50,end.y*50);
      pen.lineCap='round';pen.lineWidth=object.height;pen.strokeStyle=selected?'#9b523e':'#897b6e';pen.stroke();pen.restore();
      return;
    }
    const {x,y,width:w,height:h,type,shape,capacity}=object;
    const key=type==='table'&&shape!=='round'?'rect':roomObjects[type].asset;
    pen.save();pen.translate(x,y);pen.rotate(object.angle*Math.PI/180);
    if(type==='table'){
      for(const seat of tableSeats(object)){
        pen.save();pen.translate(seat.x,seat.y);pen.rotate(seat.angle*Math.PI/180);
        if(atlas.naturalWidth) sprite('chair',-seatChair.width/2,-seatChair.depth/2,seatChair.width,seatChair.depth);
        else{pen.fillStyle='#b78766';pen.fillRect(-seatChair.width/2,-seatChair.depth/2,seatChair.width,seatChair.depth);}
        pen.restore();
      }
    }
    if(atlas.naturalWidth){
      if(type==='floor'){
        pen.fillStyle='#e9e0d4';pen.fillRect(-w/2,-h/2,w,h);
      }else{
        const factor=1;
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
    const size=Math.max(8,Math.min(12*worldPerScreen,w*.20,h*.25));
    pen.font='650 '+size+'px system-ui';pen.textAlign='center';pen.textBaseline='middle';
    const occupancy=used+'/'+capacity,label=tableLabel(object);
    const labelWidth=Math.min(w*.80,Math.max(pen.measureText(label).width,pen.measureText(occupancy).width)+size*.58);
    if(labelWidth<9||size/worldPerScreen<5) return;
    pen.fillStyle='#fffaf1c9';pen.beginPath();pen.roundRect(x-labelWidth/2,y-size*1.1,labelWidth,size*2.2,size*.32);pen.fill();
    pen.fillStyle='#33251f';pen.fillText(label,x,y-size*.52,labelWidth-size*.34);
    pen.fillText(occupancy,x,y+size*.57,labelWidth-size*.34);
  }
  return {ground,zone,item};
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

    make('table',500,136,{name:'Mesa presidencial',width:254,height:62,style:'presidential',capacity:6,shape:'rectangle'}),
    ...tables.map(([x,y],i)=>make('table',x,y,{name:'Mesa '+(i+1),shape:rectangular?'rectangle':'round',capacity:i%2===0?8:10,width:114,height:106})),

  ];
}
