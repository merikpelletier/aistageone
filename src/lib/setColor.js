export const neutralGrade={match:0,temperature:0,tint:0,exposure:0,contrast:0,saturation:0,blacks:0,highlights:0,haze:0};
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));

// Sample distributions, not corresponding pixels: props may have moved or changed.
function landmarks(pixels,c){
  const hist=new Uint32Array(256);
  let count=0;
  for(let i=0;i<pixels.length;i+=4){
    if(pixels[i+3]<128)continue;
    hist[pixels[i+c]]++;
    count++;
  }
  let bin=0,total=hist[0];
  return [.005,.05,.15,.32,.5,.68,.84,.93,.975,.995,.999].map(q=>{
    while(bin<255&&total<count*q)total+=hist[++bin];
    return bin;
  });
}

export function colorMatch(pixels,reference){
  return [0,1,2].map(c=>{
    const a=landmarks(pixels,c),b=landmarks(reference,c);
    const knots=[[0,0]];
    // Keep both endpoints and limit corrections in narrow tonal ranges.
    if(a.at(-1)-a[0]>12&&b.at(-1)-b[0]>12){
      a.forEach((x,i)=>{
        const [px,py]=knots.at(-1);
        if(x-px<4||x>250)return;
        const y=clamp(b[i],x-65,x+65);
        knots.push([x,clamp(y,py+(x-px)*.25,Math.min(py+(x-px)*3,255-(255-x)*.25))]);
      });
    }
    knots.push([255,255]);
    const table=new Float32Array(256);
    for(let k=1;k<knots.length;k++){
      const [x,y]=knots[k-1],[end,target]=knots[k];
      for(let v=x;v<=end;v++)table[v]=y+(v-x)*(target-y)/(end-x);
    }
    return table;
  });
}

// Always grade from the unmodified input, including while dragging sliders.
export function gradePixels(input,output,settings,match){
  const s={...neutralGrade,...settings};
  const ev=2**(s.exposure/50);
  const contrast=1+s.contrast/125;
  const veil=s.haze*.42;
  const sat=1+s.saturation/100;
  const tint=s.tint*.21,temp=s.temperature*.30;
  const tables=[temp+tint,-tint,-temp+tint].map((shift,c)=>{
    const table=new Float32Array(256);
    for(let x=0;x<256;x++){
      const y=match?x+(match[c][x]-x)*s.match/100:x;
      const n=y/255;
      let v=((y-veil)*255/(255-veil)*ev-112)*contrast+112;
      v+=shift*(.35+2.6*n*(1-n))+s.blacks*.50*(1-n)**3+s.highlights*.80*n*n;
      table[x]=v;
    }
    return table;
  });
  for(let i=0;i<input.length;i+=4){
    const r=tables[0][input[i]],g=tables[1][input[i+1]],b=tables[2][input[i+2]];
    const l=.2126*r+.7152*g+.0722*b;
    output[i]=l+(r-l)*sat;
    output[i+1]=l+(g-l)*sat;
    output[i+2]=l+(b-l)*sat;
    output[i+3]=input[i+3];
  }
}

export async function colorSource(url){
  const image=new Image();
  image.crossOrigin='anonymous';
  image.src=url;
  await image.decode();
  return image;
}

export function sampleImage(image,limit){
  const canvas=document.createElement('canvas');
  const scale=Math.min(1,limit/Math.max(image.naturalWidth,image.naturalHeight));
  canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
  canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  return ctx.getImageData(0,0,canvas.width,canvas.height);
}

export function renderGrade(canvas,source,settings,match){
  if(canvas.width!==source.width)canvas.width=source.width;
  if(canvas.height!==source.height)canvas.height=source.height;
  const ctx=canvas.getContext('2d');
  const result=ctx.createImageData(source.width,source.height);
  gradePixels(source.data,result.data,settings,match);
  ctx.putImageData(result,0,0);
}

export async function gradePng(image,settings,match){
  const canvas=document.createElement('canvas');
  renderGrade(canvas,sampleImage(image,Infinity),settings,match);
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('PNG')),'image/png'));
}
