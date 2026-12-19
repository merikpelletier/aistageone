import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2, UserRound, ArrowUp, ArrowDown, Upload } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { webUrl } from '@/lib/mimAuthor';

const fields = [
  ['bio', 'Afficher ma biographie', 'Show my biography'],
  ['gallery', 'Afficher ma galerie publique', 'Show my public gallery'],
  ['support', 'Afficher les dons et les commandites', 'Show donations and sponsorships'],
  ['message', 'Permettre de m’écrire', 'Allow private messages'],
  ['group', 'Activer le chat de groupe de cette publication', 'Enable group chat for this publication'],
  ['salon', 'Donner accès à mon salon privé', 'Allow access to my private chat'],
  ['follow', 'Permettre de me suivre', 'Allow readers to follow me'],
  ['links', 'Afficher mes liens personnels', 'Show my personal links'],
];

export default function MimAuthorSettings({ value, onChange, userEmail, dossierId, onUploading, saving }) {
  const t = useStudioTranslation();
  const { data: profile, isLoading } = useQuery({
    queryKey: ['memberProfile', userEmail],
    enabled: value.enabled && !!userEmail,
    queryFn: async () => (await base44.entities.MemberProfile.filter({ user_email: userEmail }))[0] || null,
    refetchOnWindowFocus: 'always',
  });
  const entries = value.publicationLinks;
  const set = (key, next) => onChange({ ...value, [key]: next });
  const patch = (index, changes) => set('publicationLinks', entries.map((item, i) => i === index ? { ...item, ...changes } : item));
  const toggle = (key, label) => <label key={key} className="flex cursor-pointer items-center gap-3 py-1">
    <input type="checkbox" className="h-4 w-4 shrink-0 accent-teal-400" checked={value[key]} onChange={e => set(key,e.target.checked)} />
    {label}
  </label>;
  return <section className="mt-4 space-y-3 border border-white/10 p-3 text-sm text-white">
    {toggle('enabled', <strong>{t('mim.author.connect',{fr:'Associer mon profil public',en:'Link my public profile'})}</strong>)}
    {value.enabled && <>
      <div className="flex flex-wrap items-center gap-3 bg-white/5 p-3">
        {webUrl(profile?.avatar_url) ? <img src={profile.avatar_url} alt="" className="h-11 w-11 rounded-full object-cover" /> : <UserRound size={24} />}
        <strong className="min-w-0 flex-1 break-words">{isLoading ? '…' : profile?.display_name || t('mim.author.name',{fr:'Nom public à compléter',en:'Add a public name'})}</strong>
        <a href="/MemberDashboard?editProfile=1" target="_blank" rel="noopener noreferrer" className="text-teal-300 underline">{t('mim.author.edit',{fr:'Modifier mon profil',en:'Edit my profile'})}</a>
      </div>
      <div className="grid gap-x-4 sm:grid-cols-2">{fields.map(([key,fr,en]) => toggle(key,t('mim.author.setting.'+key,{fr,en})))}</div>
      {value.group && toggle('guestGroup',t('mim.author.setting.guestGroup',{fr:'MIM public gratuit — ouvrir un groupe aux lecteurs avec pseudonyme. Les échanges précédents restent réservés aux membres.',en:'Free public MIM — open a group to readers with nicknames. Earlier conversations remain members-only.'}))}
      <PosterSelection dossierId={dossierId} userEmail={userEmail} posters={value.posters} saving={saving} onUploading={onUploading}
        update={transform=>onChange(current=>({...current,posters:transform(current.posters)}))}/>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
        <strong>{t('mim.author.extra',{fr:'Liens propres à cette publication',en:'Links for this publication'})}</strong>
        <button type="button" className="flex items-center gap-1 text-teal-300" onClick={() => set('publicationLinks',[...entries,{label:'',url:''}])}><Plus size={16}/>{t('mim.author.add',{fr:'Ajouter un lien',en:'Add link'})}</button>
      </div>
      {entries.map((item,i) => <div key={i} className="grid grid-cols-[1fr_auto] items-center gap-2 sm:grid-cols-[1fr_2fr_auto]">
        {['label','url'].map(key => {
          const label = key === 'label' ? t('mim.author.label',{fr:'Nom du lien',en:'Link name'}) : 'https://…';
          return <input key={key} aria-label={label} placeholder={label} type={key === 'url' ? 'url' : 'text'} className="col-start-1 min-w-0 rounded border border-white/20 bg-white/5 p-2 sm:col-auto" value={item[key]} onChange={e => patch(i,{[key]:e.target.value})}/>;
        })}
        <button type="button" aria-label={t('mim.author.remove',{fr:'Supprimer le lien',en:'Remove link'})} className="col-start-2 row-start-1 p-2 text-white/70 sm:col-start-3" onClick={() => set('publicationLinks',entries.filter((_,j)=>i!==j))}><Trash2 size={16}/></button>
      </div>)}
    </>}
  </section>;
}

