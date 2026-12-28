import {transformBox} from './setWallBoxes.js';
import {viewCells,compileGroup,boxesFor} from './setGroups.js';

// Copies point directly to the library card, never to another layer.
export function duplicateWallLayer(group,id,newId){
  const boxes=group.boxes[id];
  if(!group.ids.includes(id)||!boxes?.length||group.free?.[id]||group.ids.includes(newId))return null;
  const source=group.copies?.[id]?.source??id;
  const siblings=group.ids.filter(key=>key===source||group.copies?.[key]?.source===source);
  const number=1+Math.max(1,...siblings.map(key=>group.copies?.[key]?.number||1));
  const left=Math.min(...boxes.map(b=>b[0])),right=Math.max(...boxes.map(b=>b[2]));
  const top=Math.min(...boxes.map(b=>b[1])),bottom=Math.max(...boxes.map(b=>b[3]));
  const width=right-left,height=bottom-top;
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  const candidates=[[width+20,0],[-width-20,0],[0,height+20],[0,-height-20],
    [1000-right,0],[-left,0],[0,1000-bottom],[0,-top]];
  const occupied=siblings.flatMap(key=>group.boxes[key]||[]);
  let best=Infinity,offset=[0,0];
  for(const [x,y] of candidates){
    const dx=clamp(x,-left,1000-right),dy=clamp(y,-top,1000-bottom);
    if(!dx&&!dy)continue;
    const overlap=occupied.reduce((sum,[l,t,r,b])=>sum+
      Math.max(0,Math.min(right+dx,r)-Math.max(left+dx,l))*
      Math.max(0,Math.min(bottom+dy,b)-Math.max(top+dy,t)),0);
    if(overlap<best){best=overlap;offset=[dx,dy];}
  }
  const delta={
    ids:[...group.ids,newId],
    copies:{...group.copies,[newId]:{source,number}},
    boxes:{...group.boxes,[newId]:boxes.map(box=>transformBox(box,'move',[0,0],offset))}
  };
  for(const key of ['art','splits','views','directions']){
    if(group[key]?.[id]!=null)delta[key]={...group[key],[newId]:structuredClone(group[key][id])};
  }
  return delta;
}

export function wallLayers(group,rows){
  const free=group.free||{};
  const ids=group.ids.filter(id=>!free[id]);
  const copies=[];
  for(const id of ids){
    const copy=group.copies?.[id];
    if(!copy)continue;
    const source=rows.find(row=>row.id===copy.source);
    if(source)copies.push({...source,id,name:source.name+' ('+copy.number+')',referenceName:source.name});
  }
  const {zones,missing}=compileGroup({...group,ids},[...rows,...copies]);
  for(const id of group.ids.filter(id=>free[id])){
    const row={id,...free[id]};
    zones.push({number:zones.length+1,rows:[row],entries:[{row,boxes:boxesFor(group,row)}],kind:row.kind});
  }
  const lookup=new Map(zones.flatMap(z=>z.rows.map(row=>[row.id,row])));
  return {zones,missing,layers:group.ids.map(id=>lookup.get(id)).filter(Boolean)};
}

export function placeAt(row,x,y,aspect=32/27){
  const texture=row.profile?.type==='texture';
  const h=texture?700:Math.max(1,Math.round(Math.min(480,600*16/9/aspect)));
  const w=texture?1000:Math.max(1,Math.min(600,Math.round(h*aspect*9/16)));
  const left=Math.max(0,Math.min(1000-w,x-Math.round(w/2))),top=Math.max(0,Math.min(1000-h,y-Math.round(h/2)));
  return [left,top,left+w,top+h];
}

