import React, { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Music, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { musicOptions } from '@/lib/mimMusic';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import AtelierAssetPicker from './atelier/AtelierAssetPicker';

const button = 'inline-flex min-h-10 items-center justify-center rounded-lg border border-white/20 px-3 text-sm hover:bg-white/10 disabled:opacity-40';

export default function MimMusicSettings({ value, onChange, userEmail, busy, onBusy, saving }) {
  const translate = useStudioTranslation();
  const t = (key,fr,en) => translate('mim.music.'+key,{fr,en});
  const {tracks,builtins} = musicOptions(value);
  const [vault,setVault] = useState(false);
  const preview = useRef(null);
  const fileInput = useRef(null);
  const update = next => onChange({tracks:next,builtins});
  function add(url,asset) {
    const item = musicOptions({tracks:[{url,title:asset?.name?.replace(/\.[^.]+$/,'')}]}).tracks[0];
    if (!item) return toast.error(t('invalid','Fichier audio inaccessible.','Audio unavailable.'));
    if (tracks.some(track=>track.url===item.url)) return toast.info(t('duplicate','Cette pièce est déjà dans la liste.','This track is already listed.'));
    update([...tracks,item]);
  }
  async function upload(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    onBusy(true);
    try {
      const {file_url} = await base44.integrations.Core.UploadFile({file});
      add(file_url,file);
    } catch {
      toast.error(t('failed','Échec du téléversement audio.','Audio upload failed.'));
    } finally { onBusy(false); }
  }
  function move(index,offset) {
    const next = tracks.slice();
    next.splice(index+offset,0,...next.splice(index,1));
    update(next);
  }
  const fields = [['title',t('title','Titre','Title')],['composer',t('composer','Compositeur','Composer')],['credits',t('credits','Crédits','Credits')]];
  return <fieldset disabled={busy||saving} className="mt-4 min-w-0 space-y-3 rounded-xl border border-white/15 p-4 text-sm text-white">
    <legend className="px-2 font-semibold"><Music className="mr-2 inline text-teal-300" size={17}/>{t('heading','Musique d’ambiance','Background music')}</legend>
    <p className="text-white/70">{t('hint','Le lecteur choisit sa musique pour tout le MIM, indépendamment de la narration.','Readers choose music for the entire MIM independently of narration.')}</p>
    <div className="flex flex-wrap gap-2">
      <input type="file" ref={fileInput} hidden accept="audio/*" onChange={upload}/>
      <button type="button" className={button} onClick={()=>fileInput.current.click()}>{busy?'…':t('upload','Téléverser une pièce','Upload a track')}</button>
      <button type="button" className={button} onClick={()=>{preview.current?.pause();setVault(true);}}>{t('vault','Choisir dans la Voûte','Choose from Vault')}</button>
    </div>
    {tracks.map((track,i)=><div key={track.url} className="space-y-2 rounded-lg bg-white/5 p-3">
      <div className="flex items-center gap-1">
        <span className="mr-auto text-teal-200">{t('track','Piste','Track')} {i+1}</span>
        <button type="button" className={button} disabled={!i} aria-label={t('up','Monter','Move up')} onClick={()=>move(i,-1)}><ArrowUp size={16}/></button>
        <button type="button" className={button} disabled={i===tracks.length-1} aria-label={t('down','Descendre','Move down')} onClick={()=>move(i,1)}><ArrowDown size={16}/></button>
        <button type="button" className={button+' text-rose-300'} aria-label={t('remove','Retirer du MIM','Remove from MIM')} onClick={()=>update(tracks.filter(x=>x!==track))}><Trash2 size={16}/></button>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        {fields.map(([key,label])=><label className="min-w-0 text-xs text-white/70" key={key}>{label}
          <input className="mt-1 block w-full rounded border border-white/20 bg-black/40 p-2 text-sm text-white" value={track[key]}
            onChange={e=>update(tracks.map(x=>x===track?{...x,[key]:e.target.value}:x))}/>
        </label>)}
      </div>
      <audio controls preload="none" className="h-10 w-full" src={track.url} onPlay={e=>{
        if(preview.current!==e.currentTarget) preview.current?.pause();
        preview.current=e.currentTarget;
      }}/>
    </div>)}
    <label className="flex items-center gap-2"><input type="checkbox" checked={builtins} className="accent-teal-300" onChange={e=>onChange({tracks,builtins:e.target.checked})}/>
      {t('defaults','Proposer aussi les ambiances intégrées','Include built-in ambiences')}
    </label>
    {vault && <AtelierAssetPicker mediaType="audio" userEmail={userEmail} onSelect={add} onClose={()=>setVault(false)}/>}
  </fieldset>;
}
