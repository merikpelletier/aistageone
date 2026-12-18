import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Heart, HeartHandshake, Handshake, Users, UserRound, ExternalLink, X, ArrowLeft, Mail, MessageCircle, UserCheck, Send, Link2, Eye, CheckCircle2 } from 'lucide-react';
import { Content as DialogContent } from '@radix-ui/react-dialog';
import { Dialog, DialogPortal, DialogOverlay, DialogTitle } from '@/components/ui/dialog';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { useProfileLanguage } from '@/lib/memberProfileTranslations';
import { getPlatformLanguage } from '@/lib/translationDictionary';
import { supabase } from '@/api/supabaseClient';

import PrivateConversations from './PrivateConversations';
import { normalizeLocale } from '@/lib/translationDictionary';
import ProfileGallery from './ProfileGallery';
import BecomeSponsorBanner from './BecomeSponsorBanner';
import FanDonationButton from './FanDonationButton';
import ProfilePresentation from './ProfilePresentation';
import CollapsibleSection from './CollapsibleSection';
import { Input } from './ui/input';
import { Button } from './ui/button';

const pill = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-white/10 bg-neutral-900 px-4 py-2 text-sm font-medium hover:border-white/40 disabled:opacity-60';
const iconButton = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-teal-300';

export function AuthorTrigger({onClick,cover=false}) {
  const t = useStudioTranslation();
  const label = t('mim.author.about',{fr:'À propos de l’auteur',en:'About the author'});
  return <button type="button" title={label} aria-haspopup="dialog" onClick={onClick} className={cover
    ? 'absolute right-[calc(0.75rem+env(safe-area-inset-right,0px))] top-1/2 z-[75] flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center gap-2 rounded-full border border-white/30 bg-black/90 px-3 py-2 text-sm text-white'
    : 'flex w-full items-center gap-3 border-b border-white/10 px-5 py-4 text-left text-sm font-semibold text-white hover:bg-white/5'}>
    <UserRound size={18} /><span className={cover ? 'sr-only lg:not-sr-only' : ''}>{label}</span>
  </button>;
}