// Remove only light, near-neutral pixels connected to the edge. Keep enclosed whites.
export function cutEdges(data,w,h,threshold){
  const seen=new Uint8Array(w*h),queue=new Int32Array(w*h);
  let end=0;
  function visit(i){
    if(seen[i])return;
    seen[i]=1;
    const p=i*4,r=data[p],g=data[p+1],b=data[p+2];
    const low=Math.min(r,g,b);
    if(!data[p+3]||(low>=threshold&&Math.max(r,g,b)-low<18)){
      data[p+3]=0;
      queue[end++]=i;
    }
  }
  for(let x=0;x<w;x++){visit(x);visit((h-1)*w+x);}
  for(let y=0;y<h;y++){visit(y*w);visit(y*w+w-1);}
  for(let n=0;n<end;n++){
    const i=queue[n];
    if(i%w)visit(i-1);
    if(i%w<w-1)visit(i+1);
    if(i>=w)visit(i-w);
    if(i+w<w*h)visit(i+w);
  }
  let l=w,t=h,r=-1,b=-1;
  for(let i=0;i<w*h;i++)if(data[i*4+3]){
    const x=i%w,y=Math.floor(i/w);
    l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
  }
  return r<0?null:[l,t,r-l+1,b-t+1];
}

export function artSpec(row,group){
  const cells=viewCells(row,group.splits[row.id]);
  const cell=cells.find(c=>c.key===group.views[row.id]?.[0])||cells[0];
  const texture=row.profile?.type==='texture';
  const settings=group.art?.[row.id]||{};
  return {url:row.image_url,rect:cell.rect,texture,trimPanel:cell.key==='pattern'&&!group.splits[row.id],
    threshold:texture?0:settings.threshold??(cell.key==='full'?0:185)};
}

async function decode(url){
  const img=new Image();
  img.crossOrigin='anonymous';
  img.src=url;
  await img.decode();
  return img;
}

export async function loadArt({url,rect,threshold,trimPanel},read=decode,create=()=>document.createElement('canvas')){
  const img=await read(url);
  const [x,y,w,h]=rect.map((v,i)=>v*(i%2?img.height:img.width));
  const pad=rect[2]===1?0:Math.floor(Math.min(w,h)*.012);
  const canvas=create();
  const scale=Math.min(1,1280/Math.max(w,h));
  canvas.width=Math.max(1,Math.round((w-2*pad)*scale));
  canvas.height=Math.max(1,Math.round((h-2*pad)*scale));
  const ctx=canvas.getContext('2d');
  ctx.drawImage(img,x+pad,y+pad,w-2*pad,h-2*pad,0,0,canvas.width,canvas.height);
  // The image model may put the divider slightly left of the requested 2/3 split.
  if(trimPanel){
    const {width,height}=canvas;
    const pixels=ctx.getImageData(0,0,width,height);
    for(let i=Math.floor(.82*width);i<width;i++){
      let pale=0;
      for(let j=0;j<height;j++){
        const p=(j*width+i)*4;
        if(Math.min(pixels.data[p],pixels.data[p+1],pixels.data[p+2])>158)pale++;
      }
      if(pale>height*.94&&i>width*.82+2){
        canvas.width=i-2;
        ctx.putImageData(pixels,0,0);
        break;
      }
    }
  }
  if(threshold){
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
    const bounds=cutEdges(pixels.data,canvas.width,canvas.height,threshold);
    if(bounds){
      canvas.width=bounds[2];canvas.height=bounds[3];
      ctx.putImageData(pixels,-bounds[0],-bounds[1]);
    }
  }
  return canvas;
}

export function paintWall(canvas,base,layers,group,art){
  const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  ctx.clearRect(0,0,w,h);
  ctx.drawImage(base,0,0,w,h);
  for(const row of layers){
    const img=art.get(row.id);
    if(!img)continue;
    for(const [l,t,r,b] of boxesFor(group,row)){
      const x=l*w/1000,y=t*h/1000,width=(r-l)*w/1000,height=(b-t)*h/1000;
      if(row.profile?.type==='texture'){
        const repeat=row.profile.repeat||'both';
        const span=w*(group.art?.[row.id]?.scale||20)/100;
        const tileW=['vertical','none'].includes(repeat)?width:span;
        const tileH=['horizontal','none'].includes(repeat)?height:span*img.height/img.width;
        ctx.save();
        ctx.translate(x,y);
        ctx.scale(tileW/img.width,tileH/img.height);
        ctx.fillStyle=ctx.createPattern(img,'repeat');
        ctx.fillRect(0,0,width*img.width/tileW,height*img.height/tileH);
        ctx.restore();
      }else ctx.drawImage(img,x,y,width,height);
    }
  }
}
