import React from 'react';

const control='mt-1 block w-full min-w-0 rounded border border-white/20 bg-black/60 p-2 text-sm text-white';
export function lookLabels(t){
  return {
    colors:t('colors','Couleurs','Colors'),
    materials:t('materials','Matériaux et textures','Materials and textures'),
    patterns:t('patterns','Motifs','Patterns'),
    finish:t('finish','Finitions','Finishes'),
    ornaments:t('ornaments','Accessoires et ornements','Accessories and ornaments'),
    wear:t('wear','État et vieillissement','Condition and aging'),
    custom:t('custom','Instructions personnalisées','Custom instructions')
  };
}

export default function SetLookFields({t,profile,setProfile,adjust,look,setLook,visual,setVisual,upload,busy}) {
  const texture=profile.type==='texture';
  const field=key=>({value:profile[key],onChange:e=>setProfile({...profile,[key]:e.target.value}),className:control});
  return <fieldset disabled={busy} className="min-w-0 space-y-3 text-sm">
    <div className="grid grid-cols-2 gap-1 rounded-lg bg-black/40 p-1">
      {['object','texture'].map(type=><button key={type} type="button" aria-pressed={profile.type===type}
        onClick={()=>setProfile({...profile,type})}
        className="rounded-md px-2 py-2 font-semibold text-white/75 aria-pressed:bg-teal-300/20 aria-pressed:text-teal-200">
        {type==='object'?t('object','Objet','Object'):t('texture','Texture et revêtement','Texture and covering')}
      </button>)}
    </div>
    {texture&&<>
      <div className="grid grid-cols-3 gap-1 rounded bg-black/30 p-1 text-center text-xs">
        <span className="col-span-2 flex min-h-14 items-center justify-center bg-white/10">{t('flat','Motif complet à plat','Flat full pattern')}</span>
        <span className="flex items-center justify-center bg-white/10">{t('detail','Détail de surface','Surface detail')}</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label>{t('scale','Échelle du motif','Pattern scale')}<input {...field('scale')} maxLength={90} placeholder="30 × 45 cm"/></label>
        <label>{t('direction','Sens de pose','Application direction')}<select {...field('direction')}>
          <option value="free">{t('free','Libre','Free')}</option>
          <option value="horizontal">{t('horizontal','Horizontal','Horizontal')}</option>
          <option value="vertical">{t('vertical','Vertical','Vertical')}</option>
        </select></label>
        <label>{t('repeat','Raccords','Repeat axes')}<select {...field('repeat')}>
          <option value="both">{t('both','Deux axes','Both axes')}</option>
          <option value="horizontal">{t('horizontal','Horizontal','Horizontal')}</option>
          <option value="vertical">{t('vertical','Vertical','Vertical')}</option>
          <option value="none">{t('none','Aucun','None')}</option>
        </select></label>
      </div>
    </>}
    {adjust&&<>
      <div className="grid gap-3 sm:grid-cols-2">
        {Object.entries(lookLabels(t)).map(([key,label])=><label key={key} className={key==='custom'?'sm:col-span-2':''}>{label}
          <input className={control} maxLength={key==='custom'?500:120} value={look[key]||''}
            onChange={e=>setLook({...look,[key]:e.target.value})}/>
        </label>)}
      </div>
      {visual?<div className="flex items-center gap-3"><img className="h-20 w-24 object-contain" src={visual} alt={t('sample','Modèle visuel','Style sample')}/>
        <button type="button" className="underline" onClick={()=>setVisual('')}>{t('remove','Retirer','Remove')}</button></div>:
        <label className="block">{t('sample','Modèle visuel','Style sample')}
          <input className={control} type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)upload(file);}}/>
        </label>}
    </>}
  </fieldset>;
}
