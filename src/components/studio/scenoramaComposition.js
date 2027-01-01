export const frameWidth=2048, frameHeight=1152;
export const defaultPlacement={
  actor:{x:50,y:0,zoom:100},
  background:{x:50,y:50,zoom:100},
};

export function placementRect(image, layer, point) {
  const w=image.naturalWidth || image.width, h=image.naturalHeight || image.height;
  const foreground=layer==='actor';
  const scale=point.zoom/100*(foreground ? frameHeight/h : Math.max(frameWidth/w,frameHeight/h));
  const width=w*scale, height=h*scale;
  return {
    x:foreground ? frameWidth*point.x/100-width/2 : (frameWidth-width)*point.x/100,
    y:foreground ? frameHeight*(1+point.y/100)-height : (frameHeight-height)*point.y/100,
    width,height
  };
}

export function drawComposition(canvas, images, placement) {
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,frameWidth,frameHeight);
  ctx.imageSmoothingEnabled=true;
  ctx.imageSmoothingQuality='high';
  for(const layer of ['background','actor']){
    const image=images[layer];
    const {x,y,width,height}=placementRect(image,layer,placement[layer]);
    ctx.drawImage(image,x,y,width,height);
  }
}

export function moveLayer(image, layer, start, dx, dy) {
  const {width,height}=placementRect(image,layer,start);
  const actor=layer==='actor';
  const x=actor?1:1-width/frameWidth, y=actor?1:1-height/frameHeight;
  const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
  return {...start,
    x:clamp(start.x+(Math.abs(x)>.0001?100*dx/x:0),0,100),
    y:clamp(start.y+(Math.abs(y)>.0001?100*dy/y:0),actor?-65:0,actor?80:100)};
}
