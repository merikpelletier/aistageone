import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { UserRound, ExternalLink, X } from 'lucide-react';
import { Content as DialogContent } from '@radix-ui/react-dialog';
import { Dialog, DialogPortal, DialogOverlay, DialogTitle } from '@/components/ui/dialog';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { useProfileLanguage } from '@/lib/memberProfileTranslations';
import { getPlatformLanguage } from '@/lib/translationDictionary';
import { supabase } from '@/api/supabaseClient';

const button = 'min-h-10 border border-white/20 px-3 py-2 text-sm hover:border-teal-300 disabled:opacity-50';

export function AuthorTrigger({onClick,cover=false}) {
  const t = useStudioTranslation();
  const label = t('mim.author.about',{fr:'À propos de l’auteur',en:'About the author'});
  return <button type="button" title={label} aria-haspopup="dialog" onClick={onClick} className={cover
    ? 'absolute right-[calc(0.75rem+env(safe-area-inset-right,0px))] top-1/2 z-[75] flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center gap-2 rounded-full border border-white/30 bg-black/90 px-3 py-2 text-sm text-white'
    : 'flex w-full items-center gap-3 border-b border-white/10 px-5 py-4 text-left text-sm font-semibold text-white hover:bg-white/5'}>
    <UserRound size={18} /><span className={cover ? 'sr-only lg:not-sr-only' : ''}>{label}</span>
  </button>;
}

