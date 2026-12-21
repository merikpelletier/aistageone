import React from 'react';
import {suggestWall} from '@/lib/setWallLayout';

export default function SetWallLayout({tx,label,inventory,layout,rows,invalid,disabled,onChange}){
  const selected=new Set(rows.map(r=>r.key));
  const choices=[...inventory.values()].filter(item=>!selected.has(item.key));
  const button='rounded border border-white/20 px-2 py-1 text-teal-200 disabled:opacity-30';
  const move=(i,d)=>{
    const next=[...layout];
    next.splice(i+d,0,...next.splice(i,1));
    onChange(next);
  };
  const missing=tx('missingRef','Référence indisponible','Unavailable reference');
  const layers=[
    ['wall',tx('onWall','Mur','Wall')],
    ['below',tx('beneath','Sous le précédent','Below previous')],
    ['front',tx('front','Devant','In front')],
    ['surface',tx('material','Texture','Material')]
  ];
  const thumbnail=item=>item&&<img alt="" loading="lazy" className="h-8 w-10 shrink-0 rounded object-contain bg-white" src={item.image_url}/>;
  return <div>
    <details>
      <summary className="cursor-pointer text-sm text-teal-200">
        {tx('wallRefs','Références du mur','Wall references')} · {layout?rows.length:tx('allRefs','Toutes','All')}
      </summary>
      <fieldset disabled={disabled} className="mt-2 min-w-0 space-y-2 text-xs">
        <p className="text-white/70">{tx('wallOrder','Place les objets de gauche à droite en regardant le mur de face. Les meubles devant le mur suivent leur propre ordre.','Order objects from left to right facing the wall. Furniture in front follows its own order.')}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} onClick={()=>onChange(suggestWall(inventory,label))}>{tx('suggestRefs','Proposer une sélection','Suggest references')}</button>
          {layout&&<button type="button" className={button} onClick={()=>onChange(null)}>{tx('restoreAll','Revenir à toutes','Use all again')}</button>}
          {(!layout||rows.length>0)&&<button type="button" className={button} onClick={()=>onChange([])}>{tx('masterOnly','Maître seul','Master only')}</button>}
        </div>
        {layout&&!rows.length&&<p>{tx('emptyWall','Seul le plan principal sera envoyé.','Only the main view will be sent.')}</p>}
        {rows.map(({item,key,layer},i)=><div className="flex flex-wrap items-center gap-1 border-b border-white/10 pb-2" key={key}>
          <div className="flex min-w-0 flex-1 basis-32 items-center gap-2 break-words">
            {i+1} {thumbnail(item)} <span className="min-w-0">{item?.name||missing}</span>
          </div>
          <div className="flex flex-wrap gap-1">
            <select className="max-w-full rounded bg-neutral-800" aria-label={tx('position','Position','Position')+' '+(i+1)} value={layer}
              onChange={e=>onChange(layout.map((r,j)=>j===i?{...r,layer:e.target.value}:r))}>
              {layers.map(([value,text])=><option key={value} value={value} disabled={value==='below'&&rows[i-1]?.layer!=='wall'}>{text}</option>)}
            </select>
            <button type="button" className={button} disabled={!i} aria-label={tx('up','Monter','Move up')+' '+(i+1)} onClick={()=>move(i,-1)}>↑</button>
            <button type="button" className={button} disabled={i===rows.length-1} aria-label={tx('down','Descendre','Move down')+' '+(i+1)} onClick={()=>move(i,1)}>↓</button>
            <button type="button" className={button} aria-label={tx('removeRef','Retirer la référence','Remove reference')+' '+(i+1)} onClick={()=>onChange(layout.filter((_,j)=>j!==i))}>×</button>
          </div>
        </div>)}
        {!!choices.length&&<details>
          <summary className="cursor-pointer py-1 text-teal-200">{tx('addRef','Ajouter une référence','Add reference')} ({choices.length})</summary>
          <div className="max-h-56 overflow-auto">
            {choices.map(item=><button type="button" key={item.key} className="flex w-full items-center gap-2 p-1 text-left hover:bg-white/10"
              onClick={()=>onChange([...(layout||[]),{key:item.key,layer:item.profile?.type==='texture'?'surface':'wall'}])}>
              + {thumbnail(item)} {item.name}
            </button>)}
          </div>
        </details>}
      </fieldset>
    </details>
    {invalid&&<p role="alert" className="text-xs text-red-200">{tx('fixLayout','Retire les références indisponibles et vérifie que chaque objet placé dessous suit un objet du mur.','Remove unavailable references and place each lower item immediately after a wall item.')}</p>}
  </div>;
}
