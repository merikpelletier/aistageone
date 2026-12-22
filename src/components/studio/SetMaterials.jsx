import React,{useRef,useState} from 'react';
import {base44} from '@/api/base44Client';
import {useStudioTranslation} from '@/lib/useStudioTranslation';
import {wallName} from '@/lib/setWalls';
import {editMaterial,surfaces} from '@/lib/setMaterials';
import VaultPickerModal from './VaultPickerModal';

const button='rounded border border-white/20 px-3 py-2 text-sm hover:border-teal-300 aria-pressed:border-teal-300 aria-pressed:bg-teal-300/10 disabled:opacity-50';
export default function SetMaterials({config,items,onChange,userEmail,disabled,onSave,dirty,onBusy}){
  const translate=useStudioTranslation();
  const t=(key,fr,en)=>translate('setdesigner.materials.'+key,{fr,en});
  const [view,setView]=useState('shared');
  const [vault,pick]=useState(null);
  const [error,setError]=useState('');
  const uploading=useRef(false);
  const shared=view==='shared';
  const labels={
    walls:t('walls','Murs','Walls'),floor:t('floor','Plancher','Floor'),
    woodwork:t('woodwork','Boiseries et moulures','Woodwork and trim'),
    ceiling:t('ceiling','Plafond','Ceiling'),doors:t('doors','Portes','Doors'),windows:t('windows','Fenêtres','Windows')
  };
  const refs=items.filter(r=>r.id&&r.image_url);
  function update(surface,value){onChange(editMaterial(config,view,surface,value));}
  function assign(surface,url,description){
    if(url)update(surface,{url,description:description||''});
    pick(null);
  }
  async function upload(e,surface,description){
    const file=e.target.files?.[0];
    e.target.value='';
    if(!file||uploading.current)return;
    uploading.current=true;onBusy(true);setError('');
    try{
      const response=await base44.integrations.Core.UploadFile({file,saveToVault:false});
      if(!response?.file_url||response.error)throw Error();
      assign(surface,response.file_url,description);
    }catch{setError(t('failed','Importation impossible. Le matériau précédent est conservé.','Upload failed. Previous material retained.'));}
    finally{uploading.current=false;onBusy(false);}
  }
  return <details className="rounded-lg border border-white/15 bg-[#17191d] p-4">
    <summary className="cursor-pointer font-semibold text-teal-200">{t('title','Matériaux et textures du décor','Set materials and textures')} · {Object.keys(config.shared||{}).length}/{surfaces.length}</summary>
    <fieldset disabled={disabled} className="mt-3 min-w-0 space-y-3 text-white">
      <p className="text-sm text-white/75">{t('help','Définis les surfaces communes une fois. Choisis une vue pour y remplacer une finition. Les images déjà créées restent intactes.','Set shared finishes once. Choose a view to override a finish. Existing images stay unchanged.')}</p>
      <div className="flex flex-wrap gap-2">{['shared','Hero','Left','Right','Reverse'].map(key=>
        <button type="button" className={button} key={key} aria-pressed={key===view} onClick={()=>setView(key)}>
          {key==='shared'?t('all','Tout le décor','Entire set'):wallName(key,translate)}{key!=='shared'&&config[key]?' · '+Object.keys(config[key]).length:''}
        </button>)}</div>
      {surfaces.map(surface=>{
        const own=config[view]?.[surface]!==undefined;
        const item=config[view]?.[surface]??config.shared?.[surface]??{};
        const {id,url,description=''}=item;
        const image=id?refs.find(r=>r.id===id)?.image_url:url;
        const inherited=!shared&&!own;
        return <div key={surface} className="grid min-w-0 items-center gap-2 border-t border-white/10 pt-3 lg:grid-cols-[12rem_minmax(0,1fr)_minmax(0,1.2fr)_auto]">
          <div className="flex items-center gap-2">
            {image&&<a href={image} target="_blank" rel="noreferrer"><img className="h-12 w-12 rounded object-cover" src={image} alt={labels[surface]}/></a>}
            <div className="text-sm font-semibold">{labels[surface]}
              {inherited&&<div className="text-xs font-normal text-white/60">{t('inherited','Commun','Shared')}</div>}
            </div>
          </div>
          <select className="w-full min-w-0 rounded border border-white/15 bg-zinc-900 p-2 text-sm" aria-label={labels[surface]}
            value={id|| (url?'uploaded':'')} onChange={e=>update(surface,{id:e.target.value,description})}>
            <option value="">{t('noImage','Sans image','No image')}</option>
            {url&&<option value="uploaded" disabled>{t('imported','Image importée','Imported image')}</option>}
            {id&&!image&&<option disabled value={id}>{t('missing','Fiche absente · image ignorée','Missing card · image skipped')}</option>}
            {refs.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
          </select>
          <input className="min-w-0 rounded border border-white/15 bg-black/30 p-2 text-sm" maxLength={600} value={description}
            aria-label={labels[surface]+' · '+t('desc','Description','Description')}
            placeholder={t('details','Description, couleur, motif…','Description, colour, pattern…')}
            onChange={e=>update(surface,{...item,description:e.target.value})}/>
          <div className="flex flex-wrap gap-1">
            <label className={button+' cursor-pointer'}>{t('upload','Importer','Upload')}
              <input className="hidden" type="file" accept="image/*" onChange={e=>upload(e,surface,description)}/></label>
            <button type="button" className={button} onClick={()=>pick({surface,description})}>{t('vault','Voûte','Vault')}</button>
            {own&&<button type="button" className={button} onClick={()=>update(surface,undefined)}>
              {shared?t('clear','Effacer','Clear'):t('reset','Reprendre le commun','Use shared')}</button>}
          </div>
        </div>;
      })}
      {error&&<p role="alert">{error}</p>}
      {dirty&&<button type="button" className={button+' text-teal-200'} onClick={onSave}>{t('save','Enregistrer le décor','Save set')}</button>}
    </fieldset>
    {vault&&<VaultPickerModal userEmail={userEmail} onSelect={url=>assign(vault.surface,url,vault.description)} onClose={()=>pick(null)}/>}
  </details>;
}
