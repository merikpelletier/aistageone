// Round the two cuts independently, then copy retained columns at native resolution.
export function wallCrop(width,left,right){
  if(!Number.isInteger(width)||width<1||![left,right].every(n=>Number.isFinite(n)&&n>=0&&n<=45))
    throw Error('Invalid wall crop');
  const x=Math.round(width*left/100);
  const kept=width-x-Math.round(width*right/100);
  if(kept<1)throw Error('Empty wall crop');
  return {x,kept,width};
}

export function cropConstruction(construction,{x,kept,width}){
  const next={...construction,base:'current'};
  const project=n=>Math.max(0,Math.min(1000,Math.round((n*width-1000*x)/kept)));
  for(const stage of ['architecture','decor','furniture']){
    const plan=next[stage];
    if(!plan?.boxes)continue;
    const boxes={};
    for(const [id,rects] of Object.entries(plan.boxes)){
      boxes[id]=rects.map(([l,t,r,b])=>[project(l),t,project(r),b]).filter(([l,,r])=>r>l);
    }
    next[stage]={...plan,boxes};
  }
  return next;
}
