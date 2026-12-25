import DnaPostAssistant from './DnaPostAssistant';
import {SocialDelivery,SocialHistory,useSocialHistory} from './SocialDelivery';
import {FacebookHistory,FacebookDelivery,useFacebookHistory,deliveryStatus} from './FacebookDelivery';
import participation from '@/lib/participation.json';
import {brands, networks, sectors, publicationLanguage, mediaBrands, destination} from '@/lib/marketingPublishing';
import {useAuth} from '@/lib/AuthContext';
import './PublishingStudio.css';
import React,{useState} from 'react';
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {supabase} from '@/api/base44Client';
import {produceMarketingDraft} from '@/lib/marketingProduction';
const empty=()=>({brand:'aistage',campaign_id:'',network:'facebook',title:'',caption:'',hashtags:'',production_notes:'',destination_path:'/',media_ids:[]});
const field='w-full min-w-0 border border-white/20 bg-neutral-950 px-3 py-2 text-sm text-white';
const btn='border border-white/20 px-3 py-2 text-sm disabled:opacity-40';
const primary='bg-white text-black px-3 py-2 text-sm font-medium disabled:opacity-40';
async function read(table){const {data,error}=await supabase.from(table).select('*').order('created_at',{ascending:false});if(error)throw error;return data;}
function trackedLink(form){try{const url=destination(form);if(!url)return '';url.searchParams.set('utm_source',form.network);url.searchParams.set('utm_medium','social');url.searchParams.set('utm_campaign',form.campaign_id||'marketing');if(form.id)url.searchParams.set('utm_content',form.id);return url.href;}catch{return '';}}
function MediaPreview({row,t,compact=false}){
 const q=useQuery({queryKey:['marketing-publishing-preview',row.id,row.storage_path,row.vault_asset_id],queryFn:async()=>{if(row.storage_path){const {data,error}=await supabase.storage.from('marketing-private').createSignedUrl(row.storage_path,3600);if(error)throw error;return data.signedUrl;}const {data,error}=await supabase.from('vault_asset').select('url').eq('id',row.vault_asset_id).single();if(error)throw error;return data.url;},staleTime:300000});
 if(!q.data)return <span className="text-xs text-white/50">{t(q.isPending?'Loading':'No preview available')}</span>;
 if(row.media_type==='image')return <img src={q.data} alt={row.name} className="max-h-80 w-full object-contain bg-black"/>;
 if(compact)return <span className="text-xs">▶ {t('Video')}</span>;
 let stream=null;try{const u=new URL(q.data),id=u.pathname.split('/')[1];if(u.protocol==='https:'&&/^customer-[a-z0-9]+\.cloudflarestream\.com$/i.test(u.hostname)&&/^[a-z0-9_-]+$/i.test(id))stream=u.origin+'/'+id+'/iframe';}catch{}
 return stream?<iframe src={stream} title={row.name} allowFullScreen className="w-full aspect-video border-0"/>:<video src={q.data} controls preload="metadata" className="w-full max-h-80 bg-black"/>;
}
export default function AdminMarketingPublishingStudio({t,campaigns=[],lang='en'}){
 const qc=useQueryClient();
 const {user}=useAuth();
 const L=(en,fr)=>lang==='fr'&&t(en)===en?fr:t(en);
 const [dirty,mark]=useState(false),[filter,setFilter]=useState(''),[vault,setVault]=useState(false);
 const [term,setTerm]=useState(''),[page,setPage]=useState(0);
 const root=React.useRef(null),previewPanel=React.useRef(null);
 const focusStudio=()=>requestAnimationFrame(()=>{if(root.current?.getBoundingClientRect().top<0)root.current.scrollIntoView({block:'start'});});
 const history=useFacebookHistory();
 const social=useSocialHistory(history.enabled,lang,t);
 const [form,setForm]=useState(null),[brandFilter,setBrandFilter]=useState('sckript'),[search,setSearch]=useState(''),[copied,setCopied]=useState(false),[productionStage,setProductionStage]=useState('');
 const drafts=useQuery({queryKey:['marketing-publication-drafts'],queryFn:()=>read('marketing_publication_drafts')});
 const media=useQuery({queryKey:['marketing-publishing-media'],queryFn:()=>read('marketing_media')});
 const eligible=(media.data||[]).filter(a=>form&&a.authorized&&!a.archived&&mediaBrands(form.brand).includes(a.brand)&&[publicationLanguage(form),'both'].includes(a.language)&&['image','video'].includes(a.media_type)&&(form.network!=='youtube'||a.media_type==='video'));
 const selected=form?.media_ids.map(id=>eligible.find(a=>a.id===id)).filter(Boolean)||[];
 const link=form?trackedLink(form):'';
  const save=useMutation({mutationFn:async()=>{const {id,created_at,updated_at,planned_at,approved_at,approved_by,...payload}=form;payload.title=payload.title.trim();payload.campaign_id=payload.campaign_id||null;const q=id?supabase.from('marketing_publication_drafts').update(payload).eq('id',id).eq('updated_at',updated_at):supabase.from('marketing_publication_drafts').insert(payload);const {data,error}=await q.select('*').single();if(error)throw error;return data;},onSuccess:async data=>{setForm({...data,campaign_id:data.campaign_id||''});mark(false);setBrandFilter(data.brand);await qc.invalidateQueries({queryKey:['marketing-publication-drafts']});}});
 const production=useMutation({
   mutationFn:row=>produceMarketingDraft(row,(stage,percent)=>setProductionStage(t(stage)+(Number.isFinite(percent)?' '+percent+'%':''))),
   onSuccess:async(id,row)=>{
     setProductionStage(t('Production completed'));
     setForm(f=>({...f,media_ids:[id]}));
   },
   onSettled:async(_,error,row)=>{
     await Promise.all([drafts.refetch().then(result=>{
       const saved=result.data?.find(x=>x.id===row.id);
       if(!error&&saved)setForm({...saved,campaign_id:saved.campaign_id||''});
     }),media.refetch()]);
   }
 });
  const defaultPath=brand=>brand==='sckript'?(lang==='fr'?'/fr':'/en')+'/participate':'/';
 const sector=form?.destination_path.split('/')[3]||'';
 const destinations=Object.fromEntries(sectors.map(key=>{
   const row=participation.find(r=>r.section_key==='participate_'+key);
   return [key,(lang==='fr'?row.fr_content:row).eyebrow];
 }));
 const open=r=>{
   save.reset();production.reset();setProductionStage('');setCopied(false);setSearch('');setVault(false);mark(!r?.id);
   const brand=brandFilter==='all'?'sckript':brandFilter;
   setForm(r?{...r,campaign_id:r.campaign_id||''}:{...empty(),brand,destination_path:defaultPath(brand)});
   focusStudio();
 };
 const close=()=>{
   if(dirty&&!window.confirm(L('Discard unsaved changes?','Abandonner les modifications non enregistrées ?')))return;
   setForm(null);setFilter('');setVault(false);focusStudio();
 };
  const change=(k,v)=>{mark(true);setCopied(false);setForm(f=>({...f,[k]:v}));};
 const pick=id=>setForm(f=>({...f,media_ids:f.media_ids.includes(id)?f.media_ids.filter(x=>x!==id):f.network==='youtube'?[id]:f.media_ids.length<10?[...f.media_ids,id]:f.media_ids}));
 const options=(items)=>Object.entries(items).map(([v,l])=><option key={v} value={v} className="bg-neutral-900 text-white">{l}</option>);
 const select=(label,value,onChange,children)=><label className="block space-y-1 text-xs text-white/70">{t(label)}<select style={{colorScheme:'dark'}} className={field} value={value} onChange={e=>onChange(e.target.value)}>{children}</select></label>;
 const valid=!!(form?.title.trim()&&link&&selected.length===form.media_ids.length&&!media.isError);
 const vaultRows=useQuery({queryKey:['marketing-studio-vault',user?.id,term,page,form?.network],enabled:!!(user?.id&&vault&&form),queryFn:async()=>{
   let q=supabase.from('vault_asset').select('id,name,url,media_type').eq('created_by_id',user.id).in('media_type',form.network==='youtube'?['video']:['image','video']);
   if(term.trim())q=q.ilike('name','%'+term.trim()+'%');
   const {data,error}=await q.order('updated_date',{ascending:false}).range(page*12,page*12+12);
   if(error)throw error;return data;
 }});
 const add=useMutation({mutationFn:async a=>{
   const current=eligible.find(m=>m.vault_asset_id===a.id);
   if(current)return current.id;
   const {data,error}=await supabase.from('marketing_media').insert({name:(a.name||a.media_type).slice(0,150),brand:form.brand,language:publicationLanguage(form),media_type:a.media_type,purpose:'other',authorized:true,vault_asset_id:a.id}).select('id').single();
   if(error)throw error;
   await media.refetch();return data.id;
 },onSuccess:id=>{if(!form.media_ids.includes(id)){mark(true);pick(id);}setVault(false);setSearch('');}});
 const busy=save.isPending||production.isPending||add.isPending;
 const hasVideo=selected.some(x=>x.media_type==='video');
 const available=eligible.filter(a=>a.name.toLowerCase().includes(search.toLowerCase()));
 const status=r=>deliveryStatus(history,r)||social.status(r);
 const rows=(drafts.data||[]).filter(r=>(brandFilter==='all'||r.brand===brandFilter)&&(!filter||r.network===filter));
 const dest=r=>r.brand==='sckript'&&r.network==='linkedin'?L('LinkedIn personal profile','Profil personnel LinkedIn'):networks[r.network];
 const saved=form?.id&&!dirty&&!busy&&!media.isPending&&!media.isError&&form.media_ids.length===selected.length;
 const receipt=form&&status(form);
 const supported=form&&history.enabled&&form.brand==='sckript'&&form.network!=='youtube';
 const copy=()=>open({...empty(),network:'instagram',brand:'sckript',title:form.title,caption:form.caption,media_ids:[...form.media_ids],campaign_id:form.campaign_id,hashtags:form.hashtags,destination_path:form.destination_path,production_notes:form.production_notes});
 const saveDraft=()=>{if(valid&&!busy)save.mutate();};
 const stateName={scheduled:L('Scheduled','Planifiée'),published:L('Published','Publiée'),sending:L('Sending','En cours'),unknown:L('Check delivery','À vérifier')};
 return <section ref={root} className="postStudio" data-marketing-publishing-studio>
 {!form?<>

 <header className="psBar"><h2>{t('Publishing Studio')}</h2><button className={primary} onClick={()=>open(null)}>＋ {t('New publication')}</button></header>
 <div className="psBar psFilters">
   <div className="flex flex-wrap gap-2">{['sckript','all','aistage','leplateau'].map(b=><button key={b} aria-pressed={brandFilter===b} className={btn} onClick={()=>setBrandFilter(b)}>{b==='all'?t('All brands'):brands[b]}</button>)}</div>
   <select aria-label={t('Social network')} className={field} value={filter} onChange={e=>setFilter(e.target.value)}><option value="">{L('All networks','Tous les réseaux')}</option>{options(networks)}</select>
 </div>
  {drafts.isError&&<p role="alert" className="text-red-300">{drafts.error.message}</p>}
 {drafts.isPending&&<p>{t('Loading')}</p>}
 {rows.map(r=>{
   const thumb=media.data?.find(m=>m.id===r.media_ids[0]&&m.authorized&&!m.archived);
   const st=status(r);
   return <article key={r.id} className="psRow">
     <div className="psThumb">{thumb?<MediaPreview row={thumb} compact t={t}/>:<span>Aa</span>}</div>
     <div className="min-w-0"><div className="psMeta">{dest(r)} · {publicationLanguage(r).toUpperCase()} · {brands[r.brand]}</div>
       <h3>{r.title}</h3><span className={st?'text-emerald-300':'text-white/70'}>{st?stateName[st.state]:t('Draft')}</span>
     </div>
     <button className={btn} onClick={()=>open(r)}>{L('Open','Ouvrir')} →</button>
   </article>;
 })}
 {!drafts.isPending&&!drafts.isError&&!rows.length&&<p>{t('No publication drafts')}</p>}
  <FacebookHistory h={history} t={t}/>
 <SocialHistory h={social}/>
 </>:<>
 <header className="psBar">
   <button className={btn} disabled={busy} onClick={close}>← {L('My posts','Mes publications')}</button>
   <button className={btn+' psJump'} onClick={()=>previewPanel.current?.scrollIntoView({block:'start'})}>{L('See preview','Voir l’aperçu')} ↓</button>
   <div className="flex flex-wrap items-center gap-2"><small role="status">{dirty?L('Unsaved changes','Modifications non enregistrées'):save.isSuccess?L('Draft saved','Brouillon enregistré'):receipt?stateName[receipt.state]:t('Draft')}</small>
   <button className={primary} disabled={!valid||busy||!dirty} onClick={saveDraft}>{save.isPending?'…':t('Save draft')}</button></div>
 </header>
 {save.error&&<p role="alert" className="text-red-300">{save.error.message}</p>}
 <div className="psGrid">
 <fieldset disabled={busy} className="psEdit min-w-0">
 <h3>{L('Compose','Créer la publication')}</h3>
 <div className="psFields">
  {select('Social network',form.network,v=>{mark(true);setCopied(false);setForm(f=>({...f,network:v,media_ids:v==='youtube'?f.media_ids.filter(id=>eligible.find(a=>a.id===id)?.media_type==='video').slice(0,1):f.media_ids}));},options(networks))}
 {form.brand==='sckript'&&select('Language',publicationLanguage(form),v=>{
     mark(true);setCopied(false);
     setForm(f=>({...f,destination_path:'/'+v+f.destination_path.slice(3),
       media_ids:selected.filter(a=>[v,'both'].includes(a.language)).map(a=>a.id)}));
   },options({fr:'Français',en:lang==='fr'?'Anglais':'English'}))}
 </div>
  {user?.id==='fd3ceec1-0d99-4d7e-9793-284e342efe90'&&<DnaPostAssistant
    key={[form.brand,form.network,form.destination_path,form.id].join('/')}
    form={form} media={eligible} campaign={campaigns.find(c=>c.id===form.campaign_id&&c.brand===form.brand)} L={L}
    apply={patch=>{mark(true);setCopied(false);setForm(prev=>({...prev,...patch}));}}/>}
  <label className="block space-y-1 text-xs text-white/70">{L('Internal title','Titre interne')}<input required maxLength={200} className={field} value={form.title} onChange={e=>change('title',e.target.value)}/></label>
  <label className="block space-y-1 text-xs text-white/70">{L('Post text','Texte à publier')}<textarea maxLength={10000} rows={6} className={field} value={form.caption} onChange={e=>change('caption',e.target.value)}/></label>
  <label className="block space-y-1 text-xs text-white/70">{t('Hashtags')}<input maxLength={1000} className={field} value={form.hashtags} onChange={e=>change('hashtags',e.target.value)}/></label>
 <div className="psBar"><strong>{L('Photos and videos','Photos et vidéos')} · {selected.length}</strong>
 <button className={btn} onClick={()=>{add.reset();setPage(0);setTerm('');setVault(!vault);}}>{vault?L('Back to media','Retour aux médias'):L('＋ From Vault','＋ Depuis la Voûte')}</button></div>
 {vault?<div className="space-y-2">
 <input className={field} placeholder={L('Search Vault','Rechercher dans la Voûte')} value={term} onChange={e=>{setPage(0);setTerm(e.target.value);}}/>
 {vaultRows.isPending?'…':vaultRows.isError||add.isError?<p role="alert">{L('Unable to access this media.','Accès au média impossible.')}</p>:!vaultRows.data?.length&&L('No results','Aucun résultat')}
 <div className="psTiles">{vaultRows.data?.slice(0,12).map(a=><button className="psTile" key={a.id} disabled={form.media_ids.length>=10} onClick={()=>{
   if(eligible.some(m=>m.vault_asset_id===a.id)||window.confirm(L('I have the rights to use this media and authorize adding it to the marketing library for','Je détiens les droits pour ce média et j’autorise son ajout à la médiathèque marketing de')+' '+brands[form.brand]+' · '+publicationLanguage(form).toUpperCase()+' ?'))add.mutate(a);
 }}>{a.media_type==='image'?<img src={a.url} alt="" loading="lazy"/>:'▶ '+t('Video')}<span>{a.name}</span></button>)}</div>
 <div className="psBar"><button className={btn} disabled={!page} onClick={()=>setPage(page-1)}>←</button>{page+1}<button className={btn} disabled={vaultRows.data?.length!==13} onClick={()=>setPage(page+1)}>→</button></div>
 </div>:<>
 {(eligible.length>6||search)&&<input className={field} placeholder={t('Search media')} value={search} onChange={e=>setSearch(e.target.value)}/>}
  {media.isError&&<p role="alert" className="text-red-300 text-xs">{t('Unable to load configuration')}</p>}
 <div className="psTiles">{available.map(m=><button className="psTile" key={m.id} aria-pressed={form.media_ids.includes(m.id)} disabled={!form.media_ids.includes(m.id)&&form.media_ids.length>=10} onClick={()=>{mark(true);pick(m.id);}}>
 <MediaPreview row={m} t={t} compact/><span>{form.media_ids.includes(m.id)?'✓ ':''}{m.name}</span></button>)}</div>
 {!available.length&&!media.isPending&&<small>{L('No matching media. Choose from Vault.','Aucun média correspondant. Choisis dans la Voûte.')}</small>}
 </>}
  {form.media_ids.length!==selected.length&&<p className="text-red-300 text-xs">{t('Some selected media are no longer eligible.')} <button type="button" className="underline" onClick={()=>change('media_ids',selected.map(a=>a.id))}>{t('Remove unavailable media')}</button></p>}
 <details><summary>{L('Advanced settings','Réglages avancés')}</summary>
 <div className="space-y-3 pt-3">
  {select('Brand',form.brand,v=>{mark(true);setCopied(false);setForm(f=>({...f,brand:v,destination_path:v==='sckript'||f.brand==='sckript'?defaultPath(v):f.destination_path,campaign_id:'',media_ids:[]}));},options(brands))}
  {select('Campaigns',form.campaign_id,v=>change('campaign_id',v),<><option value="">{t('No campaign')}</option>{campaigns.filter(c=>c.brand===form.brand&&c.status!=='archived').map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</>)}
 {form.brand==='sckript'?<>
    {select('Professional sector',sector,v=>change('destination_path','/'+publicationLanguage(form)+'/participate'+(v?'/'+v:'')),options({'':t('All sectors'),...destinations}))}
  </>: <label className="block space-y-1 text-xs text-white/70">{t('Destination path')}<input required maxLength={1000} className={field} value={form.destination_path} onChange={e=>change('destination_path',e.target.value)}/></label>}
  <div className="border border-white/10 p-2"><div className="text-xs text-white/60">{t('Tracked link')}</div><div className="text-xs break-all">{link||'—'}</div><button type="button" className={btn} disabled={!link} onClick={async()=>{try{await navigator.clipboard.writeText(link);setCopied(true);}catch{setCopied(false);}}}>{copied?L('Copied','Copié'):L('Copy link','Copier le lien')}</button></div>
  <label className="block space-y-1 text-xs text-white/70">{t('Production notes')}<textarea maxLength={2000} rows={2} className={field} value={form.production_notes||''} onChange={e=>change('production_notes',e.target.value)}/></label>
 </div></details>
 </fieldset>

 <aside ref={previewPanel} className="psRight">
   <div className="psPreview">
     <div className="psBar"><h3>{L('Live preview','Aperçu en direct')}</h3><small>{publicationLanguage(form).toUpperCase()}</small></div>
     <div className="psPost">
       <strong>{dest(form)}</strong>
       {form.network==='instagram'&&selected.map(m=><MediaPreview key={m.id} row={m} t={t}/>)}
       <p className="whitespace-pre-wrap break-words">{form.caption||L('Your text will appear here.','Ton texte apparaîtra ici.')}</p>
       {link&&<a className="text-sky-300 break-all" href={link} rel="noopener noreferrer" target="_blank" title={link}>{new URL(link).hostname} ↗</a>}
       <p className="text-sky-300 break-words">{form.hashtags}</p>
       {form.network!=='instagram'&&selected.map(m=><MediaPreview key={m.id} row={m} t={t}/>)}
     </div>
     {dirty&&<button className={primary} disabled={!valid||busy} onClick={saveDraft}>{L('Save draft','Enregistrer le brouillon')}</button>}
     {dirty&&<small>{!form.title.trim()?L('Add an internal title to save.','Ajoute un titre interne pour enregistrer.'):!link?L('Check the destination in Advanced settings.','Vérifie la destination dans les réglages avancés.'):L('Save before the final review.','Enregistre avant la vérification finale.')}</small>}
     {supported&&hasVideo&&!receipt&&<p className="text-sm">{L('Video playback only. Direct posting supports photos or text.','Vidéo en lecture seulement. La publication directe accepte les photos ou le texte.')}</p>}
     {supported&&saved&&(!hasVideo||receipt)&&<div className="psSend">
       {form.network==='facebook'?<FacebookDelivery row={form} h={history} t={t} disabled={false}/>:<SocialDelivery row={form} h={social} disabled={false}/>}
       {!receipt&&<small>{L('You will confirm before anything goes live.','Tu devras confirmer avant la diffusion.')}</small>}
     </div>}
     {!supported&&<small>{t('Draft preparation only — no social publication.')}</small>}
     {(history.error||social.q.isError)&&<p role="alert">{L('Unable to load history.','Impossible de charger l’historique.')}</p>}
   </div>
   {saved&&supported&&form.network==='linkedin'&&<button className={btn} onClick={copy}>{L('Create an Instagram copy','Créer une copie pour Instagram')}</button>}
   <details open={production.isPending||!!productionStage||production.isError||undefined} className="psVideo">
     <summary>{L('Video production','Production vidéo')} · {L('credits','crédits')}</summary>
     <p>{L('A successful render replaces the media in this draft. Originals remain in the library. Keep this tab open.','Une fois prête, la vidéo remplacera les médias de ce brouillon. Les originaux resteront dans la médiathèque. Garde cet onglet ouvert.')}</p>
     {!saved&&!production.isPending&&<small>{L('Save the draft first.','Enregistre d’abord le brouillon.')}</small>}
     {productionStage&&<p role="status">{productionStage}</p>}
     {production.error&&<p role="alert" className="text-red-300">{L('Production interrupted','Production interrompue')} · {production.error.message}</p>}
     {production.isSuccess&&<p>{L('Watch the video in the preview above.','Lis la vidéo dans l’aperçu ci-dessus.')}</p>}
     <button className={btn} disabled={!saved} onClick={()=>{
       if(window.confirm(L('Start video production using platform credits and replace the media in this draft?','Utiliser des crédits pour produire la vidéo et remplacer les médias de ce brouillon ?'))){
         setProductionStage(t('Planning production'));production.mutate(form);
       }
     }}>{t('Produce video')}</button>
   </details>
 </aside>
 </div>
 </>}
 </section>;
}
