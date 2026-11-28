// Accessory-only geometry. The source template is never overwritten.
export function fitAccessoryCanvas(width,height,ratio) {
  const [rw,rh]=ratio.split(':').map(Number);
  const target=rw/rh;
  const canvasWidth=Math.max(width,Math.ceil(height*target));
  const canvasHeight=Math.max(height,Math.ceil(width/target));
  return {x:Math.floor((canvasWidth-width)/2),y:Math.floor((canvasHeight-height)/2),width,height,canvasWidth,canvasHeight};
}
export function accessoryCropRect(layout,width,height) {
  const sx=width/layout.canvasWidth, sy=height/layout.canvasHeight;
  return {x:Math.round(layout.x*sx),y:Math.round(layout.y*sy),width:Math.max(1,Math.round(layout.width*sx)),height:Math.max(1,Math.round(layout.height*sy))};
}
