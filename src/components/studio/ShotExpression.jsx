import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {base44} from '@/api/base44Client';
import {frameBox} from './scenoramaFrame.js';
import {editFace} from './scenoramaFaceZones.js';

async function readImage(url){
  const image=new Image();
  image.crossOrigin='anonymous';
  image.src=url;
  await image.decode();
  return image;
}

// Only the marked region can receive pixels from the provider, even on a shared MASTER.
export async function renderExpression(url,{name,box,reference},instruction,prepare,t,quote){
  const source=await readImage(url);
  const w=source.naturalWidth,h=source.naturalHeight;
  const x=box.x*w,y=box.y*h,bw=box.w*w,bh=box.h*h;
  if(Math.max(bw,bh)>Math.min(w,h)) throw Error(t('scenorama.expression.large',{fr:'Resserre le cadre autour du visage.',en:'Draw a smaller box around the face.'}));
  const size=Math.min(w,h,Math.ceil(Math.max(bw,bh)*1.35));
  const left=Math.max(0,Math.min(w-size,Math.round(x+(bw-size)/2)));
  const top=Math.max(0,Math.min(h-size,Math.round(y+(bh-size)/2)));
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d');
  ctx.drawImage(source,left,top,size,size,0,0,size,size);
  const entries=[{url:canvas.toDataURL('image/png'),labels:[name]}];
  if(reference && reference!==url) entries.push({url:reference,labels:[name]});
  const prompt='Edit image 1 in place. Change only the facial expression and eyeline of '+name+
    ' inside the central face area. Keep the exact identity, age, head size, pose, hair, clothing, accessories, lighting and composition. Do not add glasses or props. No text or borders. '+
    (entries.length>1?'Image 2 is only an identity reference. ':'')+'Expression: '+instruction;
  const response=await base44.integrations.Core.GenerateImage(await prepare(prompt,entries,'1:1',t,quote));
  if(!response?.file_url) throw Error(t('fotoplay.adjust.error_no_image','No adjusted image was returned.'));
  const replacement=await readImage(response.file_url);
  // Feather the edge inward to avoid a visible rectangular seam.
  ctx.clearRect(0,0,size,size);
  ctx.drawImage(replacement,0,0,size,size);
  ctx.globalCompositeOperation='destination-in';
  const gradient=ctx.createRadialGradient(0,0,0,0,0,1);
  gradient.addColorStop(0,'black');
  gradient.addColorStop(.78,'black');
  gradient.addColorStop(1,'transparent');
  ctx.translate(x+bw/2-left,y+bh/2-top);
  ctx.scale(bw/2,bh/2);
  ctx.fillStyle=gradient;
  ctx.fillRect(-2*size/bw,-2*size/bh,4*size/bw,4*size/bh);
  const patch=document.createElement('canvas');
  patch.width=patch.height=size;
  patch.getContext('2d').drawImage(canvas,0,0);
  canvas.width=w;
  canvas.height=h;
  ctx.drawImage(source,0,0);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x,y,bw,bh);
  ctx.clip();
  ctx.drawImage(patch,left,top);
  ctx.restore();
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  if(!blob) throw Error(t('scenorama.expression.canvas',{fr:'Assemblage impossible.',en:'Could not compose image.'}));
  return base44.integrations.Core.UploadFile({file:new File([blob],'expression.png',{type:'image/png'}),saveToVault:false});
}

export default function ShotExpression({review,actors,actor,choose,box,setBox,instruction,setInstruction,generate,busy,error,price,L,button}){
  const drag=useRef(null);
  const [ratio,setRatio]=useState(0);
  useEffect(()=>{
    const img=review.mask?.querySelector('img[data-edit]');
    if(!img)return;
    const loaded=()=>setRatio(img.naturalWidth/img.naturalHeight);
    if(img.naturalWidth)loaded();
    img.addEventListener('load',loaded);
    return ()=>img.removeEventListener('load',loaded);
  },[review.mask]);
  const view=ratio && frameBox(ratio,review.point);
  const visible=box && view && box.x>=view.x-.0001 && box.y>=view.y-.0001 &&
    box.x+box.w<=view.x+view.w+.0001 && box.y+box.h<=view.y+view.h+.0001;
  const point=e=>{
    const r=e.currentTarget.getBoundingClientRect();
    const unit=n=>Math.max(0,Math.min(1,n));
    return {x:view.x+view.w*unit((e.clientX-r.left)/r.width),y:view.y+view.h*unit((e.clientY-r.top)/r.height)};
  };
  const pct=n=>n*100+'%';
  if(!actors.length)return <p>{L('emptyCast','Aucun personnage dans ce plan.','No character in this shot.')}</p>;
  return <section className="space-y-3 text-sm">
    <select className="w-full bg-[#182126] p-2" aria-label={L('actor','Personnage','Character')} value={actor?.id||''}
      disabled={!!busy} onChange={e=>choose(actors.find(a=>a.id===e.target.value))}>
      <option value="" disabled>{L('chooseActor','Choisir un personnage','Choose a character')}</option>
      {actors.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
    </select>
    {actor && <>
      <p className="text-teal-100">{visible ? L('redraw','Vérifie la zone ou redessine-la sur le visage.','Check the area or redraw it on the face.') :
        L('draw','Trace un cadre sur le visage de','Draw a box on the face of')+' '+actor.name+'.'}</p>
      {review.mask && !!view && createPortal(<div data-expression-area="" className="absolute inset-0 z-10 touch-none cursor-crosshair"
        onPointerDown={e=>{
          if(busy||!e.isPrimary||e.button!==0)return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current={start:point(e),mode:'draw'};
        }}
        onPointerMove={e=>{if(drag.current && e.currentTarget.hasPointerCapture(e.pointerId))setBox(editFace(drag.current,point(e)))}}
        onLostPointerCapture={()=>{drag.current=null}}>
        {visible && <div className="absolute border-2 border-teal-300" style={{left:pct((box.x-view.x)/view.w),top:pct((box.y-view.y)/view.h),width:pct(box.w/view.w),height:pct(box.h/view.h)}}/>}
      </div>,review.mask)}
      <textarea className="w-full bg-black/40 p-2" rows={3} disabled={!!busy} maxLength={1000}
        aria-label="Expression" placeholder={L('face','Expression et direction du regard','Expression and eyeline')}
        value={instruction} onChange={e=>setInstruction(e.target.value)}/>
      <button type="button" className={button+' rounded bg-[#23c7be] text-black'}
        disabled={!!busy||!visible||box.w<.002||box.h<.002||!instruction.trim()||price==null} onClick={generate}>
        {L('previewFace','Générer l’expression','Generate expression')} · {price??'—'} {L('credits','crédits','credits')}
      </button>
    </>}
    {error && <p role="alert" className="text-red-300">{error}</p>}
  </section>;
}
