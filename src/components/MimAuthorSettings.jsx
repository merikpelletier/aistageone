import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2, UserRound } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { webUrl } from '@/lib/mimAuthor';

const fields = [
  ['bio', 'Afficher ma biographie', 'Show my biography'],
  ['gallery', 'Afficher ma galerie publique', 'Show my public gallery'],
  ['support', 'Afficher les dons et les commandites', 'Show donations and sponsorships'],
  ['works', 'Afficher mes autres publications', 'Show my other publications'],
  ['message', 'Permettre de m’écrire', 'Allow private messages'],
  ['group', 'Activer le chat de groupe de cette publication', 'Enable group chat for this publication'],
  ['salon', 'Donner accès à mon salon privé', 'Allow access to my private chat'],
  ['follow', 'Permettre de me suivre', 'Allow readers to follow me'],
  ['links', 'Afficher mes liens personnels', 'Show my personal links'],
];

export default function MimAuthorSettings({ value, onChange, userEmail }) {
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
