const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));

export function transformBox([l,t,r,b],handle,[x,y],[u,v]){
  const dx=u-x,dy=v-y;
  if(handle==='move'){
    const left=clamp(l+dx,0,1000-(r-l));
    const top=clamp(t+dy,0,1000-(b-t));
    return [left,top,left+(r-l),top+(b-t)];
  }
  const w=Math.min(10,r-l),h=Math.min(10,b-t);
  return [
    handle.includes('w')?clamp(l+dx,0,r-w):l,
    handle.includes('n')?clamp(t+dy,0,b-h):t,
    handle.includes('e')?clamp(r+dx,l+w,1000):r,
    handle.includes('s')?clamp(b+dy,t+h,1000):b
  ];
}

// Paint smaller objects above covering surfaces, regardless of selection order.
export function orderedBoxes(rows,boxes){
  const area=([l,t,r,b])=>(r-l)*(b-t);
  return rows.flatMap(row=>(boxes[row.id]||[]).map((box,index)=>({row,index,box})))
    .sort((a,b)=>area(b.box)-area(a.box));
}
