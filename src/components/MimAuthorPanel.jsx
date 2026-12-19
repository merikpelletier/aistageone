import { guestName } from '../../supabase/functions/public-mim/nickname.js';
import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Heart, HeartHandshake, Handshake, Users, UserRound, ExternalLink, X, ArrowLeft, Mail, MessageCircle, UserCheck, Send, Link2 } from 'lucide-react';
import { Content as DialogContent } from '@radix-ui/react-dialog';
import { Dialog, DialogPortal, DialogOverlay, DialogTitle } from '@/components/ui/dialog';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { useProfileLanguage } from '@/lib/memberProfileTranslations';
import { getPlatformLanguage } from '@/lib/translationDictionary';
import { supabase } from '@/api/supabaseClient';

import PrivateConversations from './PrivateConversations';
import { useAuth } from '@/lib/AuthContext';
import MemberContactForm from './MemberContactForm';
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

// Only the editor mounts this entry point. The public player always opens
// the reader interface, regardless of which account is signed in.
export function MimCommunityTools({dossier}) {
  const {user} = useAuth();
  const t = useStudioTranslation();
  const [open,setOpen] = useState(false);
  return <>
    <button type="button" onClick={()=>setOpen(true)} className={pill+' mt-3'}>
      <Users size={17}/>{t('mim.author.manageCommunity',{fr:'Gérer ma communauté',en:'Manage my community'})}
    </button>
    {open && <MimAuthorPanel management id={dossier.id} mobileId={dossier.mobile_public_id} user={user} onClose={()=>setOpen(false)}/>}
  </>;
}

