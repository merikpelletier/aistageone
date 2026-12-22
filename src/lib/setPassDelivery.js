import {maxSetInputs} from './setReferenceLimit.js';
import {materialPrompt} from './setMaterials.js';
import {referenceImage} from './setGroupImages.js';

// The numbered plan and the captioned board stay in the UI. Reserve room for
// the clean base, the optional canvas and every distinct finish sample first.
export function passDelivery(zones,materials=[],visual=false){
  const refs=zones.filter(zone=>!zone.kind);
  const samples=[...new Set(materials.map(m=>m.url).filter(Boolean))];
  const offset=visual?2:1;
  const capacity=maxSetInputs-offset-samples.length;
  if(capacity<1)throw Error('Too many materials');
  const pages=[],positions=new Map();
  let cursor=0;
  while(cursor<refs.length){
    const n=Math.ceil((refs.length-cursor)/(capacity-pages.length));
    const page=refs.slice(cursor,cursor+n);
    pages.push(page);
    page.forEach((zone,i)=>positions.set(zone.number,n===1?{input:offset+pages.length}:
      {input:offset+pages.length,tile:i+1,columns:Math.min(n,Math.ceil(Math.sqrt(n*1.35)))}));
    cursor+=n;
  }
  const locations=new Map(samples.map((url,i)=>[url,offset+pages.length+i+1]));
  const instruction='\nInput and tile positions are internal only. Count tiles left to right, top to bottom. Never render callouts, labels, numbers, border lines or codes. Preserve existing artwork and its lettering.'
    +materialPrompt(materials,locations);
  return {pages,positions,samples,visual,instruction};
}

export async function deliverPass(input,source,mockup,delivery,core,render=referenceImage){
  const upload=async(blob,name)=>{
    if(!blob)throw Error('Missing image');
    const stored=await core.UploadFile({file:new File([blob],name,{type:'image/png'}),saveToVault:false});
    if(stored?.error||!stored?.file_url)throw Error('Upload');
    return stored.file_url;
  };
  const canvas=delivery.visual?await upload(mockup,'mockup.png'):null;
  const boards=[];
  for(const page of delivery.pages){
    const blob=await render(page,new AbortController().signal,false);
    boards.push(await upload(blob,'references-'+(boards.length+1)+'.png'));
  }
  const urls=[source,...(canvas?[canvas]:[]),...boards,...delivery.samples];
  if(!source||urls.length>maxSetInputs||urls.length<2)throw Error('Invalid inputs');
  const data=await core.GenerateImage({...input,reference_image_urls:urls});
  const url=data?.file_url||data?.url;
  if(!url||data?.error||url===source)throw Error(data?.error||'Generation');
  return {url,board:boards[0],boards,...(canvas?{mockup:canvas}:{}),prompt:input.prompt,credits:data.credit_cost};
}
