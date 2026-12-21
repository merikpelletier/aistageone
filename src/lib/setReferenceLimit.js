// Keep the clean master first. Pack only the overflow, retaining input order.
export const maxSetInputs=14;

export function planSetInputs(urls,limit=maxSetInputs){
  const unique=[...new Set(urls.filter(Boolean))];
  if(!Number.isInteger(limit)||limit<2)throw Error('Invalid reference limit');
  const pages=[],locations=new Map();
  let offset=0;
  while(offset<unique.length){
    const available=limit-pages.length;
    const count=pages.length?Math.floor((unique.length-offset)/available):1;
    const page=unique.slice(offset,offset+Math.max(1,count));
    pages.push(page);
    page.forEach((url,i)=>locations.set(url,page.length===1?pages.length:pages.length+'.'+(i+1)));
    offset+=page.length;
  }
  return {pages,locations,packed:pages.some(page=>page.length>1)};
}

export function pageInstructions(plan,objects=[],anchors=[]){
  if(!plan.packed)return '';
  const ids=urls=>urls.map(url=>plan.locations.get(url));
  return '\nREFERENCE KEY: Input 1 stays intact. A decimal ID P.S identifies tile S of input image P, in reading order. Each numbered tile is an independent reference, even when it contains several views. Do not show numbers, grid, labels or margins.'
    +(anchors.length?' Set references: '+JSON.stringify(ids(anchors))+'.':'')
    +(objects.length?' Composition references in element order: '+JSON.stringify(ids(objects))+'.':'');
}

export async function prepareInputs(plan,assemble){
  const refs=[];
  for(const [i,page] of plan.pages.entries()){
    const url=page.length===1?page[0]:await assemble(page,i+1);
    if(!url)throw Error('Missing reference');
    refs.push(url);
  }
  if(refs.length>maxSetInputs)throw Error('Reference limit');
  return refs;
}