export default function MimAuthorPanel({id,user,onClose,mobileId,initialGroup=false,management=false}) {
  const t = useStudioTranslation();
  const language = useProfileLanguage(getPlatformLanguage);
  const [mode,setMode] = useState(initialGroup?'group':'');
  const [nickname,setNickname] = useState('');
  const [guest,setGuest] = useState(null);
  const [invalidName,setInvalidName] = useState(false);
  const join = event => {
    event.preventDefault();
    const name = guestName(nickname);
    if (!name) return setInvalidName(true);
    const key='mim-guest-'+mobileId;
    let token;
    try { token=sessionStorage.getItem(key); } catch {}
    if (!/^[a-f0-9]{64}$/.test(token||'')) {
      token=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
      try { sessionStorage.setItem(key,token); } catch {}
    }
    setGuest({name,token});
  };
  const [invite,setInvite] = useState('');
  const copyInvite = async () => {
    const url = new URL('/mobile/'+encodeURIComponent(mobileId),location.origin);
    url.searchParams.set('chat','group');
    try {
      await navigator.clipboard.writeText(url.href);
      setInvite('copied');
    } catch { setInvite(url.href); }
  };
  const [fields,setFields] = useState({name:'',email:'',subject:'',message:''});
  const [drafts,setDrafts] = useState({chat:''});
  const [peer,setPeer] = useState(null);
  const draftKey = peer && mode==='chat' ? 'peer:'+peer.id : mode;
  const draft = drafts[draftKey] || '';
  const changeDraft = event => {
    const value = event.target.value;
    setDrafts(current=>({...current,[draftKey]:value}));
  };
  const log = useRef(null);

  async function request(operation,fields={}) {
    const {data:{session}} = await supabase.auth.getSession();
    if ((operation==='group' || operation==='groupPost') && publicGroup) {
      if (user && !session) throw Error('Unavailable');
      const url = new URL('/functions/v1/public-mim',import.meta.env.VITE_SUPABASE_URL);
      url.searchParams.set('id',mobileId);
      const response = await fetch(url,{method:'POST',credentials:'omit',cache:'no-store',
        headers:{'Content-Type':'application/json',...(user && session ? {Authorization:'Bearer '+session.access_token} : {})},
        body:JSON.stringify({operation,content:fields.content,...(!user && guest)})});
      if (!response.ok) throw Error(response.status===429?'slowDown':'Unavailable');
      return response.json();
    }
    if (!session && !management && mobileId && operation==='read') {
      const url = new URL('/functions/v1/public-mim',import.meta.env.VITE_SUPABASE_URL);
      url.searchParams.set('id',mobileId);
      url.searchParams.set('author',language);
      const response = await fetch(url,{credentials:'omit',cache:'no-store'});
      if (!response.ok) throw Error('Unavailable');
      return response.json();
    }
    const response = await fetch('/api/mim',{method:'POST',headers:{
      'Content-Type':'application/json',...(session ? {Authorization:'Bearer '+session.access_token} : {}),
    },body:JSON.stringify({action:'author',id,language,operation,...fields})});
    if (!response.ok) throw Error('Unavailable');
    return response.json();
  }
  const key = ['mimAuthor',id,user?.id,language,mobileId,management];
  const profile = useQuery({queryKey:key,queryFn:()=>request('read'),retry:false,
    refetchOnMount:'always',refetchOnWindowFocus:'always',gcTime:0,refetchInterval:30000});
  const data = profile.data;
  const [selfAction,setSelfAction] = useState(false);
  const owner = data?.ownerPreview === true;
  const managing = owner && management;
  const selfNotice = t('mim.author.selfAction',{fr:'Cette action est réservée aux lecteurs de votre publication.',en:'This action is for readers of your publication.'});
  const inbox = managing && mode==='inbox' && !!user?.email && (data.message || data.salon);
  const mailbox = useQuery({queryKey:['mimMailbox',user?.id],queryFn:()=>request('prepare'),
    enabled:!!inbox,retry:false,staleTime:Infinity,gcTime:0});
  const publicGroup = !!mobileId && !!data?.group && !!data?.guestGroup;
  const group = mode==='group' && !!data?.group && (!!user || publicGroup);
  const joining = group && !user && !guest;
  const reply = managing && mode==='chat' && data.group && peer;
  const thread = useQuery({queryKey:[...key,group?(publicGroup?'publicGroup':'group'):'chat',reply?.id,publicGroup],
    queryFn:()=>group ? request('group') : request('thread',{postId:reply?.id,publicReply:!!reply && publicGroup}),
    enabled:(group && !joining) || (!!user && !!data?.salon && mode==='chat' && (!owner || !!reply)),refetchInterval:3000,retry:false,gcTime:0});
  useEffect(()=>{
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  },[thread.data,mode]);
  const action = useMutation({
    mutationFn:op=>request(op==='group'?'groupPost':op,op==='follow'?{active:!data.following}:{content:draft,postId:reply?.id,publicReply:!!reply && publicGroup}),
    retry:false,
    onSuccess:(_,op)=>{
      if (op==='follow') return profile.refetch();
      setDrafts(current=>({...current,[draftKey]:''}));
      if (op==='chat' || op==='group') return thread.refetch();
    },
  });
  const toggle = (next,participant=null) => {
    setSelfAction(false);
    setPeer(participant);
    setMode(current=>current===next?'':next);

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
  const contact = group || (!!user && (chat || writing));
  const disabled = action.isPending;
  const sponsor = !!user && !!data?.supportProfileId && mode==='sponsor';
  const sponsorTitle = t('profile.public.Sponsor',{fr:'Commanditer',en:'Sponsor'});
  const groupTitle = t('mim.author.group',{fr:'Chat de groupe',en:'Group chat'});
  const groupHint = publicGroup ? t('mim.author.publicHint',{fr:'Groupe public · Tous les lecteurs peuvent voir les messages.',en:'Public group · All readers can see these messages.'}) : t('mim.author.groupHint',{fr:'Visible par les participants de cette publication',en:'Visible to participants in this publication'});
  const submit = event => {
    event.preventDefault();
    if (owner && !group && !reply) return setSelfAction(true);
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
  const contactForm = data?.message && user && <MemberContactForm memberName={data.name} privateContact={{
    fields, onChange:setFields,
    send:form=>{
      if (owner || !user) throw Error(selfNotice);
      const details=[form.name.trim(),form.email.trim()].filter(Boolean).join(' · ');
      const content=[details,form.subject.trim(),form.message.trim()].filter(Boolean).join('\n\n');
      return request('message',{content}).catch(()=>{throw Error(unavailable);});
    },
  }}/>;
  return <Dialog open onOpenChange={open=>{if(!open)onClose();}}>
    <DialogPortal>
      <DialogOverlay className="z-[2000]" />
      <DialogContent aria-describedby={undefined}
        className={`fixed left-1/2 z-[2001] flex ${contact || inbox || sponsor ? "w-[min(94vw,36rem)]":"w-[min(96vw,90rem)]"} -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-white/15 bg-black font-normal text-white shadow-2xl`}
        style={{
          '--author-top':'max(env(safe-area-inset-top, 0px), calc(env(titlebar-area-y, 0px) + env(titlebar-area-height, 0px)))',
          top:'calc((100dvh + var(--author-top) - env(safe-area-inset-bottom, 0px)) / 2)',
          maxHeight:'calc(94dvh - var(--author-top) - env(safe-area-inset-bottom, 0px))',
          WebkitAppRegion:'no-drag',
        }}
        onSubmit={event=>event.stopPropagation()} onKeyDown={e=>e.stopPropagation()}>
        <div className="flex shrink-0 items-center gap-2 border-b border-white/10 px-3 py-2">
          {(contact || inbox || sponsor) && <button type="button" aria-label={reply ? groupTitle : back} className={iconButton} onClick={()=>toggle(reply?'group':'')} disabled={action.isPending}><ArrowLeft size={20}/></button>}
          <DialogTitle className="flex-1 pl-1 text-sm font-semibold tracking-wide">{sponsor ? sponsorTitle : inbox ? conversations : group ? groupTitle : contact ? (chat ? salon : write) : about}</DialogTitle>
          <button type="button" aria-label={t('mim.author.close',{fr:'Fermer la fiche de l’auteur',en:'Close author profile'})}
            className={iconButton} onClick={event=>{event.stopPropagation();onClose();}}>
            <X size={22} className="pointer-events-none" aria-hidden="true"/>
          </button>
        </div>
        {profile.isError ? <p className="p-5" role="alert">{unavailable}</p> : !data ? <p className="p-5">…</p> : sponsor ? (
          <div className="min-h-0 overflow-y-auto overscroll-contain">
            <BecomeSponsorBanner profileId={data.supportProfileId} dossierId={id} onRestricted={owner ? ()=>setSelfAction(true) : undefined}/>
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
            <div className={data.supportProfileId ? 'grid gap-x-4 md:grid-cols-2 min-[960px]:grid-cols-3' : 'grid gap-x-4 md:grid-cols-2'}>
            <div className="min-w-0 md:col-start-1 md:row-start-1">
            <div className="hidden md:block [overflow-wrap:anywhere] [&_p]:whitespace-pre-wrap">
              <ProfilePresentation profile={{display_name:data.name,avatar_url:data.avatar,bio:data.bio,title:data.title}}/>
            </div>
            <div className="md:hidden">
              {data.title && <p className="mb-2 text-xs font-bold uppercase tracking-widest text-red-500">{data.title}</p>}

            </div>
            {(data.follow || data.supportProfileId) && <CollapsibleSection label={t('profile.public.FansSponsors',{fr:'Admirateurs et commanditaires',en:'Fans & Sponsors'})} accent="fans" defaultOpen>
              <div className="flex flex-wrap items-center gap-2 py-2">
              {data.follow && <button className={pill} disabled={action.isPending} onClick={()=>user && !owner?action.mutate('follow'):toggle('follow')}>
                {data.following?<UserCheck size={17} className="text-teal-300"/>:<Heart size={17} className="text-teal-300"/>}
                {data.following?t('mim.author.unfollow',{fr:'Ne plus suivre',en:'Unfollow'}):t('mim.author.becomeFan',{fr:'Devenir fan',en:'Become a fan'})}
                {Number.isInteger(data.fanCount) && <span aria-hidden="true">· {data.fanCount}</span>}
              </button>}
              {data.supportProfileId && (user ?
                <FanDonationButton onCheckout={amountCents=>{if(owner) throw Error(selfNotice);return request('donate',{amountCents});}}/> :
                <button className={pill} onClick={()=>toggle('donation')}>
                  <HeartHandshake size={17}/>{t('profile.public.Donate',{fr:'Faire un don',en:'Donate'})}
                </button>)}
              {data.supportProfileId && <button className={pill} onClick={()=>toggle('sponsor')}><Handshake size={17}/>{sponsorTitle}</button>}
              </div>
            </CollapsibleSection>}
            {mode==='follow' && owner && <p role="status" className="pb-2 text-sm text-white/70">{t('mim.author.previewFollow',{fr:'Un lecteur connecté peut suivre votre profil ici.',en:'Signed-in readers can follow your profile here.'})}</p>}
            <div className="hidden md:block">
            {!!data.images?.length && <CollapsibleSection label={t('profile.public.Gallery',{fr:'Galerie',en:'Gallery'})} accent="gallery" defaultOpen>
              <ProfileGallery profile={{images:data.images}}/>
            </CollapsibleSection>}
            </div>
            </div>
            <div className={'min-w-0 md:row-start-1 md:col-start-2 '+(data.supportProfileId?'min-[960px]:col-start-3':'')}>
            {(data.group || data.message || data.salon || managing) && <CollapsibleSection label={t('mim.author.talk',{fr:'Discuter',en:'Conversations'})} accent="sponsor" defaultOpen>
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
              {data.message && <button className={pill} disabled={action.isPending} onClick={()=>toggle('message')}><Mail size={17} className="text-teal-300"/>{write}</button>}
              {!managing && data.salon && <button className={pill} disabled={action.isPending} onClick={()=>toggle('chat')}><MessageCircle size={17} className="text-teal-300"/>{salon}</button>}
            </div>
            </CollapsibleSection>}
            {mode && !user && <a className="text-teal-300 underline" target="_blank" rel="noopener noreferrer" href={'/Login?returnTo='+encodeURIComponent(location.pathname+location.search)}>{t('mim.author.login',{fr:'Se connecter pour continuer',en:'Sign in to continue'})}</a>}
            {contactForm && <CollapsibleSection label={t('profile.public.Contact',{fr:'Contact',en:'Contact'})} accent="contact" defaultOpen>
              {contactForm}
            </CollapsibleSection>}
            {data.showProfileLinks && !data.links?.length && <CollapsibleSection label={t('profile.public.Links',{fr:'Liens',en:'Links'})} accent="links" defaultOpen>
              <p className="text-sm text-white/60">{t('mim.author.noLinks',{fr:'Aucun lien pour le moment.',en:'No links yet.'})}</p>
            </CollapsibleSection>}
            {section(t('mim.author.links',{fr:'Liens de l’auteur',en:'Author links'}),data.links)}
            {managing && data.showProfileLinks && <a className="flex min-h-11 items-center gap-2 text-sm text-teal-300" target="_blank" rel="noopener noreferrer" href="/MemberDashboard?editProfile=1">
              <Link2 size={16}/>{t('mim.author.manageLinks',{fr:'Gérer mes liens',en:'Manage my links'})}<ExternalLink size={14}/>
            </a>}
            {section(t('mim.author.extra',{fr:'Liens propres à cette publication',en:'Links for this publication'}),data.publicationLinks)}
            </div>
            {data.supportProfileId && <div className="min-w-0 min-[960px]:col-start-2 min-[960px]:row-start-1">
              <CollapsibleSection label={t('profile.public.BecomeASponsor',{fr:'Devenir commanditaire',en:'Become a Sponsor'})} accent="sponsor" defaultOpen>
                <BecomeSponsorBanner profileId={data.supportProfileId} dossierId={id} onRestricted={owner ? ()=>setSelfAction(true) : undefined} compact/>
              </CollapsibleSection>
            </div>}
            <div className="md:hidden">
            {data.bio && <p className="mb-4 whitespace-pre-wrap break-words text-sm leading-relaxed text-white/80">{data.bio}</p>}
            {!!data.images?.length && <CollapsibleSection label={t('profile.public.Gallery',{fr:'Galerie',en:'Gallery'})} accent="gallery" defaultOpen>
              <ProfileGallery profile={{images:data.images}}/>
            </CollapsibleSection>}
            </div>
            </div>
            {!!data.posters?.length && <CollapsibleSection label={t('mim.author.discover',{fr:'À découvrir également',en:'Also discover'})} accent="work" defaultOpen>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
                {data.posters.map(({title,image},i)=>
                  <figure key={i} className="min-w-0">
                    <img src={image} alt={title} draggable={false} loading="lazy" className="aspect-[2/3] w-full rounded-lg border border-white/10 bg-neutral-950 object-contain"/>
                    <figcaption className="mt-2 break-words text-sm font-medium">{title}</figcaption>
                  </figure>)}
              </div>
            </CollapsibleSection>}
          </div>
        ) : joining ? (
          <form onSubmit={join} className="space-y-4 p-5">
            <p className="text-sm text-white/75">{groupHint}</p>
            <label className="block space-y-2">
              <span>{t('mim.author.nickname',{fr:'Votre pseudonyme',en:'Your nickname'})}</span>
              <Input autoFocus required autoComplete="nickname" maxLength={30} value={nickname} onChange={e=>{setNickname(e.target.value);setInvalidName(false);}}
                className="h-11 border-white/20 bg-neutral-900 text-white"/>
            </label>
            {invalidName && <p role="alert">{t('mim.author.invalidName',{fr:'Commencez par une lettre ou un chiffre. Utilisez des lettres, chiffres, espaces, points, apostrophes ou tirets.',en:'Start with a letter or number. Use letters, numbers, spaces, dots, apostrophes or dashes.'})}</p>}
            <Button type="submit" disabled={!nickname.trim()} className="h-11 w-full bg-teal-300 text-black hover:bg-teal-200">
              {t('mim.author.join',{fr:'Rejoindre le groupe',en:'Join group'})}
            </Button>
          </form>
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
                    {group && <strong className="block text-xs text-teal-300">{item.name}{item.guest && t('mim.author.guestLabel',{fr:' · Invité',en:' · Guest'})}{item.author && (language==='fr'?' · Auteur':' · Author')}</strong>}
                    <p className="whitespace-pre-wrap">{item.content}</p>
                    {group && managing && data.salon && !item.mine && !item.guest && <button type="button" disabled={action.isPending} className="flex min-h-10 items-center gap-2 text-xs text-teal-300" onClick={()=>toggle('chat',item)}>
                      <Mail size={14}/>{t('mim.author.replyPrivate',{fr:'Répondre en privé',en:'Reply privately'})}
                    </button>}
                  </div>
                </div>) :
                <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-sm text-white/70">
                  <MessageCircle size={36} strokeWidth={1.4}/>
                  {group ? groupTitle : t('mim.author.startChat',{fr:'Commencez la conversation',en:'Start the conversation'})}
                </div>}
            </div>
            <form className="flex shrink-0 gap-2 border-t border-white/10 p-3" onSubmit={submit}>
              <Input aria-label={placeholder} placeholder={placeholder+'…'} disabled={disabled || thread.isError} value={draft} maxLength={!user && group ? 1000 : 4000} onChange={changeDraft} className="h-11 min-w-0 flex-1 border-white/10 bg-neutral-900 text-white placeholder:text-white/60"/>
              <Button type="submit" aria-label={send} disabled={disabled||thread.isError||!draft.trim()} className="h-11 bg-white px-4 text-black hover:bg-white/90"><Send size={18}/></Button>
            </form>
          </div>
        ) : (
          <div key="message" className="min-h-0 overflow-y-auto">{contactForm}</div>
        )}
        {selfAction && <p role="status" className="shrink-0 bg-neutral-900 px-5 py-3 text-sm text-white">{selfNotice}</p>}
        {action.isError && <p className="p-3 text-sm" role="alert">{action.error?.message==='slowDown' ? t('mim.author.wait',{fr:'Patientez avant d’envoyer un autre message.',en:'Please wait before sending another message.'}) : unavailable}</p>}
      </DialogContent>
    </DialogPortal>
  </Dialog>;
}
