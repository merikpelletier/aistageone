import React from 'react';
import {useStudioTranslation} from '@/lib/useStudioTranslation';
import {wallName} from '@/lib/setWalls';
import {bands,validGeometry,wallLevels} from '@/lib/setGeometry';

export function WallGuides({geometry}){
  return <div aria-hidden="true" data-wall-guides="" className="pointer-events-none absolute inset-0 border-x border-teal-200">
    {Object.entries(wallLevels(geometry)).map(([key,y])=>
      <div key={key} className="absolute inset-x-0 border-t border-dashed border-teal-200/70" style={{top:y/10+'%'}}/>)}
  </div>;
}

export default function SetGeometry({geometry,onChange,disabled,onSave,dirty}){
  const translate=useStudioTranslation();
  const t=(k,fr,en)=>translate('setdesigner.geometry.'+k,{fr,en});
  const valid=validGeometry(geometry);
  function input(k,title){
    return <label key={k} className="min-w-0 text-sm">{title}
      <input type="number" min={k==='ceiling'?0:0.01} step="any" max={bands[k]!=null?30:undefined} placeholder={String(bands[k]??'—')}
        className="mt-1 block w-full rounded border border-white/20 bg-black/30 p-2" value={geometry[k]??''}
        onChange={e=>{
          const next={...geometry};
          if(!e.target.value)delete next[k];
          else next[k]=e.target.valueAsNumber;
          onChange(next);
        }}/>
    </label>;
  }
  return <details className="rounded-lg border border-white/15 bg-[#17191d] p-4">
    <summary className="cursor-pointer font-bold text-teal-200">{t('title','Géométrie du décor','Set geometry')}</summary>
    <fieldset disabled={disabled} className="mt-3 min-w-0 space-y-3">
      <p className="text-sm">{t('help','Largeur de chaque mur en cm, d’un coin à l’autre. Laisse les mesures inconnues vides. Le plan principal reste intact.','Wall widths in cm from corner to corner. Leave unknown measurements blank. The main view stays intact.')}</p>
      <div className="mx-auto grid max-w-2xl grid-cols-[1fr_0.7fr_1fr] items-center gap-2 text-center">
        <div className="col-span-3 mx-auto w-1/2">{input('Hero',wallName('Hero',translate))}</div>
        {input('Left',wallName('Left',translate))}
        <div aria-hidden="true" className="flex h-20 items-center justify-center border-2 border-teal-200 bg-teal-300/5 text-xl text-teal-200">↑</div>
        {input('Right',wallName('Right',translate))}
        <div className="col-span-3 mx-auto w-1/2">{input('Reverse',wallName('Reverse',translate))}</div>
      </div>
      <p className="text-sm">{t('levels','Hauteurs communes depuis le plancher (cm)','Shared heights above floor (cm)')}</p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {input('height',t('height','Hauteur sous plafond','Ceiling height'))}
        {input('rail',t('rail','Haut des boiseries','Wainscot top'))}
        {input('door',t('door','Haut des portes','Door head'))}
        {input('crown',t('crown','Bas de la corniche','Crown bottom'))}
      </div>
      <p className="text-sm">{t('bands','Pour les nouveaux murs de face, les pointillés de la maquette indiquent les hauteurs. Ils restent dans l’éditeur.','For new frontal walls, dashed lines show heights in the mockup. They stay in the editor.')}</p>
      <div className="grid grid-cols-2 gap-3">
        {input('ceiling',t('ceiling','Plafond visible (%)','Visible ceiling (%)'))}
        {input('floor',t('floor','Plancher visible (%)','Visible floor (%)'))}
      </div>
      {!valid&&<p role="alert" className="text-red-300">{t('levelError','Vérifie les hauteurs croissantes, les dimensions positives et les bandes de 30 % maximum. Le plafond visible peut être à 0 %.','Check increasing heights, positive dimensions and bands up to 30%. Visible ceiling can be 0%.')}</p>}
      <button type="button" className="rounded border border-white/20 px-3 py-2 text-teal-200 disabled:opacity-40" disabled={!dirty||!valid} onClick={onSave}>{t('save','Enregistrer le décor','Save set')}</button>
    </fieldset>
  </details>;
}