function PosterSelection({dossierId,userEmail,posters,update,onUploading,saving}) {
  const t = useStudioTranslation();
  const [uploading,setUploading] = useState('');
  const [error,setError] = useState('');
  const catalogue = useQuery({
    queryKey:['mimPosterChoices',userEmail,dossierId],
    queryFn:async()=>{
      const user = await base44.auth.me();
      const rows = await base44.entities.Dossier.filter({created_by_id:user.id,status:'published',access_level:'public'},'title');
      return rows.filter(row=>row.id!==dossierId && (!row.publish_until || Date.parse(row.publish_until)>Date.now()));
    },
  });
  const rows = catalogue.data || [];
  const remaining = rows.filter(row=>!posters.some(item=>item.id===row.id));
  const move = (index,offset) => update(items=>{
    const next = [...items];
    const [item] = next.splice(index,1);
    next.splice(index+offset,0,item);
    return next;
  });
  const replace = (id,image) => update(items=>items.map(item=>item.id===id?{id,image}:item));
  const upload = async (event,id) => {
    const file = event.target.files?.[0];
    event.target.value='';
    if (!file) return;
    setError('');
    if (!file.type.startsWith('image/')) {
      setError(t('mim.posters.image',{fr:'Sélectionnez une image.',en:'Choose an image.'}));
      return;
    }
    setUploading(id);
    onUploading(true);
    try {
      const {file_url} = await base44.integrations.Core.UploadFile({file});
      const image = webUrl(file_url);
      if (!image) throw Error('Upload');
      replace(id,image);
    } catch {
      setError(t('mim.posters.failure',{fr:'Impossible d’importer cette affiche. Réessayez.',en:'Poster upload failed. Please try again.'}));
    } finally {
      setUploading('');
      onUploading(false);
    }
  };
  return <fieldset disabled={!!uploading || saving} className="min-w-0 space-y-3 border-t border-white/10 pt-4">
    <h4 className="font-semibold text-teal-300">{t('mim.posters.heading',{fr:'Promouvoir mes autres œuvres',en:'Promote my other works'})}</h4>
    <p className="text-xs leading-relaxed text-white/70">{t('mim.posters.help',{fr:'Les affiches choisies apparaîtront dans « À découvrir également » sur ce MIM, sans lien vers les œuvres. Laissez la liste vide pour masquer la section.',en:'Selected posters appear under “Also discover” in this MIM without links to the works. Leave the list empty to hide the section.'})}</p>
    {catalogue.isError ? <button type="button" className="underline" onClick={()=>catalogue.refetch()}>{t('mim.posters.retry',{fr:'Réessayer de charger mes œuvres',en:'Retry loading my works'})}</button> :
      <select value="" disabled={!remaining.length} className="w-full rounded-lg border border-white/20 bg-neutral-900 p-3 text-sm"
        aria-label={t('mim.posters.choose',{fr:'Ajouter une œuvre',en:'Add a work'})}
        onChange={event=>{const id=event.target.value;if(id)update(items=>[...items,{id,image:''}]);}}>
        <option value="">{catalogue.isLoading ? '…' : remaining.length ? t('mim.posters.add',{fr:'+ Ajouter une œuvre publiée',en:'+ Add a published work'}) : t('mim.posters.none',{fr:'Aucune autre œuvre publique disponible',en:'No other public works available'})}</option>
        {remaining.map(row=><option key={row.id} value={row.id}>{row.title}</option>)}
      </select>}
    {posters.map(({id,image},index)=>{
      const work = rows.find(row=>row.id===id);
      const src = image || webUrl(work?.cover_image);
      const title = work?.title || (catalogue.isLoading?'…':t('mim.posters.unavailable',{fr:'Œuvre indisponible',en:'Unavailable work'}));
      return <div key={id} className="flex items-start gap-3 rounded-lg border border-white/10 bg-white/5 p-3">
        {src && <img className="aspect-[2/3] w-16 shrink-0 rounded bg-black object-contain" src={src} alt={title}/>}
        <div className="min-w-0 flex-1 space-y-2">
          <strong className="block break-words">{index+1}. {title}</strong>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-2 text-teal-300 focus-within:underline">
              <Upload size={15}/>{uploading===id?'…':t('mim.posters.upload',{fr:'Importer une affiche',en:'Upload a poster'})}
              <input type="file" accept="image/*" className="sr-only" onChange={event=>upload(event,id)}/>
            </label>
            {image && work?.cover_image && <button type="button" className="underline" onClick={()=>replace(id,'')}>{t('mim.posters.restore',{fr:'Utiliser la couverture',en:'Use cover'})}</button>}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" className="rounded border border-white/20 p-2 disabled:opacity-25" disabled={!index} aria-label={t('mim.posters.up',{fr:'Monter',en:'Move up'})+' · '+title} onClick={()=>move(index,-1)}><ArrowUp size={16}/></button>
            <button type="button" className="rounded border border-white/20 p-2 disabled:opacity-25" disabled={index===posters.length-1} aria-label={t('mim.posters.down',{fr:'Descendre',en:'Move down'})+' · '+title} onClick={()=>move(index,1)}><ArrowDown size={16}/></button>
            <button type="button" className="ml-auto p-2 text-white/80" aria-label={t('mim.posters.remove',{fr:'Retirer',en:'Remove'})+' · '+title} onClick={()=>update(items=>items.filter(item=>item.id!==id))}><Trash2 size={16}/></button>
          </div>
        </div>
      </div>;
    })}
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}
