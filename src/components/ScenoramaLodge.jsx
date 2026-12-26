import {variantTool,attachVariant} from '@/lib/lodgeVariant';
import {Dialog,DialogContent,DialogTitle} from './ui/dialog';
import CharacterSheetEditor from './CharacterSheetEditor';
import React, {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {ChevronDown, Eye, Plus, Theater, Trash2} from 'lucide-react';
import {toast} from 'sonner';
import {base44} from '@/api/base44Client';
import {useStudioTranslation} from '@/lib/useStudioTranslation';
import {mim} from './MimRegistry';
import {prepareLodge,matchesLook} from '@/lib/scenoramaLodge';
import AtelierAssetPicker from './atelier/AtelierAssetPicker';

const input='mt-1 block w-full min-w-0 rounded-lg border border-white/20 bg-[#181a1e] px-3 py-2 text-sm text-white';
const btn='inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-white/20 px-3 py-2 text-xs font-semibold hover:border-teal-300 disabled:opacity-50';
const active=btn+' bg-teal-300 text-black';
const groups=[
  ['makeup',1,'Maquillage','Makeup'],['hair',1,'Coiffure et couleur','Hair and color'],
  ['beard',1,'Barbe, moustache et favoris','Beard, moustache and sideburns'],['brows',1,'Sourcils','Eyebrows'],
  ['build',2,'Taille, corpulence et proportions','Height, build and proportions'],
  ['costume',3,'Costume','Costume'],['shoes',3,'Chaussures','Shoes'],
  ['jewelry',3,'Bijoux','Jewelry'],['accessory',3,'Accessoires','Accessories'],
];

export default function ScenoramaLodge({dossierId,userEmail,value:saved,onChange,busy,onBusy}) {
  const translate=useStudioTranslation();
  const t=(key,fr,en)=>translate('scenorama.lodge.'+key,{fr,en});
  const [target,setTarget]=useState(null);
  const [open,setOpen]=useState(false);
  const [roleId,setRoleId]=useState('');
  const [search,setSearch]=useState('');
  const [step,setStep]=useState(0);
  const [preview,setPreview]=useState(false);
  const [picker,setPicker]=useState(null);
  const [choices,setChoices]=useState({});
  const query=useQuery({
    queryKey:['publishedLodgeCast',userEmail,dossierId], enabled:open && !!dossierId && !target, retry:1,
    gcTime:0, placeholderData:undefined,
    queryFn:()=>mim('lodgeCast',dossierId),
  });
  const project=query.data?.find(p=>p.id===saved?.projectId);
  const value=project && saved ? {...prepareLodge(project.id,project.cast,saved),enabled:saved.enabled} : null;
  // Inactive historical settings remain recoverable, outside the current cast.
  const currentRoles=value?.roles.filter(r=>project.cast.some(c=>c.id===r.id)) || [];
  const role=currentRoles.find(r=>r.id===roleId) || currentRoles[0];
  const source=project?.cast.find(c=>c.id===role?.id);
  const patch=fields=>onChange({...value,...fields});
  const patchRole=fields=>patch({roles:value.roles.map(r=>r.id===role.id?{...r,...fields}:r)});
  const options=value?.options || [];
  const changeOption=(id,fields)=>patch({options:options.map(o=>o.id===id?{...o,...fields}:o)});
  const steps=[t('face','Mon visage','My face'),t('style','Ma mise en beauté','Hair and makeup'),
    t('shape','Ma morphologie','My build'),t('wardrobe','Mes costumes','My costumes'),
    t('result','Ma transformation','My transformation')];
  const hints=[
    t('faceHint','Prenez cinq photos du visage. Commencez de face, puis passez aux deux trois quarts et aux deux profils.','Take five photos. Start facing forward, then capture both three-quarter views and both profiles.'),
    t('styleHint','Choisissez votre maquillage, votre coiffure et votre pilosité.','Choose makeup, hair and facial hair.'),
    t('shapeHint','Gardez vos proportions ou essayez une autre silhouette.','Keep your proportions or try a different build.'),
    t('sharedDress','Choisissez librement dans la garde-robe commune.','Choose freely from the shared wardrobe.'),
    t('resultHint','Vérifiez vos choix avant de valider la fiche multiangles.','Review your choices before confirming the multi-angle sheet.'),
  ];
  const original=t('none','Aucune sélection','No selection');
  const labelFor=g=>t(g[0],g[2],g[3]);
  function media(title,url,apply,type='image') {
    const audio=type==='audio';
    return <div className="min-w-0 space-y-2">
      <div className="text-xs font-semibold text-white/75">{title}</div>
      {url && (audio?<audio controls preload="none" className="w-full" src={url}/>:
        <img className="h-32 w-full rounded-lg bg-black/40 object-contain" alt={title} src={url}/>)}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} onClick={()=>setPicker({type,apply})}>{t('vault','Voûte','Vault')}</button>
        <label className={btn+' cursor-pointer'}>{t('upload','Téléverser','Upload')}
          <input className="sr-only" type="file" accept={type+'/*'} onChange={async e=>{
            const file=e.target.files?.[0]; e.target.value='';
            if(!file)return;
            onBusy(true);
            try {
              const {file_url}=await base44.integrations.Core.UploadFile({file});
              if(!file_url)throw Error();
              apply(file_url);
            } catch {toast.error(t('failed','Échec du téléversement.','Upload failed.'));}
            finally {onBusy(false);}
          }}/>
        </label>
        {url && <button type="button" className={btn} aria-label={t('remove','Retirer','Remove')+' '+title} onClick={()=>apply('')}><Trash2 size={15}/></button>}
      </div>
    </div>;
  }
  const searching=Boolean(search.trim()) && step>0 && step<4;
  const visibleGroups=groups.filter(g=>searching ? options.some(o=>o.kind===g[0] && matchesLook(o,search,labelFor(g))) : g[1]===step);
  function variants(g) {
    const kind=g[0], items=options.filter(o=>o.kind===kind && (!searching || matchesLook(o,search,labelFor(g))));
    const base=kind==='build'?t('keep','Garder ma morphologie','Keep my build'):original;
    if (preview && !items.length) return null;
    const selected=items.find(o=>o.id===choices[kind]);
    const card=(item,title)=> <button type="button" key={item?.id||'base'}
      className={(item && selected?.id===item.id?active:btn)+' flex-col break-words'}
      onClick={()=>setChoices({...choices,[kind]:item?.id})}>
      {item?.image && <img className="h-28 w-full object-contain" src={item.image} alt=""/>}
      {title}{item?.description && <span className="text-xs font-normal">{item.description}</span>}
    </button>;
    return <section key={kind} className="space-y-2 rounded-lg border border-white/10 bg-black/20 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><strong>{labelFor(g)}</strong>
        {!preview && !searching && <div className="flex flex-wrap gap-2">
          <button type="button" className={active} onClick={()=>{
            setTarget({id:crypto.randomUUID(),projectId:project.id,
              kind,label:labelFor(g),number:items.length+1});
          }}>{t('createVariant','Créer une variante','Create a variant')}</button>
          <button type="button" className={btn} onClick={()=>patch({options:[...options,{kind,id:crypto.randomUUID(),name:'',image:''}]})}>
          <Plus size={14}/>{t('variant','Ajouter une variante','Add variant')}</button></div>}
      </div>
      {preview ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {card(null,base)}
        {items.map(o=>card(o,o.name||labelFor(g)))}
      </div> : items.map((o,i)=><div key={o.id} id={o.id} className="grid min-w-0 gap-3 border-t border-white/10 py-3 sm:grid-cols-2">
        <div className="min-w-0 space-y-3">
          <label className="block">{t('variantName','Nom de la variante','Variant name')} {i+1}
            <input className={input} maxLength={100} value={o.name} onChange={e=>changeOption(o.id,{name:e.target.value})}/></label>
          <label className="block">{t('description','Description du look','Look description')}
            <textarea className={input} maxLength={600} value={o.description||''} onChange={e=>changeOption(o.id,{description:e.target.value})}/></label>
          <label className="block">{t('keywords','Mots-clés séparés par des virgules','Comma-separated keywords')}
            <input className={input} value={(o.keywords||[]).join(',')} onChange={e=>changeOption(o.id,{keywords:e.target.value.split(',')})}
              onBlur={()=>changeOption(o.id,{keywords:(o.keywords||[]).map(k=>k.trim()).filter(Boolean)})}/></label>
          <button type="button" className={btn} onClick={()=>patch({options:options.filter(item=>item.id!==o.id)})}>
            {t('delete','Supprimer la variante','Delete variant')}</button>
        </div>
        {media(t('reference','Référence visuelle','Visual reference'),o.image,image=>changeOption(o.id,{image}))}
      </div>)}
    </section>;
  }
  const summary=groups.flatMap(g=>{
    const entries=options.filter(o=>o.kind===g[0] && o.id===choices[g[0]]);
    return entries.map(o=>[labelFor(g),o]);
  });
  if (target) {
    const tool=variantTool(target.kind);
    const variant={...target,onBusy,cancel:()=>setTarget(null),
      toolName:tool==='actor'?'Actor':tool==='costume'?'Costume Creator':t('accessories','Créateur d’accessoires','Accessory Creator'),
      complete:(name,image)=>{
        const next=attachVariant(value,target,name,image);
        if (!next) throw Error(t('changedRoom','Vérifiez le projet de la loge.','Check the dressing room project.'));
        onChange(next);
        setTarget(null);
        toast.success(t('added','Variante ajoutée. Enregistrez le dossier pour la conserver.','Variant added. Save the dossier to keep it.'));
        requestAnimationFrame(()=>document.getElementById(target.id)?.scrollIntoView({block:'center'}));
      }};
    return <Dialog open onOpenChange={next=>{if (!next && !busy) variant.cancel();}}>
      <DialogContent aria-describedby={undefined} overlayClassName="z-[8499]" onInteractOutside={event=>event.preventDefault()}
        className="z-[8500] block h-[100dvh] w-screen max-w-none overflow-hidden border-0 bg-[#09090b] p-0 text-white sm:rounded-none [&>button]:hidden [&>.actor-studio-inline]:!h-full [&>.actor-studio-inline]:!min-h-0">
        <DialogTitle className="sr-only">{variant.toolName} · {target.label}</DialogTitle>
        <CharacterSheetEditor key={target.id} inlineWorkspace embedded userEmail={userEmail} variant={variant}/>
      </DialogContent>
    </Dialog>;
  }
  return <fieldset disabled={busy} className="mt-4 min-w-0 rounded-xl border border-white/15 text-sm text-white">
    <button type="button" className="flex w-full items-center gap-3 p-4 text-left font-semibold" aria-expanded={open} onClick={()=>setOpen(!open)}>
      <Theater className="text-teal-300" size={20}/>{t('title','SCENORAMA · La loge','SCENORAMA · Dressing room')}
      <ChevronDown size={16} className={'ml-auto '+(open?'rotate-180':'')}/>
    </button>
    {open && <div className="min-w-0 space-y-4 px-4 pb-4">
      {query.isFetching && <p role="status">{t('loading','Lecture de la distribution…','Loading cast…')}</p>}
      {query.isError && <button type="button" className={btn} onClick={()=>query.refetch()}>{t('retry','Réessayer de charger la distribution','Retry loading cast')}</button>}
      {(!dossierId || query.data?.length===0) && <p>{t('link','Ouvrez le dossier créé depuis la publication de votre SCENORAMA pour retrouver sa distribution.','Open the dossier created by publishing your SCENORAMA to access its cast.')}</p>}
      {saved && !project && !!query.data?.length && <p role="alert">{t('mismatch','La loge enregistrée appartient à un autre projet. Créez une loge pour la publication actuelle.','The saved dressing room belongs to another project. Create one for this publication.')}</p>}
      {!value && query.data?.map(p=><div key={p.id} className="flex flex-wrap items-center gap-3">
        <strong>{p.title} · {p.cast.length} {t('roles','rôles','roles')}</strong>
        <button type="button" disabled={!p.cast.length} className={active} onClick={()=>onChange(prepareLodge(p.id,p.cast))}>
          {t('create','Créer la loge','Create dressing room')}</button>
      </div>)}
      {value && <>
        <strong>{project.title} · {currentRoles.length} {t('roles','rôles','roles')}</strong>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2"><input type="checkbox" checked={!!value.enabled} onChange={e=>patch({enabled:e.target.checked})}/>
            {t('enabled','Activer la loge','Enable dressing room')}</label>
          {project && <button type="button" className={btn} onClick={async()=>{
            onBusy(true);
            const updated=await query.refetch().finally(()=>onBusy(false));
            const fresh=updated.data?.find(p=>p.id===value.projectId);
            if(!updated.isError && fresh) onChange({...prepareLodge(fresh.id,fresh.cast,value),enabled:value.enabled});
          }} disabled={query.isFetching}>
            {t('refresh','Actualiser la distribution','Refresh cast')}</button>}
        </div>
        <details className="rounded-lg border border-white/15 p-3">
          <summary className="cursor-pointer font-semibold">{t('theme','Accueil et décor communs','Shared welcome and set')}</summary>
          <label className="mt-3 block">{t('welcome','Message d’accueil','Welcome message')}<textarea className={input} maxLength={1200} value={value.welcome||''} onChange={e=>patch({welcome:e.target.value})}/></label>
          <label className="my-3 flex items-center gap-3">{t('color','Couleur de la loge','Room color')}<input type="color" value={value.color||'#123635'} onChange={e=>patch({color:e.target.value})}/></label>
          <div className="grid gap-4 md:grid-cols-2">
            {media(t('set','Décor','Set'),value.backdrop,backdrop=>patch({backdrop}))}
            {media(t('texture','Texture','Texture'),value.texture,texture=>patch({texture}))}
            {media(t('ambience','Ambiance sonore','Ambient sound'),value.ambience,ambience=>patch({ambience}),'audio')}
          </div>
        </details>
        {role && <>
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-0 flex-1">{t('role','Personnage','Character')}
              <select className={input} value={role.id} onChange={e=>{setRoleId(e.target.value);setChoices({});}}>
                {currentRoles.map(r=><option key={r.id} value={r.id}>{r.displayName || r.name}</option>)}
              </select>
            </label>
            <button type="button" aria-pressed={preview} className={preview?active:btn} onClick={()=>{setPreview(!preview);setChoices({});setSearch('');setStep(0);}}>
              <Eye size={16}/>{preview?t('edit','Retour à la configuration','Back to settings'):t('preview','Aperçu de la loge','Preview dressing room')}</button>
          </div>
          {!preview && <>
            <label className="flex gap-2"><input type="checkbox" checked={role.playable} onChange={e=>patchRole({playable:e.target.checked})}/>{t('play','Rôle proposé aux joueurs','Offer this role to players')}</label>
            {source && <p className="text-xs text-teal-200">{source.appearances} {t('shots','apparitions encadrées','marked appearances')} · {source.lines} {t('lines','passages attribués','assigned lines')}</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              {media(t('portrait','Portrait en costume original','Original costume portrait'),role.portrait,portrait=>patchRole({portrait,customPortrait:true}))}
              <label>{t('intro','Présentation du personnage et indications de jeu','Character introduction and acting notes')}
                <textarea className={input} rows={5} maxLength={2000} value={role.intro} onChange={e=>patchRole({intro:e.target.value})}/></label>
            </div>
          </>}
          {preview && <div className="relative isolate overflow-hidden rounded-xl p-4" style={{backgroundColor:value.color||'#123635'}}>
            {value.backdrop && <img className="absolute inset-0 -z-20 h-full w-full object-cover opacity-70" src={value.backdrop} alt=""/>}
            {value.texture && <img className="absolute inset-0 -z-10 h-full w-full object-cover opacity-20" src={value.texture} alt=""/>}
            <div className="flex flex-wrap items-center gap-4 rounded-lg bg-black/65 p-3">
              {role.portrait && <img src={role.portrait} alt={role.displayName || role.name} className="max-h-52 max-w-full rounded-lg object-contain"/>}
              <div className="min-w-0 flex-1 whitespace-pre-wrap break-words"><p>{value.welcome}</p><h3 className="my-2 text-xl font-bold">{role.displayName || role.name}</h3>{role.intro}</div>
            </div>
            {value.ambience && <audio controls preload="none" className="mt-3 w-full" src={value.ambience}/>}
          </div>}
          <h3 className="border-t border-white/20 pt-4 font-bold">{t('sharedLooks','Looks communs à toute la distribution','Shared looks for the entire cast')} · {options.length}</h3>
          {step>0 && step<4 && <input type="search" className={input} value={search} onChange={e=>setSearch(e.target.value)}
            aria-label={t('search','Rechercher dans tous les looks','Search all looks')} placeholder={t('search','Rechercher dans tous les looks','Search all looks')}/>}
          <div className="flex flex-wrap gap-1">{steps.map((name,i)=><button type="button" key={i} aria-pressed={step===i} className={step===i?active:btn} onClick={()=>{setSearch('');setStep(i);}}>{i+1} · {name}</button>)}</div>
          <p className="text-white/80">{hints[step]}</p>
          {step===0 && <ol className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {[t('front','Face','Front'),t('left34','Trois quarts gauche','Left three-quarter'),t('right34','Trois quarts droit','Right three-quarter'),t('left','Profil gauche','Left profile'),t('right','Profil droit','Right profile')].map((name,i)=>
              <li key={i} className="rounded-lg border border-white/10 bg-black/20 p-2 text-xs"><span className="mr-2 text-teal-300">{i+1}</span>{name}</li>)}
          </ol>}
          {preview && !searching && step>0 && step<4 && !groups.some(g=>g[1]===step && options.some(o=>o.kind===g[0])) &&
            <p className="rounded-lg border border-white/10 p-3">{step===2?t('keep','Garder ma morphologie','Keep my build'):original}</p>}
          {searching && !visibleGroups.length && <p>{t('emptySearch','Aucun look trouvé','No matching looks')}</p>}
          {visibleGroups.map(variants)}
          {step===4 && <div className="space-y-2 rounded-lg bg-black/25 p-3">
            <strong>{preview?t('selected','Choix de l’aperçu','Preview choices'):t('configured','Variantes préparées','Configured variants')}</strong>
            {!preview && groups.map(g=>{const n=options.filter(o=>o.kind===g[0]).length;return n?<p key={g[0]}>{labelFor(g)} · {n}</p>:null;})}
            {(preview?!summary.length:!options.length) && <p>{original}</p>}
            {preview && summary.map(([label,o])=><div className="flex items-center gap-3" key={o.id}>{o.image && <img src={o.image} className="h-16 w-16 object-contain" alt=""/>}{label} · {o.name}</div>)}
          </div>}
          {preview && <div className="flex flex-wrap items-center justify-between gap-2">
            <button type="button" className={btn} disabled={!step} onClick={()=>{setSearch('');setStep(step-1);}}>{t('previous','Précédent','Previous')}</button>
            <span>{step+1} / {steps.length}</span>
            {step<4 ? <button type="button" className={active} onClick={()=>{setSearch('');setStep(step+1);}}>{t('next','Suivant','Next')}</button> :
              <button type="button" className={btn} onClick={()=>{setPreview(false);setSearch('');setStep(0);setChoices({});}}>{t('end','Fermer l’aperçu','Close preview')}</button>}
          </div>}
          {preview && <p className="text-xs text-teal-200">{t('simulation','Aperçu des choix uniquement. Aucune photo prise ni transformation générée.','Choices preview only. No photos taken or transformations generated.')}</p>}
        </>}
        <p className="text-xs text-white/65">{t('save','Enregistrez le dossier pour conserver la configuration de la loge.','Save the dossier to keep the dressing room settings.')}</p>
      </>}
    </div>}
    {picker && <div className="relative z-[150]"><AtelierAssetPicker userEmail={userEmail} mediaType={picker.type} onSelect={url=>picker.apply(url)} onClose={()=>setPicker(null)}/></div>}
  </fieldset>;
}
