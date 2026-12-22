import React from 'react';
import {orderedBoxes,transformBox} from '@/lib/setWallBoxes';

export default function SetWallBoxes({rows,boxes,positions,active,index,mode,drawing,frame,remove,t}){
  return orderedBoxes(rows,boxes).map(({row,box,index:i})=>{
    const chosen=active===row.id&&i===index;
    const editing=mode==='edit';
    const rect=chosen&&drawing?.handle?transformBox(box,drawing.handle,drawing.start,drawing.end):box;
    const label=positions.get(row.id)+' · '+row.name;
    return <div key={JSON.stringify([row.id,i])} style={frame(rect)} data-item={row.id} data-index={i}
      className={'absolute border border-teal-300 bg-teal-300/10 '+(editing?'cursor-move':'pointer-events-none')+(chosen?' ring-2 ring-inset ring-white':'')}>
      <span title={label} className={'pointer-events-none absolute left-0 max-w-full truncate rounded-sm bg-[#092d32] px-1 text-xs font-bold text-white '+(chosen&&editing?'top-1/2 -translate-y-1/2':'top-0')}>{label}</span>
      {editing&&chosen&&<>
        <button type="button" aria-label={t('eraseBox','Effacer le cadre','Delete box')+' · '+label}
          onPointerDown={e=>e.stopPropagation()} onClick={()=>remove(i)}
          className="absolute right-1 top-3 z-[3] grid h-7 w-7 cursor-pointer place-items-center rounded-full border border-white bg-red-900 text-xl leading-none text-white">×</button>
        {['nw','ne','sw','se'].map(handle=><span key={handle} data-handle={handle}
          style={{cursor:handle+'-resize',[handle[0]==='n'?'top':'bottom']:-5,[handle[1]==='w'?'left':'right']:-5}}
          className="absolute z-[2] grid h-6 w-6 place-items-center">
          <span className="h-3 w-3 rounded-sm border border-black bg-white"/>
        </span>)}
      </>}
    </div>;
  });
}
