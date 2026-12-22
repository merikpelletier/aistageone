// Round the two cuts independently, then copy retained columns at native resolution.
export function wallCrop(width,left,right){
  if(!Number.isInteger(width)||width<1||![left,right].every(n=>Number.isFinite(n)&&n>=0&&n<=45))
    throw Error('Invalid wall crop');
  const x=Math.round(width*left/100);
  const kept=width-x-Math.round(width*right/100);
  if(kept<1)throw Error('Empty wall crop');
  return {x,kept,width};
}

export function wallCropRect(width,height,left,right,top,bottom){
  const vertical=wallCrop(height,top,bottom);
  return {...wallCrop(width,left,right),height,y:vertical.x,keptHeight:vertical.kept};
}

export function cropConstruction(construction,{x,kept,width,y=0,height=1,keptHeight=height}){
  const next={...construction,base:'current'};
  const project=n=>Math.max(0,Math.min(1000,Math.round((n*width-1000*x)/kept)));
  const projectY=n=>Math.max(0,Math.min(1000,Math.round((n*height-1000*y)/keptHeight)));
  for(const stage of ['architecture','decor','furniture']){
    const plan=next[stage];
    if(!plan?.boxes)continue;
    const boxes={};
    for(const [id,rects] of Object.entries(plan.boxes)){
      boxes[id]=rects.map(([l,t,r,b])=>[project(l),projectY(t),project(r),projectY(b)]).filter(([l,t,r,b])=>r>l&&b>t);
    }
    next[stage]={...plan,boxes};
  }
  return next;
}
