// Assemble in the browser. The project stores IDs and settings, never canvas data.
function decode(url){
  return new Promise((resolve,reject)=>{
    const img=new Image();
    img.crossOrigin='anonymous';
    img.onload=()=>resolve(img);
    img.onerror=()=>reject(new Error('image'));
    img.src=url;
  });
}

function surface(width,height){
  const canvas=document.createElement('canvas');
  canvas.width=width;
  canvas.height=height;
  const ctx=canvas.getContext('2d');
  ctx.imageSmoothingQuality='high';
  ctx.fillStyle='#f3f4f4';
  ctx.fillRect(0,0,width,height);
  return ctx;
}

function png(ctx){
  return new Promise((resolve,reject)=>ctx.canvas.toBlob(blob=>{
    if(blob)resolve(blob);else reject(new Error('PNG'));
    ctx.canvas.width=0;
  },'image/png'));
}

function badge(ctx,label,x,y,size){
  ctx.font='bold '+Math.round(size*.66)+'px sans-serif';
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  const width=Math.max(size,ctx.measureText(label).width+size*.4);
  ctx.fillStyle='#092d32';
  ctx.fillRect(x,y,width,size);
  ctx.fillStyle='white';
  ctx.fillText(label,x+width/2,y+size*.53);
  return width;
}

const browserCanvas={surface,decode,png};
export async function placementImage(source,zones,{surface,decode,png}=browserCanvas){
  const img=await decode(source);
  const scale=Math.min(4096/Math.max(img.width,img.height),Math.max(1,2048/img.width));
  const w=Math.round(img.width*scale),h=Math.round(img.height*scale);
  const ctx=surface(w,h);
  ctx.drawImage(img,0,0,w,h);
  const size=Math.max(18,Math.round(Math.min(w,h)*.033));
  const labels=[];
  for(const zone of zones)for(const entry of zone.entries)for(const [l,t,r,b] of entry.boxes){
    const x=l*w/1000,y=t*h/1000;
    for(const [color,weight] of [['#082a30',.16],['#59fff0',.075]]){
      ctx.lineWidth=Math.max(1,size*weight);
      ctx.strokeStyle=color;
      ctx.strokeRect(x,y,(r-l)*w/1000,(b-t)*h/1000);
    }
    labels.push([String(zone.number),x,y]);
  }
  const placed=[];
  for(const [label,x,y] of labels){
    const left=Math.max(0,Math.min(w-size*2,x));
    let top=Math.min(h-size,y);
    for(let n=0;n<placed.length&&placed.some(([a,b])=>Math.abs(a-left)<size*1.4&&Math.abs(b-top)<size);n++)
      top=top+size*1.05>h-size?Math.max(0,y-size*(n+1)):top+size*1.05;
    if(Math.abs(top-y)>size*.5){
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(left+size/2,top+size/2);ctx.stroke();
    }
    badge(ctx,label,left,top,size);
    placed.push([left,top]);
  }
  return png(ctx);
}

export async function referenceImage(zones,signal,annotated=true,{surface,decode,png}=browserCanvas){
  const columns=Math.ceil(Math.sqrt(zones.length*1.35));
  const cols=Math.min(zones.length,columns),rows=Math.ceil(zones.length/cols);
  const cell=Math.min(1024,Math.floor(4096/Math.max(cols,rows)));
  const ctx=surface(cols*cell,rows*cell);
  for(const [index,zone] of zones.entries()){
    if(signal.aborted)throw new Error('cancel');
    const img=await decode(zone.rows[0].image_url);
    const x=(index%cols)*cell,y=Math.floor(index/cols)*cell;
    const pad=cell*.016,header=annotated?cell*.106:pad;
    ctx.fillStyle='#ffffff';
    ctx.fillRect(x+pad,y+pad,cell-pad*2,cell-pad*2);
    if(annotated){
      ctx.fillStyle='#092d32';
      ctx.fillRect(x+pad,y+pad,cell-pad*2,header-pad);
      badge(ctx,zone.code,x+pad,y+pad,header-pad);
    }
    const count=zone.views.length,nx=Math.ceil(Math.sqrt(count)),ny=Math.ceil(count/nx);
    const dx=(cell-2*pad)/nx,dy=(cell-header-pad)/ny;
    zone.views.forEach(({rect:[l,t,w,h]},i)=>{
      const sw=img.width*w,sh=img.height*h;
      const ratio=Math.min((dx-2*pad)/sw,(dy-2*pad)/sh);
      const dw=sw*ratio,dh=sh*ratio;
      ctx.drawImage(img,img.width*l,img.height*t,sw,sh,
        x+pad+i%nx*dx+(dx-dw)/2,y+header+Math.floor(i/nx)*dy+(dy-dh)/2,dw,dh);
    });
  }
  return png(ctx);
}

// Optional hard boundary for a local pass. One lossless PNG at the original size.
export async function localPass(base,result,boxes,{surface,decode,png}=browserCanvas){
  const [before,after]=await Promise.all([decode(base),decode(result)]);
  const w=before.width,h=before.height;
  const ctx=surface(w,h);
  ctx.drawImage(before,0,0);
  ctx.beginPath();
  for(const [l,t,r,b] of boxes){
    const x=Math.floor(l*w/1000),y=Math.floor(t*h/1000);
    ctx.rect(x,y,Math.ceil(r*w/1000)-x,Math.ceil(b*h/1000)-y);
  }
  ctx.clip();
  ctx.drawImage(after,0,0,w,h);
  return png(ctx);
}

// Full reference sheets, including all angles and texture panels. Decode one at a time.
export async function stackReferences(urls){
  const cols=Math.max(1,Math.round(Math.sqrt(urls.length/1.5)));
  const rows=Math.ceil(urls.length/cols);
  const width=Math.min(2048,Math.floor(4096/cols),Math.floor(4096*1.4/rows));
  const height=Math.floor(width/1.4);
  const header=0;
  const ctx=surface(cols*width,rows*height);
  for(const [i,url] of urls.entries()){
    const img=await decode(url);
    const x=i%cols*width,y=Math.floor(i/cols)*height;
    const scale=Math.min(width/img.width,(height-header)/img.height);
    const w=img.width*scale,h=img.height*scale;
    ctx.drawImage(img,x+(width-w)/2,y+header+(height-header-h)/2,w,h);
  }
  const blob=await new Promise((resolve,reject)=>ctx.canvas.toBlob(b=>b?resolve(b):reject(Error('JPEG')),'image/jpeg',.95));
  ctx.canvas.width=0;
  return blob;
}
