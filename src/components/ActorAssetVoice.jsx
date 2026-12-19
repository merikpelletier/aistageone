import React,{useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {supabase} from '@/api/supabaseClient';
import {useStudioTranslation} from '@/lib/useStudioTranslation';
import VaultPickerModal from './studio/VaultPickerModal';

export default function ActorAssetVoice({asset,user,licensed}) {
  const t=useStudioTranslation();
  const client=useQueryClient();
  const canEdit=Boolean(user?.id && (user.role==='admin'||asset.owner_id===user.id));
  const {data:category}=useQuery({
    queryKey:['actor-voice-category',asset.category_id],
    enabled:Boolean(asset.category_id && (canEdit||licensed)),
    queryFn:async()=>{
      const {data,error}=await supabase.from('asset_category').select('key,label_en,label_fr').eq('id',asset.category_id).maybeSingle();
      if(error)throw error;
      return data;
    }
  });
  const [draft,setDraft]=useState(asset.actor_details?.studioVoices||{});
  const [lang,setLang]=useState('fr');
  const [picker,setPicker]=useState(false);
  const [approved,setApproved]=useState(false);
  const [status,setStatus]=useState('');
  if(!category || !/\b(actor|acteur)s?\b/i.test(Object.values(category).join(' ')))return null;
  if(!canEdit && (!licensed||!asset.actor_details?.studioVoices))return null;
  const sample=draft[lang];
  const hasAudio=Boolean(draft.fr||draft.en);
  const edit=next=>{setDraft(next);setStatus('');setApproved(false);};
  const save=async()=>{
    if(!canEdit||status==='busy')return;
    setStatus('busy');
    try {
      const details={...asset.actor_details};
      if(hasAudio||draft.direction?.trim())details.studioVoices=draft;
      else delete details.studioVoices;
      const {data,error}=await supabase.from('catalog_asset').update({actor_details:details,updated_at:new Date().toISOString()})
        .eq('id',asset.id).eq('updated_at',asset.updated_at).select('*').single();
      if(error||!data)throw error;
      client.setQueryData(['catalog-asset',asset.id],data);
      setApproved(false);setStatus('saved');
    } catch (error) {setStatus(error?.message?.includes('publication_admin_review_required')?'review':'failed');}
  };
  const button='rounded border border-teal-400/50 px-3 py-2 disabled:opacity-40';
  return <fieldset disabled={status==='busy'} className="mt-4 space-y-3 rounded-xl border border-white/15 p-4 text-sm">
    <legend className="px-2 font-bold">{t('actor.voice.title',{fr:'Voix du personnage',en:'Actor voice'})}</legend>
    <div className="flex flex-wrap gap-2">
      {['fr','en'].map(code=><button type="button" key={code} aria-pressed={lang===code} className={button+(lang===code?' bg-teal-300 text-black':'')} onClick={()=>setLang(code)}>{code.toUpperCase()} {draft[code]?'✓':''}</button>)}
      {canEdit && <button type="button" className={button} onClick={()=>setPicker(true)}>{t('actor.voice.vault',{fr:'Choisir dans la Voûte',en:'Choose from Vault'})}</button>}
    </div>
    {sample && <><p>{sample.name}</p><audio controls preload="none" src={sample.url} className="w-full"/>
      {canEdit && <><label className="block">{t('actor.voice.text',{fr:'Texte exact de l’extrait pour FotoPlay',en:'Exact sample transcript for FotoPlay'})}
        <textarea className="w-full bg-black/50 p-2" value={sample.text} onChange={e=>edit({...draft,[lang]:{...sample,text:e.target.value}})}/></label>
      <button type="button" className={button} onClick={()=>{const next={...draft};delete next[lang];edit(next);}}>{t('actor.voice.remove',{fr:'Retirer cette voix',en:'Remove this voice'})}</button></>}
    </>}
    {canEdit && <>
      <label className="block">{t('actor.voice.direction',{fr:'Direction vocale pour Shoot (timbre, accent, débit)',en:'Voice direction for Shoot (tone, accent, pace)'})}
        <textarea className="w-full bg-black/50 p-2" value={draft.direction||''} onChange={e=>edit({...draft,direction:e.target.value})}/></label>
      {hasAudio && <label className="block"><input type="checkbox" checked={approved} onChange={e=>setApproved(e.target.checked)}/> {t('actor.voice.rights',{fr:'J’autorise la publication des extraits et de leurs textes dans le catalogue et leur réutilisation pour la synthèse vocale sous licence. Je détiens les droits nécessaires.',en:'I have the rights and authorize publishing the samples and transcripts in the catalogue and their licensed reuse for speech synthesis.'})}</label>}
      <button type="button" className={button} disabled={hasAudio && (!approved||[draft.fr,draft.en].some(s=>s&&!s.text?.trim()))} onClick={save}>{t('actor.voice.save',{fr:'Enregistrer la voix',en:'Save voice'})}</button>
      <span role="status" className="ml-2">{status==='saved'?t('actor.voice.saved',{fr:'Voix enregistrée',en:'Voice saved'}):status==='review'?t('actor.voice.review',{fr:'Cette fiche nécessite une modification par l’administration.',en:'This listing requires an administrator edit.'}):status==='failed'?t('actor.voice.failed',{fr:'Échec de l’enregistrement. Actualise la fiche.',en:'Save failed. Refresh the asset.'}):''}</span>
    </>}
    {picker && <VaultPickerModal userEmail={user.email} mediaType="audio" onClose={()=>setPicker(false)} onSelect={(url,name)=>{edit({...draft,[lang]:{url,name,text:''}});setPicker(false);}}/>}
  </fieldset>;
}
