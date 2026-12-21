import {mimLocations,findPosition} from '@/lib/mimLocations';
import { authorOptions } from '@/lib/mimAuthor';
import MimCopy, { copyRequest } from './MimCopy';
import { isPublicMim } from '@/lib/mimDistribution';
import MimDistribution from './MimDistribution';
import MimAuthorPanel, { AuthorTrigger } from '../MimAuthorPanel';
import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { motion } from 'framer-motion';
import { supabase } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { resolveAppearance,appearanceStyle } from '@/lib/dossierAppearance';
import { usesNovelReader } from '@/lib/novelBookContent';
import DossierEditorialPresentation from '@/components/DossierEditorialPresentation';
import { splitDossierPages } from '@/lib/dossierEditorial';
import DossierViewer from '@/components/DossierViewer';
import DossierLikeButton from '@/components/DossierLikeButton';
import { recordDossierView } from '@/lib/dossierEngagement';

function escapeAudioUrl(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function addPageAudioToViewer(pages = [], dossier) {
  const novel = usesNovelReader(dossier);
  return pages.map((page) => {
    if (!page?.audio_url || (novel && page.page_type === 'text')) return page;

    const audioMarkup = `
      <div data-dossier-page-audio="true" style="position:relative;z-index:60;width:min(520px,calc(100vw - 48px));margin:18px auto 0;pointer-events:auto;">
        <audio controls preload="metadata" style="display:block;width:100%;" src="${escapeAudioUrl(page.audio_url)}"></audio>
      </div>
    `;

    return {
      ...page,
      content: [page.content || '', audioMarkup].filter(Boolean).join('\n'),
    };
  });
}

async function loadDossier(id, authenticated) {
  const response=await copyRequest(id,'open');
  if (!response) return null;
  const {copy}=response;
  const position=copy ? await copyRequest(id,'tools',{serial:copy.serial,data:{op:'resume'}})
    .then(result=>result.position).catch(()=>undefined) : null;
  if (response.dossier) return {dossier:response.dossier,copy,position,...splitDossierPages(response.pages)};
  if (!authenticated) return null;
  const { data: dossier, error } = await supabase.from('dossier')
    .select('id,category,class,title,mobile_app_name,mobile_icon_192,subtitle,description,author_name,cover_image,cover_image_landscape,cover_video,cover_video_landscape,hide_text_on_cover,content_rating,access_level,access_model,commercial_access_required,adult_age_gate_required,adult_warning_page_required,default_language,original_language,product_placements,appearance')
    .eq('mobile_public_id', id).eq('mobile_enabled', true).eq('status', 'published')
    .or('publish_until.is.null,publish_until.gt.' + new Date().toISOString()).maybeSingle();
  if (error) throw error;
  if (!dossier) return null;
  const { data: allowed, error: accessError } = await supabase.rpc('can_access_dossier', { target_dossier_id: dossier.id });
  if (accessError) throw accessError;
  if (!allowed) return null;
  let query = supabase.from('dossier_page')
    .select('*')
    .eq('dossier_id', dossier.id).or('is_hidden_from_public.is.null,is_hidden_from_public.eq.false')
    .order('order').order('id');
  if (!copy) query=query.eq('page_type','editorial_presentation');
  const {data:pages,error:pageError}=await query;
  if (pageError) throw pageError;
  return { dossier, copy, position, ...splitDossierPages(pages || []) };
}

export default function MobileDossierPlayer() {
  const { mobileId } = useParams();
  const { user, isAuthenticated, isLoadingAuth } = useAuth();
  const t = useStudioTranslation();
  const [authorOpen,setAuthorOpen] = useState(false);
  const [editorialOpen,setEditorialOpen] = useState(false);
  const [reading,setReading] = useState(false);
  const [isLandscape,setIsLandscape] = useState(() => window.innerWidth / window.innerHeight > 1.2);
  const [showCopy,setShowCopy]=useState(false);
  const { data, isLoading, error, refetch } = useQuery({
    queryKey:['mobile-dossier-original',mobileId,user?.id,isAuthenticated],
    queryFn:()=>loadDossier(mobileId,isAuthenticated),
    enabled:!isLoadingAuth && /^MOB-[A-F0-9]+$/.test(mobileId || ''),
    retry:false, staleTime:0, gcTime:0, refetchOnWindowFocus:false,
  });
  useEffect(()=>{setShowCopy(false);setReading(false);setAuthorOpen(new URLSearchParams(location.search).get('chat')==='group' ? 'group' : false);setEditorialOpen(false);},[mobileId,user?.id]);
  useEffect(()=>{
    const resize=()=>setIsLandscape(window.innerWidth / window.innerHeight > 1.2);
    window.addEventListener('resize',resize);
    window.addEventListener('orientationchange',resize);
    return()=>{window.removeEventListener('resize',resize);window.removeEventListener('orientationchange',resize);};
  },[]);
  useEffect(()=>{if(data?.dossier?.title)document.title=data.dossier.mobile_app_name?.trim() || data.dossier.title;},[data?.dossier]);
  useEffect(()=>{
    if (!data?.dossier) return;
    const controller = new AbortController();
    const href = '/api/mobile-manifest?id=' + encodeURIComponent(mobileId);
    const existing = document.querySelector('link[rel="manifest"]');
    const link = existing || document.createElement('link');
    const icons = [];
    async function prepare() {
      const book = data.dossier;
      let manifest = {
        name:book.mobile_app_name?.trim() || book.title,
        icons:[{src:book.mobile_icon_192 || '/icons/icon-192.png?v=6',sizes:'192x192'}],
      };
      let target = href;
      const publicReader = isPublicMim(book);
      if (isAuthenticated && !publicReader) {
        // A restricted edition can issue its short-lived metadata ticket only after reader access.
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) return;
        const response = await fetch(href, { headers:{Authorization:'Bearer '+session.access_token}, signal:controller.signal, cache:'no-store' });
        if (!response.ok) throw Error('Manifest unavailable');
        manifest = await response.json();
        if (controller.signal.aborted || !['/mobile/'+mobileId,'/mobile/'+mobileId+'?lang=fr'].includes(manifest.start_url)) return;
        target += '&ticket=1';
      }
      if (link.getAttribute('href') !== target) {
        window.dossierInstallPrompt=null;
        link.rel='manifest';
        link.crossOrigin='use-credentials';
        link.href=target;
        if (!existing) document.head.appendChild(link);
      }
      document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content',manifest.name);
      const icon = manifest.icons.find(i=>i.sizes==='192x192') || manifest.icons[0];
      if (icon) for (const rel of ['icon','apple-touch-icon']) {
        const item = document.createElement('link');
        item.rel=rel;
        item.href=icon.src;
        document.head.appendChild(item);
        icons.push(item);
      }
    }
    prepare().catch(error=>{if (!controller.signal.aborted) console.warn('MIM installation',error.message);});
    return ()=>{
      controller.abort();
      if (!existing) link.remove();
      icons.forEach(item=>item.remove());
    };
  },[mobileId,data?.dossier?.id,user?.id,isAuthenticated]);
  const pageLabel=t('mim.page',{fr:'Page',en:'Page'});
  const locations=React.useMemo(()=>data?.pages?.length?mimLocations(data.pages,data.dossier,pageLabel):[],[data,pageLabel]);
  const serial=data?.copy?.serial;
  useEffect(()=>{
    if(!serial || reading || !data?.dossier) return;
    const cover=()=>{
      if(!document.hidden) copyRequest(mobileId,'pulse',{serial,data:{cover:true}}).catch(()=>{});
    };
    cover();
    document.addEventListener('visibilitychange',cover);
    return ()=>document.removeEventListener('visibilitychange',cover);
  },[mobileId,serial,!!reading,data?.dossier?.id]);
  const last=React.useRef(null);
  const position=last.current?.copy===data?.copy && data?.copy ? last.current.position : data?.position;
  const resume=findPosition(locations,position);
  if(isLoadingAuth||isLoading)return <main className="min-h-[100dvh] bg-black text-white grid place-items-center"><Loader2 className="animate-spin" /></main>;
  if(error||!data?.dossier)return <main className="min-h-[100dvh] bg-black text-white grid place-items-center p-6 text-center">
    <div className="max-w-md">
      <h1 className="text-xl font-bold">{isAuthenticated || error
        ? t('mim.install.unavailable',{fr:'Ce MIM est indisponible.',en:'This MIM is unavailable.'})
        : t('mim.install.login',{fr:'Connecte-toi pour ouvrir ce MIM',en:'Sign in to open this MIM'})}</h1>
      {!isAuthenticated && <Link className="mt-5 inline-block rounded-full bg-teal-300 px-5 py-3 font-semibold text-black" to={'/Login?returnTo='+encodeURIComponent(window.location.pathname+window.location.search)}>
        {t('mim.install.signin',{fr:'Se connecter',en:'Sign in'})}
      </Link>}
    </div>
  </main>;
  const currentDossier=data.dossier;
  const author=authorOptions(currentDossier.appearance?.mimAuthor,mobileId);
  const hasAuthor=author.enabled;
  const appearance=resolveAppearance(currentDossier.appearance);
  const activeCoverVideo=isLandscape?(currentDossier.cover_video_landscape||currentDossier.cover_video):currentDossier.cover_video;
  const activeCoverImage=isLandscape?(currentDossier.cover_image_landscape||currentDossier.cover_image):currentDossier.cover_image;
  const openDossier=(start=resume)=>{
    if(!data.copy) return setShowCopy(true);
    if(data.pages.length&&!reading){setReading({start});recordDossierView(currentDossier.id);}
  };
  const refreshCopy=async start=>{
    const next=await refetch({throwOnError:true});
    if(start && !next.data?.copy) throw Error('session');
    setShowCopy(false);
    if(!start) setReading(false);
    if(start && next.data?.pages.length){setReading({start:findPosition(mimLocations(next.data.pages,next.data.dossier,pageLabel),next.data.position)});recordDossierView(currentDossier.id);}
  };
  return <main className={`fixed inset-0 bg-black text-white ${appearance ? 'dossier-themed' : ''}`} style={appearanceStyle(appearance)}>
    {showCopy && <MimCopy key={'copy-'+mobileId} id={mobileId} title={currentDossier.title} copy={data.copy}
      onClose={()=>setShowCopy(false)} onRefresh={start=>reading && start ? setShowCopy(false) : refreshCopy(start)}/>}
    {hasAuthor && !reading && <AuthorTrigger cover onClick={()=>setAuthorOpen(true)} />}
    {hasAuthor && authorOpen && <MimAuthorPanel key={`author-${currentDossier.id}`} id={currentDossier.id} mobileId={mobileId} initialGroup={authorOpen==='group'} user={user} onClose={()=>setAuthorOpen(false)}/>}
    {data.editorial && editorialOpen && <DossierEditorialPresentation open onOpenChange={setEditorialOpen} dossier={currentDossier} page={data.editorial} />}
    {!reading && <MimDistribution key={'distribution-'+mobileId} id={mobileId} book={currentDossier}/>}
    {!reading && <motion.div key={currentDossier.id} initial={{opacity:0}} animate={{opacity:1}} className="absolute inset-0 bg-black" style={appearanceStyle(appearance)} onClick={()=>openDossier()}>
      {activeCoverVideo?<video src={activeCoverVideo} autoPlay loop muted playsInline className="absolute inset-0 w-full h-full object-contain"/>:activeCoverImage?<img src={activeCoverImage} alt="" className="absolute inset-0 w-full h-full object-contain"/>:null}
      {(currentDossier.content_rating||currentDossier.default_language||currentDossier.original_language)&&<div className="absolute top-[60px] right-4 z-[60] flex items-center gap-2 lg:top-5 lg:right-[calc(50%-330px)] lg:gap-1.5">
        {currentDossier.content_rating&&<div className="dossier-cover-badge min-w-[52px] h-9 px-3 flex items-center justify-center border border-white bg-black text-white text-xs font-black tracking-[0.12em] uppercase lg:min-w-[44px] lg:h-8 lg:px-2 lg:text-[10px]">{currentDossier.content_rating==='all'?t('All','ALL'):currentDossier.content_rating}</div>}
        {(currentDossier.default_language||currentDossier.original_language)&&<div className="dossier-cover-badge h-9 px-3 flex items-center justify-center border border-white bg-black text-white text-xs font-black tracking-[0.12em] uppercase lg:h-8 lg:px-2 lg:text-[10px]">{String(currentDossier.default_language||currentDossier.original_language).toUpperCase()}</div>}
      </div>}
      {!currentDossier.hide_text_on_cover&&<div className="absolute top-[108px] left-0 right-0 px-6 lg:top-16 lg:left-1/2 lg:right-auto lg:w-[620px] lg:max-w-[calc(100vw-80px)] lg:-translate-x-1/2 lg:px-4">
        <motion.h1 initial={{y:20,opacity:0}} animate={{y:0,opacity:1}} transition={{delay:0.2}} className="text-white text-4xl md:text-6xl font-black tracking-wide mb-3 drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)] lg:text-3xl lg:mb-2">{currentDossier.title}</motion.h1>
        {currentDossier.subtitle&&<motion.p initial={{y:20,opacity:0}} animate={{y:0,opacity:1}} transition={{delay:0.3}} className="text-white text-lg font-light lg:text-sm">{currentDossier.subtitle}</motion.p>}
        {currentDossier.author_name&&<motion.p initial={{y:20,opacity:0}} animate={{y:0,opacity:1}} transition={{delay:0.4}} className="text-white text-sm mt-4 tracking-wide lg:text-xs lg:mt-2">{currentDossier.author_name}</motion.p>}
      </div>}
      <div className="absolute left-3 top-1/2 -translate-y-1/2 z-40 lg:left-[calc(50%-300px)]" onClick={e=>e.stopPropagation()}><DossierLikeButton dossierId={currentDossier.id}/></div>
      <div className="absolute bottom-8 left-1/2 -translate-x-1/2 lg:bottom-5 flex flex-col items-center gap-2 w-max max-w-[94vw] max-h-[72dvh] overflow-y-auto px-1">
        {data.copy && <button type="button" className="min-h-11 rounded-full border border-white/30 bg-black/90 px-5 text-sm text-white"
          onClick={e=>{e.stopPropagation();setShowCopy(true);}}>{t('mim.copy.details',{fr:'Mon exemplaire',en:'My copy'})} · {data.copy.nickname}</button>}
        {data.editorial && <button type="button" aria-haspopup="dialog" className="min-h-11 rounded-full border border-white/30 bg-black/85 px-5 text-sm font-medium text-white" onClick={event=>{event.stopPropagation();setEditorialOpen(true);}}>
          {t('mim.editorial.presentation',{fr:'Présentation',en:'Presentation'})}
        </button>}
        {resume&&<button type="button" className="min-h-11 shrink-0 rounded-full border border-white/30 bg-black/85 px-5 text-sm text-white" onClick={e=>{e.stopPropagation();openDossier(null);}}>
          {t('mim.restart',{fr:'Recommencer depuis le début',en:'Start from the beginning'})}
        </button>}
        {data.copy&&position===undefined&&<span role="status" className="rounded bg-black/90 px-3 py-1 text-sm text-white">{t('mim.noSync',{fr:'Position de lecture indisponible',en:'Reading position unavailable'})}</span>}
        {(!data.copy||data.pages.length>0)&&<motion.button initial={{opacity:0,y:10}} animate={{opacity:1,y:0}} transition={{delay:0.5}} onClick={e=>{e.stopPropagation();openDossier();}} className="group flex max-w-full shrink-0 items-center gap-3 rounded-full px-7 py-3.5 transition-all lg:gap-2 lg:px-5 lg:py-2.5" style={{background:appearance?.accent||'rgba(255,255,255,0.90)',color:appearance?'var(--dossier-accent-text)':'#111',border:'1px solid rgba(0,0,0,0.18)',boxShadow:'0 4px 18px rgba(0,0,0,0.30)',backdropFilter:'blur(10px)',fontWeight:700}}>{resume?<span className="min-w-0 text-center"><strong className="block text-base">{t('mim.resume',{fr:'Reprendre ma lecture',en:'Resume reading'})}</strong><span className="flex max-w-[75vw] items-center justify-center gap-1 text-sm">{resume.title&&<><span className="truncate">{resume.title}</span> · </>}<span className="shrink-0">{pageLabel} {resume.page}</span></span></span>:<span className="text-sm tracking-[0.2em] uppercase lg:text-xs">{t('mim.openReader',{fr:'Lire le MIM',en:'Read MIM'})}</span>}<span>→</span></motion.button>}
      </div>
    </motion.div>}
    {reading&&data.pages.length>0&&<DossierViewer external initialPosition={reading.start} readerLocations={locations}
      onPosition={position=>{last.current={copy:data.copy,position};}} readerId={mobileId} copySerial={data.copy?.serial}
      onCopy={data.copy ? ()=>setShowCopy(true) : undefined}
      onGroup={hasAuthor && author.group ? ()=>setAuthorOpen('group') : undefined}
      onAuthor={hasAuthor ? ()=>setAuthorOpen(true) : undefined} key={currentDossier.id} pages={addPageAudioToViewer(data.pages, currentDossier)} dossier={currentDossier} onClose={()=>setReading(false)}/>}
  </main>;
}