export default function MimAuthorPanel({id,user,onClose,mobileId,initialGroup=false}) {
  const t = useStudioTranslation();
  const language = useProfileLanguage(getPlatformLanguage);
  const [mode,setMode] = useState(initialGroup?'group':'');
  const [invite,setInvite] = useState('');
  const copyInvite = async () => {
    const url = new URL('/mobile/'+encodeURIComponent(mobileId),location.origin);
    url.searchParams.set('chat','group');
    try {
      await navigator.clipboard.writeText(url.href);
      setInvite('copied');
    } catch { setInvite(url.href); }
  };
  const [drafts,setDrafts] = useState({message:'',chat:''});
  const [peer,setPeer] = useState(null);
  const draftKey = peer && mode==='chat' ? 'peer:'+peer.id : mode;
  const draft = drafts[draftKey] || '';
  const changeDraft = event => {
    const value = event.target.value;
    setDrafts(current=>({...current,[draftKey]:value}));
    setSent(false);
  };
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
  const [readerView,setReaderView] = useState(false);
  const owner = data?.ownerPreview === true;
  const preview = owner && readerView;
  const managing = owner && !readerView;
  const inbox = managing && mode==='inbox' && !!user?.email && (data.message || data.salon);
  const mailbox = useQuery({queryKey:['mimMailbox',user?.id],queryFn:()=>request('prepare'),
    enabled:!!inbox,retry:false,staleTime:Infinity,gcTime:0});
  const group = mode==='group' && !!data?.group && !!user;
  const reply = managing && mode==='chat' && data.group && peer;
  const thread = useQuery({queryKey:[...key,group?'group':'chat',reply?.id],
    queryFn:()=>group ? request('group') : request('thread',{postId:reply?.id}),
    enabled:group || (!!user && !!data?.salon && mode==='chat' && (!owner || !!reply)),refetchInterval:3000,retry:false,gcTime:0});
  useEffect(()=>{
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  },[thread.data,mode]);
  const action = useMutation({
    mutationFn:op=>request(op==='group'?'groupPost':op,op==='follow'?{active:!data.following}:{content:draft,postId:reply?.id}),
    retry:false,
    onSuccess:(_,op)=>{
      if (op==='follow') return profile.refetch();
      setDrafts(current=>({...current,[draftKey]:''}));
      if (op==='chat' || op==='group') return thread.refetch();
      setSent(true);
    },
  });
  const toggle = (next,participant=null) => {
    setPeer(participant);
    setMode(current=>current===next?'':next);
    setSent(false);
    action.reset();
  };
  const section = (title,items,accent='links') => items?.length ? (
    <CollapsibleSection label={title} accent={accent} defaultOpen>
      <div className="flex flex-wrap gap-2">
        {items.map(({url,label},i)=><a key={i} href={url} target="_blank" rel="noopener noreferrer" className={pill+' max-w-full'}>
          <span className="truncate">{label}</span><ExternalLink size={15} className="shrink-0 text-white/60"/>
        </a>)}
      </div>
    </CollapsibleSection>
  ) : null;
  const chat = mode==='chat' && data?.salon && (!managing || reply);
  const writing = mode==='message' && data?.message;
  const contact = !!user && (chat || writing || group);
  const disabled = preview || (owner && !reply && !group) || action.isPending;
  const sponsor = !!user && !!data?.supportProfileId && mode==='sponsor';
  const sponsorTitle = t('profile.public.Sponsor',{fr:'Commanditer',en:'Sponsor'});
  const groupTitle = t('mim.author.group',{fr:'Chat de groupe',en:'Group chat'});
  const groupHint = t('mim.author.groupHint',{fr:'Visible par les participants de cette publication',en:'Visible to participants in this publication'});
  const submit = event => {
    event.preventDefault();
    if (contact && !disabled && draft.trim()) action.mutate(mode);
  };
  const conversations = t('mim.author.conversations',{fr:'Mes conversations privées',en:'My private conversations'});
  const about = t('mim.author.about',{fr:'À propos de l’auteur',en:'About the author'});
  const write = t('mim.author.write',{fr:'Écrire à l’auteur',en:'Message the author'});
  const salon = t('mim.author.salon',{fr:'Salon privé',en:'Private chat'});
  const send = t('mim.author.send',{fr:'Envoyer',en:'Send'});
  const back = t('mim.author.back',{fr:'Retour au profil',en:'Back to profile'});
  const placeholder = group ? t('mim.author.groupInput',{fr:'Message au groupe',en:'Message to group'}) : t('mim.author.message',{fr:'Message privé',en:'Private message'});
  const unavailable = t('mim.author.error',{fr:'Action indisponible. Réessayez plus tard.',en:'Unavailable. Please try again later.'});
  return <Dialog open onOpenChange={open=>{if(!open)onClose();}}>
    <DialogPortal>
      <DialogOverlay className="z-[2000]" />
      <DialogContent aria-describedby={undefined}
        className={`fixed left-1/2 z-[2001] flex ${contact || inbox || sponsor ? "w-[min(94vw,36rem)]":"w-[min(94vw,64rem)]"} -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-white/15 bg-black font-normal text-white shadow-2xl`}
        style={{
          '--author-top':'max(env(safe-area-inset-top, 0px), calc(env(titlebar-area-y, 0px) + env(titlebar-area-height, 0px)))',
          top:'calc((100dvh + var(--author-top) - env(safe-area-inset-bottom, 0px)) / 2)',
          maxHeight:'calc(94dvh - var(--author-top) - env(safe-area-inset-bottom, 0px))',
          WebkitAppRegion:'no-drag',
        }}
        onKeyDown={e=>e.stopPropagation()}>
        <div className="flex shrink-0 items-center gap-2 border-b border-white/10 px-3 py-2">
          {(contact || inbox || sponsor) && <button type="button" aria-label={reply ? groupTitle : back} className={iconButton} onClick={()=>toggle(reply?'group':'')} disabled={action.isPending}><ArrowLeft size={20}/></button>}
          <DialogTitle className="flex-1 pl-1 text-sm font-semibold tracking-wide">{sponsor ? sponsorTitle : inbox ? conversations : group ? groupTitle : contact ? (chat ? salon : write) : about}</DialogTitle>
          {preview && <span className="flex items-center gap-1 rounded-full bg-teal-400/10 px-2 py-1 text-xs text-teal-300">
            <Eye size={14}/>{t('mim.author.previewBadge',{fr:'Aperçu',en:'Preview'})}
          </span>}
          <button type="button" aria-label={t('mim.author.close',{fr:'Fermer la fiche de l’auteur',en:'Close author profile'})}
            className={iconButton} onClick={event=>{event.stopPropagation();onClose();}}>
            <X size={22} className="pointer-events-none" aria-hidden="true"/>
          </button>
        </div>
        {profile.isError ? <p className="p-5" role="alert">{unavailable}</p> : !data ? <p className="p-5">…</p> : sponsor ? (
          <div className="min-h-0 overflow-y-auto overscroll-contain">
            <BecomeSponsorBanner profileId={data.supportProfileId} dossierId={id} preview={owner}/>
          </div>
        ) : inbox ? (
          <div key="inbox" className="relative isolate h-[min(65dvh,32rem)] min-h-0 overflow-hidden">
            {mailbox.isError ? <p role="alert" className="p-4">{unavailable}</p> : !mailbox.data ? <p className="p-4">…</p> :
              <PrivateConversations key={user.id} embedded onOpenGroup={data.group && data.salon ? ()=>toggle('group') : undefined} currentUser={{session_id:'member_'+user.email,identifier:data.name || 'MIM'}}/>}
          </div>
        ) : !contact ? (
          <div key="profile" className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-4 pt-2 [scrollbar-width:thin] [color-scheme:dark] sm:px-6">
            <div className="flex items-center gap-3 pt-2 md:hidden">
              {data.avatar && <img src={data.avatar} alt="" className="h-12 w-12 rounded-full object-cover"/>}
              <h2 className="text-xl font-light">{data.name}</h2>
            </div>
            <div className="grid gap-x-6 md:grid-cols-2">
            <div className="min-w-0 md:col-start-2 md:row-start-1">
            {(data.group || data.message || data.salon || owner) && <CollapsibleSection label={t('mim.author.talk',{fr:'Discuter',en:'Conversations'})} accent="sponsor" defaultOpen>
            <div className="flex flex-wrap items-center gap-2 py-3">
              {data.group && <button className={pill} disabled={action.isPending} onClick={()=>toggle('group')}>
                <Users size={17} className="text-teal-300"/>{groupTitle}
              </button>}
              {managing && mobileId && data.group && <button className={pill} onClick={copyInvite}>
                <Link2 size={17} className="text-teal-300"/>
                {invite==='copied' ? t('mim.author.copied',{fr:'Lien du groupe copié',en:'Group link copied'}) : t('mim.author.invite',{fr:'Copier le lien pour inviter mes fans',en:'Copy link to invite my fans'})}
              </button>}
              {managing && invite && invite!=='copied' && <input readOnly className="w-full rounded bg-white/10 p-2 text-sm" onFocus={e=>e.target.select()} value={invite}/>}
              {managing && (data.message || data.salon) && <button className={pill} onClick={()=>toggle('inbox')}>
                <MessageCircle size={17} className="text-teal-300"/>{conversations}
              </button>}
              {!managing && data.message && <button className={pill} disabled={action.isPending} onClick={()=>toggle('message')}><Mail size={17} className="text-teal-300"/>{write}</button>}
              {!managing && data.salon && <button className={pill} disabled={action.isPending} onClick={()=>toggle('chat')}><MessageCircle size={17} className="text-teal-300"/>{salon}</button>}
              {owner && <button className={pill} onClick={()=>{toggle('');setReaderView(value=>!value);}}>
                <Eye size={16}/>{preview ? t('mim.author.ownerView',{fr:'Vue auteur',en:'Author view'}) : t('mim.author.readerView',{fr:'Vue lecteur',en:'Reader view'})}
              </button>}
            </div>
            </CollapsibleSection>}
            {!managing && (data.follow || data.supportProfileId) && <CollapsibleSection label={t('profile.public.FansSponsors',{fr:'Admirateurs et commanditaires',en:'Fans & Sponsors'})} accent="fans" defaultOpen>
              <div className="flex flex-wrap items-center gap-2 py-2">
              {!managing && data.follow && <button className={pill} disabled={action.isPending} onClick={()=>user && !preview?action.mutate('follow'):toggle('follow')}>
                {data.following?<UserCheck size={17} className="text-teal-300"/>:<Heart size={17} className="text-teal-300"/>}
                {data.following?t('mim.author.unfollow',{fr:'Ne plus suivre',en:'Unfollow'}):t('mim.author.becomeFan',{fr:'Devenir fan',en:'Become a fan'})}
              </button>}
              {data.supportProfileId && (user ?
                <FanDonationButton preview={owner} onCheckout={amountCents=>request('donate',{amountCents})}/> :
                <button className={pill} onClick={()=>toggle('donation')}>
                  <HeartHandshake size={17}/>{t('profile.public.Donate',{fr:'Faire un don',en:'Donate'})}
                </button>)}
              {data.supportProfileId && <button className={pill} onClick={()=>toggle('sponsor')}><Handshake size={17}/>{sponsorTitle}</button>}
              </div>
            </CollapsibleSection>}
            {mode==='follow' && preview && <p role="status" className="pb-2 text-sm text-white/70">{t('mim.author.previewFollow',{fr:'Un lecteur connecté peut suivre votre profil ici.',en:'Signed-in readers can follow your profile here.'})}</p>}
            {mode && !user && <a className="text-teal-300 underline" target="_blank" rel="noopener noreferrer" href={'/Login?returnTo='+encodeURIComponent(location.pathname+location.search)}>{t('mim.author.login',{fr:'Se connecter pour continuer',en:'Sign in to continue'})}</a>}
            {section(t('mim.author.links',{fr:'Liens de l’auteur',en:'Author links'}),data.links)}
            {managing && data.showProfileLinks && <a className="flex min-h-11 items-center gap-2 text-sm text-teal-300" target="_blank" rel="noopener noreferrer" href="/MemberDashboard?editProfile=1">
              <Link2 size={16}/>{t('mim.author.manageLinks',{fr:'Gérer mes liens',en:'Manage my links'})}<ExternalLink size={14}/>
            </a>}
            {section(t('mim.author.extra',{fr:'Liens propres à cette publication',en:'Links for this publication'}),data.publicationLinks)}
            </div>
            <div className="min-w-0 md:col-start-1 md:row-start-1">
            <div className="hidden md:block [overflow-wrap:anywhere] [&_p]:whitespace-pre-wrap">
              <ProfilePresentation profile={{display_name:data.name,avatar_url:data.avatar,bio:data.bio,title:data.title}}/>
            </div>
            <div className="md:hidden">
              {data.title && <p className="mb-2 text-xs font-bold uppercase tracking-widest text-red-500">{data.title}</p>}
              {data.bio && <p className="mb-4 whitespace-pre-wrap break-words text-sm leading-relaxed text-white/80">{data.bio}</p>}
            </div>
            {!!data.images?.length && <CollapsibleSection label={t('profile.public.Gallery',{fr:'Galerie',en:'Gallery'})} accent="gallery" defaultOpen>
              <ProfileGallery profile={{images:data.images}}/>
            </CollapsibleSection>}
            </div>
            </div>
            {!!data.works?.length && <CollapsibleSection label={t('mim.author.works',{fr:'Autres publications',en:'Other publications'})} accent="work" defaultOpen>
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
                {data.works.map(row=>{
                  const lang = normalizeLocale(row.language || language);
                  const href = row.mobile_public_id ? '/mobile/'+row.mobile_public_id :
                    '/Magazine?dossier='+encodeURIComponent(row.id)+'&lang='+encodeURIComponent(lang);
                  return <a key={row.id} className="group min-w-0" href={href} target="_blank" rel="noopener noreferrer">
                    <div className="flex aspect-[2/3] items-center justify-center overflow-hidden rounded-md border border-white/15 bg-neutral-900 group-hover:border-teal-300">
                      {row.cover ? <img loading="lazy" alt="" className="h-full w-full object-cover" src={row.cover}/> : <ExternalLink size={20}/>}
                    </div>
                    <span className="mt-1 block break-words text-xs leading-snug">{row.title}</span>
                  </a>;
                })}
              </div>
            </CollapsibleSection>}
          </div>
        ) : chat || group ? (
          <div key={group?"group":"chat"} className="flex h-[min(62dvh,30rem)] min-h-0 flex-col">
            <div className="flex shrink-0 items-center gap-3 border-b border-white/10 px-4 py-3">
              {group ? <Users size={24}/> : !reply && data.avatar ? <img src={data.avatar} alt="" className="h-10 w-10 rounded-full object-cover"/> : <UserRound size={24}/>}
              <span className="text-sm font-light tracking-wide">{group ? groupHint : reply ? reply.name : data.name}</span>
            </div>
            <div ref={log} role="log" className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 [color-scheme:dark]">
              {thread.isError ? <p role="alert">{unavailable}</p> : thread.isLoading ? '…' : thread.data?.messages?.length ?
                thread.data.messages.map((item,i)=><div key={i} className={'flex '+(item.mine?'justify-end':'justify-start')}>
                  <div className={'max-w-[80%] rounded-lg px-4 py-2 text-sm [overflow-wrap:anywhere] '+(item.mine?'bg-teal-950 text-white':'bg-neutral-900 text-white/90')}>
                    {group && <strong className="block text-xs text-teal-300">{item.name}{item.author && (language==='fr'?' · Auteur':' · Author')}</strong>}
                    <p className="whitespace-pre-wrap">{item.content}</p>
                    {group && managing && data.salon && !item.mine && <button type="button" disabled={action.isPending} className="flex min-h-10 items-center gap-2 text-xs text-teal-300" onClick={()=>toggle('chat',item)}>
                      <Mail size={14}/>{t('mim.author.replyPrivate',{fr:'Répondre en privé',en:'Reply privately'})}
                    </button>}
                  </div>
                </div>) :
                <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-sm text-white/70">
                  <MessageCircle size={36} strokeWidth={1.4}/>
                  {group ? groupTitle : preview ? t('mim.author.chatPreview',{fr:'Aperçu du salon privé. Envoi désactivé.',en:'Private chat preview. Sending is disabled.'}) : t('mim.author.startChat',{fr:'Commencez la conversation',en:'Start the conversation'})}
                </div>}
            </div>
            <form className="flex shrink-0 gap-2 border-t border-white/10 p-3" onSubmit={submit}>
              <Input aria-label={placeholder} placeholder={placeholder+'…'} disabled={disabled} value={draft} maxLength={4000} onChange={changeDraft} className="h-11 min-w-0 flex-1 border-white/10 bg-neutral-900 text-white placeholder:text-white/60"/>
              <Button type="submit" aria-label={send} disabled={disabled||!draft.trim()} className="h-11 bg-white px-4 text-black hover:bg-white/90"><Send size={18}/></Button>
            </form>
          </div>
        ) : (
          <div key="message" className="min-h-0 overflow-y-auto bg-white p-5 text-black sm:p-6">
            <h3 className="mb-1 text-2xl font-semibold">{t('profile.public.GetInTouch',{fr:'Prendre contact',en:'Get in Touch'})}</h3>
            <p className="mb-5 break-words text-sm">{t('profile.public.SendAMessageTo',{fr:'Envoyer un message à',en:'Send a message to'})} {data.name}</p>
            {sent ? <p role="status" className="flex items-center gap-2 rounded bg-green-100 p-4 text-green-800"><CheckCircle2 size={18}/>{t('mim.author.sent',{fr:'Message envoyé',en:'Message sent'})}</p> :
              <form onSubmit={submit} className="space-y-4">
                <textarea rows={5} aria-label={placeholder} placeholder={t('profile.public.YourMessage',{fr:'Votre message…',en:'Your message...'})} disabled={disabled} value={draft} onChange={changeDraft} maxLength={4000}
                  className="block w-full resize-none rounded border-2 border-black/20 bg-teal-50 p-3 text-black placeholder:text-black/60 focus:border-black focus:outline-none"/>
                <button type="submit" disabled={disabled||!draft.trim()} className="flex w-full items-center justify-center gap-2 rounded bg-red-600 py-3 font-semibold text-white hover:bg-red-700 disabled:opacity-60">
                  <Send size={18}/>{t('profile.public.SendMessage',{fr:'Envoyer le message',en:'Send Message'})}
                </button>
              </form>}
          </div>
        )}
        {action.isError && <p className="p-3 text-sm" role="alert">{unavailable}</p>}
      </DialogContent>
    </DialogPortal>
  </Dialog>;
}