export default function MimAuthorPanel({id,user,onClose}) {
  const t = useStudioTranslation();
  const language = useProfileLanguage(getPlatformLanguage);
  const [mode,setMode] = useState('');
  const [draft,setDraft] = useState('');
  const log = useRef(null);
  const [sent,setSent] = useState(false);
  async function request(operation,fields={}) {
    const {data:{session}} = await supabase.auth.getSession();
    const response = await fetch('/api/mim',{method:'POST',headers:{
      'Content-Type':'application/json',...(session ? {Authorization:'Bearer '+session.access_token} : {}),
    },body:JSON.stringify({action:'author',id,language,operation,...fields})});
    if (!response.ok) throw Error('Unavailable');
    return response.json();
  }
  const key = ['mimAuthor',id,user?.id,language];
  const profile = useQuery({queryKey:key,queryFn:()=>request('read'),retry:false,
    refetchOnMount:'always',refetchOnWindowFocus:'always',gcTime:0,refetchInterval:30000});
  const data = profile.data;
  const preview = data?.ownerPreview === true;
  const thread = useQuery({queryKey:[...key,'chat'],queryFn:()=>request('thread'),
    enabled:!preview && !!user && !!data?.salon && mode==='chat',refetchInterval:5000,retry:false,gcTime:0});
  useEffect(()=>{
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  },[thread.data,mode]);
  const action = useMutation({
    mutationFn:op=>request(op,op==='follow'?{active:!data.following}:{content:draft}),
    retry:false,
    onSuccess:(_,op)=>{
      if (op==='follow') return profile.refetch();
      setDraft('');
      if (op==='chat') return thread.refetch();
      setSent(true);
    },
  });
  const toggle = next => {
    setMode(current=>current===next?'':next);
    setSent(false);
    action.reset();
  };
  const section = (title,items) => items?.length ? <section className="space-y-1">
    <h3 className="text-sm font-semibold text-white/70">{title}</h3>
    {items.map(({url,label},i)=><a key={i} href={url} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between gap-3 break-all py-1 text-teal-300 underline">
      {label}<ExternalLink size={15} className="shrink-0"/>
    </a>)}
  </section> : null;
  const unavailable = t('mim.author.error',{fr:'Action indisponible. Réessayez plus tard.',en:'Unavailable. Please try again later.'});
  return <Dialog open onOpenChange={open=>{if(!open)onClose();}}>
    <DialogPortal>
      <DialogOverlay className="z-[2000]" />
      <DialogContent aria-describedby={undefined}
        className="fixed left-1/2 z-[2001] flex w-[min(94vw,30rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-lg border border-white/15 bg-[#17191d] text-white shadow-lg"
        style={{
          '--author-top':'max(env(safe-area-inset-top, 0px), calc(env(titlebar-area-y, 0px) + env(titlebar-area-height, 0px)))',
          top:'calc((100dvh + var(--author-top) - env(safe-area-inset-bottom, 0px)) / 2)',
          maxHeight:'calc(94dvh - var(--author-top) - env(safe-area-inset-bottom, 0px))',
          WebkitAppRegion:'no-drag',
        }}
        onKeyDown={e=>e.stopPropagation()}>
        <div className="flex shrink-0 items-center justify-between gap-3 pl-5 pr-2 pt-2">
          <DialogTitle className="text-sm font-medium text-teal-300">{t('mim.author.about',{fr:'À propos de l’auteur',en:'About the author'})}</DialogTitle>
          <button type="button" aria-label={t('mim.author.close',{fr:'Fermer la fiche de l’auteur',en:'Close author profile'})}
            className="flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-teal-300"
            onClick={event=>{event.stopPropagation();onClose();}}>
            <X size={22} className="pointer-events-none" aria-hidden="true"/>
          </button>
        </div>
        <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-5 pb-5 pt-3">
          {profile.isError ? <p role="alert">{unavailable}</p> : !data ? <p>…</p> : <>
            <div className="flex items-center gap-3">
              {data.avatar && <img src={data.avatar} alt="" className="h-16 w-16 rounded-full object-cover"/>}
              <h2 className="break-words text-xl font-semibold">{data.name}</h2>
            </div>
            {data.bio && <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{data.bio}</p>}
            {preview && <p className="border-t border-white/10 pt-3 text-sm text-teal-200">
              {t('mim.author.preview',{fr:'Aperçu lecteur · Vous pouvez essayer les boutons sans envoyer de message ni vous abonner.',en:'Reader preview · Try the controls without sending a message or following yourself.'})}
            </p>}
            {(data.message || data.salon || data.follow) && <>
              <div className="flex flex-wrap gap-2">
                {data.message && <button type="button" className={button} disabled={action.isPending} onClick={()=>toggle('message')}>{t('mim.author.write',{fr:'Écrire à l’auteur',en:'Message the author'})}</button>}
                {data.salon && <button type="button" className={button} disabled={action.isPending} onClick={()=>toggle('chat')}>{t('mim.author.salon',{fr:'Salon privé',en:'Private chat'})}</button>}
                {data.follow && <button type="button" className={button} disabled={action.isPending} onClick={()=>user && !preview?action.mutate('follow'):toggle('follow')}>
                  {data.following?t('mim.author.unfollow',{fr:'Ne plus suivre',en:'Unfollow'}):t('mim.author.follow',{fr:'Suivre l’auteur',en:'Follow the author'})}
                </button>}
              </div>
              {mode && preview && <p role="status" className="text-sm text-white/80">
                {mode==='follow' ? t('mim.author.previewFollow',{fr:'Un lecteur connecté peut suivre votre profil ici.',en:'Signed-in readers can follow your profile here.'})
                  : mode==='chat' ? t('mim.author.previewChat',{fr:'Le lecteur retrouve ici sa conversation privée avec vous.',en:'Readers see their private conversation with you here.'})
                  : t('mim.author.previewWrite',{fr:'Le lecteur peut vous écrire ici en privé.',en:'Readers can send you a private message here.'})}
              </p>}
              {mode && !user && <a className="text-teal-300 underline" target="_blank" rel="noopener noreferrer" href={'/Login?returnTo='+encodeURIComponent(location.pathname+location.search)}>{t('mim.author.login',{fr:'Se connecter pour continuer',en:'Sign in to continue'})}</a>}
              {!preview && user && mode==='chat' && data.salon && (thread.isError ? <p role="alert">{unavailable}</p> :
                <div className="max-h-48 space-y-2 overflow-auto" ref={log} role="log">
                  {thread.data?.messages.map((item,i)=><p key={i} className={'whitespace-pre-wrap break-words p-2 text-sm '+(item.mine?'ml-6 bg-teal-900':'mr-6 bg-white/10')}>{item.content}</p>)}
                </div>)}
              {user && ((mode==='message' && data.message) || (mode==='chat' && data.salon)) &&
                <form className="grid gap-2" onSubmit={e=>{e.preventDefault();if(!preview&&draft.trim()&&!action.isPending)action.mutate(mode);}}>
                  <textarea disabled={preview||action.isPending} className="min-h-24 w-full border border-white/20 bg-black/30 p-2" value={draft} maxLength={4000}
                    aria-label={t('mim.author.message',{fr:'Message privé',en:'Private message'})} onChange={e=>{setDraft(e.target.value);setSent(false);}}/>
                  <button disabled={preview||action.isPending||!draft.trim()} className={button}>{t('mim.author.send',{fr:'Envoyer',en:'Send'})}</button>
                  {sent && <p role="status">{t('mim.author.sent',{fr:'Message envoyé',en:'Message sent'})}</p>}
                </form>}
              {action.isError && <p role="alert">{unavailable}</p>}
            </>}
            {section(t('mim.author.works',{fr:'Autres publications',en:'Other publications'}),data.works?.map(row=>({label:row.title,url:'/mobile/'+row.mobile_public_id})))}
            {section(t('mim.author.links',{fr:'Liens de l’auteur',en:'Author links'}),data.links)}
            {preview && data.showProfileLinks && !data.links?.length && <div className="space-y-1 border-t border-white/10 pt-3 text-sm">
              <p>{t('mim.author.emptyLinks',{fr:'Aucun lien public valide dans votre profil.',en:'Your profile has no valid public links.'})}</p>
              <a className="text-teal-300 underline" target="_blank" rel="noopener noreferrer" href="/MemberDashboard?editProfile=1">
                {t('mim.author.manageLinks',{fr:'Gérer mes liens',en:'Manage my links'})}
              </a>
            </div>}
            {section(t('mim.author.extra',{fr:'Liens propres à cette publication',en:'Links for this publication'}),data.publicationLinks)}
          </>}
        </div>
      </DialogContent>
    </DialogPortal>
  </Dialog>;
}
