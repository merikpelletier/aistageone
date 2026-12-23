import Participation, { campaignRows } from '@/components/Participation';
import { mimSections, mimLandingMedia } from '@/lib/mimLanding';
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Play, Users, PenTool, Code2, Handshake } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/api/base44Client';
import { recordNavigationEvent } from '@/lib/NavigationTracker';
import { translateLanding, localizeLandingRecord } from '@/lib/landingFrench';
import { getPlatformLanguage } from '@/lib/translationDictionary';
import { getProperty, scopeLandingQuery, unScopeLandingRecords, defaultPropertyLanding, brandTheme, propertyContactPayload } from '@/lib/digitalProperties';
import '@/styles/property-landing.css';

const ROLE_ICONS = [Users, PenTool, Code2, Handshake];

function Media({ item, className = '' }) {
  if (!item?.media_url) return <div className={`bg-neutral-900 ${className}`} />;
  if (item.media_type === 'background_video' || (item.section_key === 'hero' && item.media_type === 'video')) {
    const stream = item.media_url.match(/^https:\/\/(customer-[a-z0-9]+\.cloudflarestream\.com)\/([a-f0-9]{32})\/manifest\/video\.m3u8(?:\?.*)?$/i);
    if (stream) return <iframe src={`https://${stream[1]}/${stream[2]}/iframe?autoplay=true&muted=true&loop=true&controls=false`} title={item.title || 'Background video'} className={`h-full w-full pointer-events-none border-0 ${className}`} allow="autoplay; encrypted-media; picture-in-picture" tabIndex={-1} aria-hidden="true" />;
    return <video src={item.media_url} poster={item.poster_url || undefined} muted loop autoPlay playsInline className={`h-full w-full object-cover ${className}`} />;
  }
  if (item.media_type === 'video') {
    const stream = item.media_url.match(/^https:\/\/(customer-[a-z0-9]+\.cloudflarestream\.com)\/([a-f0-9]{32})\/manifest\/video\.m3u8(?:\?.*)?$/i);
    if (stream) return <iframe src={`https://${stream[1]}/${stream[2]}/iframe`} title={item.title || 'Video'} className={`h-full w-full bg-black ${className}`} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen />;
    return <video src={item.media_url} poster={item.poster_url || undefined} controls playsInline preload="metadata" className={`h-full w-full object-contain bg-black ${className}`} />;
  }
  if (item.media_type === 'embed') {
    return <iframe src={item.media_url} title={item.title || 'Sckript media'} className={`h-full w-full ${className}`} allow="autoplay; fullscreen; picture-in-picture" />;
  }
  return <img src={item.media_url} alt="" className={`h-full w-full object-cover ${className}`} />;
}

function SmartLink({ to, children, className = '' }) {
  if (!to) return null;
  if (to.startsWith('#') || to.startsWith('http://') || to.startsWith('https://') || to.startsWith('mailto:')) {
    return <a href={to} className={className}>{children}</a>;
  }
  return <Link to={to} className={className}>{children}</Link>;
}

function OptionalLink({ to, children, className = '' }) {
  if (!to) return <div className={className}>{children}</div>;
  return <SmartLink to={to} className={className}>{children}</SmartLink>;
}

function CTA({ label, url, primary = false }) {
  if (!label || !url) return null;
  const cls = `inline-flex items-center justify-center gap-2 border px-5 py-3 text-xs font-black tracking-[.16em] transition hover:-translate-y-0.5 ${primary ? 'border-[#c8a45f] bg-[#c8a45f] text-black hover:bg-[#d7b773]' : 'border-white/30 bg-black/35 text-white hover:border-white'}`;
  return <SmartLink to={url} className={cls}>{label}<ArrowRight size={14}/></SmartLink>;
}

function PropertyContact({propertyKey,contact,t}) {
  const empty={name:'',email:'',company:'',subject:'',message:'',website:''};
  const [values,setValues]=useState(empty),[sending,setSending]=useState(false),[feedback,setFeedback]=useState('');
  const set=(key,value)=>setValues(prev=>({...prev,[key]:value}));
  const submit=async e=>{
    e.preventDefault();if(sending)return;setSending(true);setFeedback('');
    try {
      if(values.website)throw new Error('Invalid submission');
      const {error}=await supabase.from('team_applications').insert(propertyContactPayload(propertyKey,values));
      if(error)throw error;
      setValues(empty);setFeedback('success');
    }catch{setFeedback('error');}finally{setSending(false);}
  };
  const cls="w-full border border-white/20 bg-white/5 px-4 py-3 text-sm text-white outline-none focus:border-white/60";
  return <section id="contact" className="scroll-mt-20 border-t border-white/10 bg-[#0b1114]">
    <div className="mx-auto grid max-w-[1500px] gap-10 px-5 py-20 md:px-8 lg:grid-cols-[.75fr_1.55fr]">
      <div><h2 className="text-5xl font-black uppercase leading-[.94]">{contact.title}</h2>{contact.subtitle && <p className="mt-4 text-lg font-bold">{contact.subtitle}</p>}{contact.body && <p className="mt-5 text-sm leading-7 text-white/70">{contact.body}</p>}</div>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        {['name','email','company','subject'].map((key,i)=><label key={key} className="space-y-2"><span className="block text-xs font-bold">{t(['Your name','Email','Company (optional)','Subject'][i])}</span><input className={cls} type={key==='email'?'email':'text'} maxLength={key==='email'?254:200} required={key!=='company'} value={values[key]} onChange={e=>set(key,e.target.value)}/></label>)}
        <label className="sm:col-span-2 space-y-2"><span className="block text-xs font-bold">{t('Message')}</span><textarea required maxLength={10000} rows={6} className={cls} value={values.message} onChange={e=>set('message',e.target.value)}/></label>
        <div className="hidden" aria-hidden="true"><input tabIndex={-1} autoComplete="off" name="website" value={values.website} onChange={e=>set('website',e.target.value)}/></div>
        <button disabled={sending} className="sm:col-span-2 border border-[#c8a45f] bg-[#c8a45f] px-5 py-4 text-xs font-black uppercase tracking-[.16em] text-black disabled:opacity-50">{sending?t('Sending…'):contact.button_1_label||t('Send message')}</button>
        {feedback && <p role={feedback==='error'?'alert':'status'} className="sm:col-span-2 text-sm">{t(feedback==='success'?'Thank you. Your message has been received.':'Unable to send your message. Please try again.')}</p>}
      </form>
    </div>
  </section>;
}

export default function PrelaunchLanding({ propertyKey = '' }) {
  const property = getProperty(propertyKey);
  const defaults = useMemo(()=>defaultPropertyLanding(propertyKey),[propertyKey]);
  const [pageLanguage, setPageLanguage] = useState(()=>{
    if (!property) return getPlatformLanguage();
    const param = new URLSearchParams(window.location.search).get('lang');
    if (param === 'fr' || param === 'en') return param;
    try { return window.localStorage.getItem('property-language:'+propertyKey) || property.language; } catch { return property.language; }
  });
  React.useEffect(()=>{
    if (!property) return;
    document.title=property.name;
    document.documentElement.lang=pageLanguage;
  },[property,pageLanguage]);
  const selectPageLanguage = (language) => {
    setPageLanguage(language);
    if (!property && (window.location.hash.startsWith('#participate') || new URLSearchParams(window.location.search).has('lang'))) {
      const url=new URL(window.location.href);
      url.searchParams.set('lang',language);
      window.history.replaceState(window.history.state,'',url);
    }
    try { window.localStorage.setItem(property ? 'property-language:'+propertyKey : 'aistage-landing-language', language); } catch { /* Storage is optional. */ }
    setWaitlist(current => ({ ...current, language: language === 'fr' ? 'Français' : 'English' }));
  };
  const [waitlist, setWaitlist] = useState({ name: '', email: '', language: pageLanguage === 'fr' ? 'Français' : 'English', interest: 'Creator / Performer' });
  const [team, setTeam] = useState({ name: '', email: '', role_interest: '', portfolio_url: '', message: '' });
  const [waitMessage, setWaitMessage] = useState('');
  const [teamMessage, setTeamMessage] = useState('');
  const [sendingWait, setSendingWait] = useState(false);
  const [sendingTeam, setSendingTeam] = useState(false);

  const { data: storedSections = [] } = useQuery({
    queryKey: ['prelaunch-sections', propertyKey],
    queryFn: async () => {
      const { data, error } = await scopeLandingQuery(supabase.from('landing_sections').select('*'),propertyKey).eq('is_active', true).order('sort_order');
      if (error) throw error;
      return data || [];
    },
    staleTime: 15_000,
  });

  const { data: storedItems = [] } = useQuery({
    queryKey: ['prelaunch-items', propertyKey],
    queryFn: async () => {
      const { data, error } = await scopeLandingQuery(supabase.from('landing_section_items').select('*'),propertyKey).eq('is_active', true).order('sort_order');
      if (error) throw error;
      return data || [];
    },
    staleTime: 15_000,
  });

  const scopedSections = useMemo(()=>unScopeLandingRecords(storedSections,propertyKey),[storedSections,propertyKey]);
  const initialized = !property || scopedSections.some(s=>s.section_key==='brand_theme');
  const sections = useMemo(()=>initialized ? scopedSections : defaults.sections.filter(s=>s.is_active),[initialized,scopedSections,defaults]);
  const items = useMemo(()=>initialized ? unScopeLandingRecords(storedItems,propertyKey) : defaults.items.filter(i=>i.is_active),[initialized,storedItems,propertyKey,defaults]);
  const theme = property ? brandTheme(property,sections.find(s=>s.section_key==='brand_theme')) : null;
  const localizedSections = useMemo(() => sections.map(item => localizeLandingRecord(item, pageLanguage)), [sections, pageLanguage]);
  const localizedItems = useMemo(() => items.map(item => localizeLandingRecord(item, pageLanguage)), [items, pageLanguage]);
  const byKey = useMemo(() => Object.fromEntries(localizedSections.map(s => [s.section_key, s])), [localizedSections]);
  const grouped = useMemo(() => localizedItems.reduce((acc, item) => {
    (acc[item.section_key] ||= []).push(item);
    return acc;
  }, {}), [localizedItems]);

  const hero = byKey.hero;
  const heroNote = byKey.hero_note;
  const pillarsSection = byKey.pillars_section;
  const studio = byKey.studio;
  const studioPreview = byKey.studio_preview;
  const joinCast = byKey.join_cast;
  const forms = byKey.forms;
  const preRegister = byKey.pre_register;
  const preRegisterFields = byKey.pre_register_fields;
  const joinTeam = byKey.join_team;
  const joinTeamFields = byKey.join_team_fields;
  const contact = property && byKey.contact;
  const header = !property && /^(AI STAGE ONE|AISTAGE[.]ONE|LE PLATEAU IA)$/i.test(byKey.header?.title?.trim())
    ? { ...byKey.header, title: 'Sckript' }
    : byKey.header;
  const footer = byKey.footer;

  const pillars = grouped.pillars || [];
  const tools = grouped.studio_tools || [];
  const headerNav = grouped.header_nav || [];
  const footerNav = grouped.footer_nav || [];
  const castRoles = grouped.join_cast_roles || [];
  const languages = grouped.waitlist_languages || [];
  const interests = grouped.waitlist_interests || [];

  const languageOptions = languages.length ? languages : [{ id: 'en', title: 'English', link_url: 'English' }];
  const interestOptions = interests.length ? interests : [{ id: 'creator', title: 'Creator / Performer', link_url: 'Creator / Performer' }];

  const t = (value) => translateLanding(value, pageLanguage);

  const fr = pageLanguage === 'fr';
  const participation = !property && joinCast && campaignRows(byKey,pageLanguage);
  const showParticipation = participation && participation[0]?.section_key === 'participate';
  const addSubscriber = async values => {
    try {
      const {error} = await supabase.from('waitlist_subscribers').insert(values);
      if (!error) recordNavigationEvent('waitlist_success');
      return error;
    } catch { return {code:'NETWORK'}; }
  };
  const requestInvitation = async values => {
    const error = await addSubscriber(values);
    if (!error) return {ok:true,text:fr?'Merci ! Nous avons reçu votre demande. Si vous faites partie du prochain groupe, vous recevrez une invitation par courriel.':'Thank you! We received your request. If selected for the next group, you’ll receive an invitation by email.'};
    if (error.code==='23505') return {ok:false,text:fr?'Cette adresse figure déjà sur la liste. Votre inscription initiale est conservée.':'This email is already on the list. Your original registration is unchanged.'};
    return {ok:false,text:fr?'Envoi impossible. Veuillez réessayer.':'Unable to submit your request. Please try again.'};
  };

  const submitWaitlist = async (e) => {
    e.preventDefault();
    setSendingWait(true);
    setWaitMessage('');
    const error = await addSubscriber({ ...waitlist, source: 'landing' });
    setSendingWait(false);
    if (error) {
      if (error.code === '23505') setWaitMessage(preRegister?.button_2_label || t('You are already on the pre-launch list.'));
      else setWaitMessage(t(preRegister?.button_2_url) || error.message || t('Unable to register right now.'));
      return;
    }
    setWaitMessage(t(preRegister?.button_1_url) || t('You are on the list. We will keep you informed.'));
    setWaitlist(v => ({ ...v, name: '', email: '' }));
  };

  const submitTeam = async (e) => {
    e.preventDefault();
    setSendingTeam(true);
    setTeamMessage('');
    const { error } = await supabase.from('team_applications').insert(team);
    setSendingTeam(false);
    if (error) {
      setTeamMessage(joinTeam?.button_2_label || error.message || t('Unable to send your application right now.'));
      return;
    }
    recordNavigationEvent('team_success');
    setTeamMessage(t(joinTeam?.button_1_url) || t('Thank you. Your application has been received.'));
    setTeam({ name: '', email: '', role_interest: '', portfolio_url: '', message: '' });
  };

  const blockOrder = [
    hero && { key: 'hero', order: hero.sort_order ?? 10 },
    pillarsSection && { key: 'pillars', order: pillarsSection.sort_order ?? 20 },
    studio && { key: 'studio', order: studio.sort_order ?? 30 },
    ...mimSections.map(({section_key:key,sort_order})=>!property && byKey[key]?.is_active && {key,order:byKey[key].sort_order ?? sort_order}),
    joinCast && { key: 'join_cast', order: joinCast.sort_order ?? 40 },
    !property && forms && { key: 'forms', order: forms.sort_order ?? 50 },
    contact && { key: 'contact', order: contact.sort_order ?? 90 },
  ].filter(Boolean).sort((a, b) => a.order - b.order);

  const renderHero = () => (
    <section key="hero" className="relative min-h-[92vh] overflow-hidden pt-16">
      <div className="absolute inset-0"><Media item={hero} /><div className="absolute inset-0 bg-[linear-gradient(90deg,#070b0d_0%,rgba(7,11,13,.93)_35%,rgba(7,11,13,.38)_70%,rgba(7,11,13,.18)_100%)]" /><div className="absolute inset-0 bg-gradient-to-t from-[#070b0d] via-transparent to-transparent" /></div>
      <div className="relative mx-auto flex min-h-[calc(92vh-64px)] max-w-[1500px] items-center px-5 py-16 md:px-8">
        <div className="max-w-3xl">
          {hero.eyebrow && <p className="mb-6 text-[10px] font-black uppercase tracking-[.32em] text-[#7ec7c1]">{hero.eyebrow}</p>}
          <h1 className="text-5xl font-black uppercase leading-[.93] tracking-[-.04em] sm:text-7xl lg:text-[92px]">{hero.title}</h1>
          {hero.subtitle && <p className="mt-6 text-lg font-bold text-white">{hero.subtitle}</p>}
          {hero.body && <p className="mt-2 max-w-xl text-base font-medium leading-7 text-white/70">{hero.body}</p>}
          <div className="mt-8 flex flex-wrap gap-3"><CTA label={hero.button_1_label} url={hero.button_1_url} primary/><CTA label={hero.button_2_label} url={hero.button_2_url}/></div>
          {heroNote?.title && <p className="mt-5 text-[10px] font-bold uppercase tracking-[.16em] text-white/45">{heroNote.title}</p>}
        </div>
      </div>
    </section>
  );

  const renderPillars = () => (
    <section key="pillars" id="vision" className="mx-auto grid max-w-[1500px] grid-cols-1 border-l border-t border-white/10 md:grid-cols-2 lg:grid-cols-4">
      {pillars.map((item, index) => {
        const isVideo = item.media_type === 'video';
        return (
          <OptionalLink key={item.id} to={item.link_url} className="group relative block min-h-[440px] overflow-hidden border-b border-r border-white/10 lg:aspect-[9/16] lg:min-h-0">
            <Media item={item} className={isVideo ? '' : 'transition duration-700 group-hover:scale-105'} />
            {!isVideo && <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black via-black/25 to-black/10" />}
            <div className={`pointer-events-none absolute inset-x-0 p-6 ${isVideo ? 'top-0 bg-gradient-to-b from-black/85 via-black/45 to-transparent' : 'bottom-0'}`}>
              <div className="text-[10px] font-black tracking-[.2em] text-[#7ec7c1]">{String(index + 1).padStart(2, '0')}</div>
              <h2 className="mt-2 text-4xl font-black uppercase">{item.title}</h2>
              {item.body && <p className="mt-2 max-w-xs text-sm font-medium leading-6 text-white/70">{item.body}</p>}
              {item.link_label && item.link_url && <span className="mt-5 inline-flex items-center gap-2 text-[10px] font-black uppercase tracking-[.16em] text-[#e0c17e]">{item.link_label}<ArrowRight size={13}/></span>}
            </div>
          </OptionalLink>
        );
      })}
    </section>
  );

  const renderStudio = () => (
    <section key="studio" id="studio" className="border-b border-white/10 bg-[#0b1114]">
      <div className="mx-auto grid max-w-[1500px] gap-8 px-5 py-20 md:px-8 lg:grid-cols-[.75fr_1.55fr]">
        <div className="lg:sticky lg:top-24 lg:self-start">
          {studio.eyebrow && <p className="text-[10px] font-black uppercase tracking-[.28em] text-[#7ec7c1]">{studio.eyebrow}</p>}
          <h2 className="mt-4 text-5xl font-black uppercase leading-[.94]">{studio.title}</h2>
          {studio.subtitle && <p className="mt-4 text-lg font-bold text-[#e0c17e]">{studio.subtitle}</p>}
          {studio.body && <p className="mt-4 max-w-md text-sm font-medium leading-7 text-white/65">{studio.body}</p>}
          <div className="mt-7"><CTA label={studio.button_1_label} url={studio.button_1_url}/></div>
        </div>
        <div className="grid gap-px bg-white/10 sm:grid-cols-2">
          {tools.map((item) => (
            <div key={item.id} className="group bg-[#080d0f]">
              <div className="aspect-video overflow-hidden"><Media item={item} className="transition duration-700 group-hover:scale-105" /></div>
              <div className="p-5"><h3 className="text-xl font-black">{item.title}</h3>{item.body && <p className="mt-2 text-sm font-medium text-white/55">{item.body}</p>}{item.media_type === 'video' && studioPreview?.title && <span className="mt-4 inline-flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-[#7ec7c1]"><Play size={12}/> {studioPreview.title}</span>}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );

  const renderJoinCast = () => (
    <section key="join_cast" className="relative overflow-hidden border-b border-white/10">
      <div className="absolute inset-0"><Media item={joinCast}/><div className="absolute inset-0 bg-black/72"/></div>
      <div className="relative mx-auto grid min-h-[560px] max-w-[1500px] items-center gap-12 px-5 py-20 md:px-8 lg:grid-cols-2">
        <div>
          {joinCast.eyebrow && <p className="text-[10px] font-black uppercase tracking-[.28em] text-[#7ec7c1]">{joinCast.eyebrow}</p>}
          <h2 className="mt-4 text-5xl font-black uppercase leading-[.95] sm:text-6xl">{joinCast.title}</h2>
          {joinCast.body && <p className="mt-5 max-w-xl text-base font-medium leading-7 text-white/70">{joinCast.body}</p>}
          <div className="mt-8 flex flex-wrap gap-3"><CTA label={joinCast.button_1_label} url={joinCast.button_1_url} primary/><CTA label={joinCast.button_2_label} url={joinCast.button_2_url}/></div>
        </div>
        <div className="grid grid-cols-2 gap-px bg-white/10">
          {castRoles.map((item, index) => {
            const Icon = ROLE_ICONS[index % ROLE_ICONS.length];
            return <div key={item.id} className="bg-black/55 p-6">{item.media_url ? <img src={item.media_url} alt="" className="h-7 w-7 object-contain"/> : <Icon className="text-[#c8a45f]" size={24}/>}<div className="mt-6 text-lg font-black uppercase">{item.title}</div>{item.body && <div className="text-xs font-bold uppercase tracking-wider text-white/45">{item.body}</div>}</div>;
          })}
        </div>
      </div>
    </section>
  );

  const renderForms = () => (
    <section key="forms" id="pre-register" className="scroll-mt-16 bg-[#f2f2ef] text-black">
      <div className={`mx-auto grid max-w-[1500px] gap-px bg-black/10 ${preRegister && joinTeam ? 'lg:grid-cols-2' : 'grid-cols-1'}`}>
        {preRegister && <div className="bg-[#f2f2ef] px-5 py-20 md:px-10">
          {preRegister.eyebrow && <p className="text-[10px] font-black uppercase tracking-[.28em] text-black/45">{preRegister.eyebrow}</p>}
          <h2 className="mt-4 max-w-lg text-5xl font-black uppercase leading-[.92]">{preRegister.title}</h2>
          {preRegister.body && <p className="mt-5 max-w-xl text-sm font-semibold leading-6 text-black/60">{preRegister.body}</p>}
          <form onSubmit={submitWaitlist} className="mt-8 grid gap-3 sm:grid-cols-2">
            <input required value={waitlist.name} onChange={e=>setWaitlist({...waitlist,name:e.target.value})} placeholder={preRegisterFields?.title || t('Your name')} className="border border-black/20 bg-white px-4 py-3 text-sm outline-none focus:border-black"/>
            <input required type="email" value={waitlist.email} onChange={e=>setWaitlist({...waitlist,email:e.target.value})} placeholder={preRegisterFields?.subtitle || t('Email')} className="border border-black/20 bg-white px-4 py-3 text-sm outline-none focus:border-black"/>
            <select value={waitlist.language} onChange={e=>setWaitlist({...waitlist,language:e.target.value})} className="border border-black/20 bg-white px-4 py-3 text-sm">{languageOptions.map(x=><option key={x.id} value={x.link_url || x.title}>{x.title}</option>)}</select>
            <select value={waitlist.interest} onChange={e=>setWaitlist({...waitlist,interest:e.target.value})} className="border border-black/20 bg-white px-4 py-3 text-sm">{interestOptions.map(x=><option key={x.id} value={x.link_url || x.title}>{x.title}</option>)}</select>
            <button disabled={sendingWait} className="sm:col-span-2 bg-[#091114] px-5 py-4 text-xs font-black uppercase tracking-[.16em] text-white disabled:opacity-50">{sendingWait ? (preRegister.subtitle || 'SENDING…') : (preRegister.button_1_label || 'PRE-REGISTER →')}</button>
            {waitMessage && <p className="sm:col-span-2 text-sm font-semibold text-black/65">{waitMessage}</p>}
          </form>
        </div>}

        {joinTeam && <div id="join-team" className="bg-[#081114] px-5 py-20 text-white md:px-10">
          {joinTeam.eyebrow && <p className="text-[10px] font-black uppercase tracking-[.28em] text-[#7ec7c1]">{joinTeam.eyebrow}</p>}
          <h2 className="mt-4 text-5xl font-black uppercase leading-[.92]">{joinTeam.title}</h2>
          {joinTeam.body && <p className="mt-5 max-w-xl text-sm font-medium leading-6 text-white/60">{joinTeam.body}</p>}
          <form onSubmit={submitTeam} className="mt-8 grid gap-3 sm:grid-cols-2">
            <input required value={team.name} onChange={e=>setTeam({...team,name:e.target.value})} placeholder={joinTeamFields?.title || t('Your name')} className="border border-white/20 bg-white/5 px-4 py-3 text-sm text-white outline-none focus:border-white/60"/>
            <input required type="email" value={team.email} onChange={e=>setTeam({...team,email:e.target.value})} placeholder={joinTeamFields?.subtitle || t('Email')} className="border border-white/20 bg-white/5 px-4 py-3 text-sm text-white outline-none focus:border-white/60"/>
            <input value={team.role_interest} onChange={e=>setTeam({...team,role_interest:e.target.value})} placeholder={joinTeamFields?.body || t('Role / specialty')} className="border border-white/20 bg-white/5 px-4 py-3 text-sm text-white outline-none focus:border-white/60"/>
            <input value={team.portfolio_url} onChange={e=>setTeam({...team,portfolio_url:e.target.value})} placeholder={joinTeamFields?.button_1_label || t('Portfolio / website')} className="border border-white/20 bg-white/5 px-4 py-3 text-sm text-white outline-none focus:border-white/60"/>
            <textarea value={team.message} onChange={e=>setTeam({...team,message:e.target.value})} placeholder={joinTeamFields?.button_2_label || t('Tell us what you would like to bring to Sckript')} rows="4" className="sm:col-span-2 border border-white/20 bg-white/5 px-4 py-3 text-sm text-white outline-none focus:border-white/60"/>
            <button disabled={sendingTeam} className="sm:col-span-2 border border-[#c8a45f] bg-[#c8a45f] px-5 py-4 text-xs font-black uppercase tracking-[.16em] text-black disabled:opacity-50">{sendingTeam ? (joinTeam.subtitle || 'SENDING…') : (joinTeam.button_1_label || 'SEND APPLICATION →')}</button>
            {teamMessage && <p className="sm:col-span-2 text-sm font-semibold text-white/65">{teamMessage}</p>}
          </form>
        </div>}
      </div>
    </section>
  );

  const renderBlock = (key) => {
    if (key === 'hero') return renderHero();
    if (key === 'pillars') return renderPillars();
    if (key === 'studio') return renderStudio();
    if (mimSections.some(row=>row.section_key===key)) {
      const item=byKey[key];
      const media=mimLandingMedia(item,pageLanguage);
      return <section key={key} id={key} className="scroll-mt-16 border-b border-white/10 bg-[#0b1114]">
        <div className={'mx-auto grid max-w-[1500px] items-center gap-9 px-5 py-14 md:px-8 lg:py-20 '+(media?'lg:grid-cols-2':'')}>
          <div className="max-w-3xl">
            {item.eyebrow && <p className="text-xs font-black uppercase tracking-[.25em] text-[#7ec7c1]">{item.eyebrow}</p>}
            <h2 className="mt-4 break-words text-3xl font-black uppercase leading-tight md:text-5xl">{item.title}</h2>
            {item.subtitle && <p className="mt-4 text-lg font-bold text-[#e0c17e]">{item.subtitle}</p>}
            {item.body && <p className="mt-4 whitespace-pre-line leading-7 text-white/75">{item.body}</p>}
            <div className="mt-6 flex flex-wrap gap-3">{[1,2].map(i=>{
              const url=item['button_'+i+'_url'];
              if(url==='#pre-register' && (!forms || !preRegister))return null;
              return <CTA key={i} url={url} label={item['button_'+i+'_label']}/>;
            })}</div>
          </div>
          {media && <div className={'aspect-video overflow-hidden '+(key==='microcommunities'?'lg:order-first':'')}><Media item={media}/></div>}
        </div>
      </section>;
    }
    if (key === 'join_cast') return <React.Fragment key={key}>
      {renderJoinCast()}
      {showParticipation && <Participation rows={participation} fr={fr} canJoin={Boolean(forms && preRegister)} submit={requestInvitation}/>}
    </React.Fragment>;
    if (key === 'forms') return renderForms();
    if (key === 'contact') return <PropertyContact key={propertyKey} propertyKey={propertyKey} contact={contact} t={t}/>;
    return null;
  };

  return (
    <div lang={pageLanguage} data-property-landing={property?.key} style={theme ? {'--property-bg':theme.background,'--property-accent':theme.accent,'--property-highlight':theme.highlight} : undefined} className="min-h-screen bg-[#070b0d] text-white selection:bg-[#c8a45f]/35">
      {header && <header data-campaign={showParticipation || undefined} className="fixed inset-x-0 top-0 z-50 border-b border-white/10 bg-[#070b0d]/90 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1500px] items-center justify-between px-5 md:px-8">
          <a href="#top" className="text-lg font-black tracking-[.18em]">{theme?.logo ? <img src={theme.logo} alt={header.title} className="max-h-12 max-w-[180px] object-contain"/> : header.title}</a>
          <nav className="hidden items-center gap-3 text-[10px] font-bold uppercase tracking-wide text-white/70 md:flex xl:gap-7 xl:text-[11px] xl:tracking-[.16em]">
            {headerNav.map(item=><SmartLink key={item.id} to={item.link_url} className="hover:text-white">{item.title}</SmartLink>)}
            {showParticipation && !headerNav.some(i=>i.link_url==='#participate') && <a href="#participate" className="text-[#8ddbd0]">{fr?'Participer':'Participate'}</a>}
            {contact && !headerNav.some(i=>i.link_url==='#contact') && <SmartLink to="#contact" className="hover:text-white">{t('Contact')}</SmartLink>}
            <SmartLink to={header.button_1_url} className="border border-[#c8a45f]/70 px-3 py-2 text-[#e0c17e]">{header.button_1_label}</SmartLink>
          </nav>
           {showParticipation && <a className="mx-auto px-1 py-2 text-xs font-bold text-[#8ddbd0] md:hidden" href="#participate">{fr?'Participer':'Participate'}</a>}
          <div role="group" aria-label="Language / Langue"  className="ml-auto mr-3 flex shrink-0 gap-1 text-[11px] font-bold md:ml-4 md:mr-0">
            <button type="button" aria-pressed={pageLanguage === 'fr'} onClick={() => selectPageLanguage('fr')} className={`px-2 py-2 ${pageLanguage === 'fr' ? 'border border-white/70 text-white' : 'text-white/55 hover:text-white'}`}>FR</button>
            <button type="button" aria-pressed={pageLanguage === 'en'} onClick={() => selectPageLanguage('en')} className={`px-2 py-2 ${pageLanguage === 'en' ? 'border border-white/70 text-white' : 'text-white/55 hover:text-white'}`}>EN</button>
          </div>
          <SmartLink to={header.button_2_url || header.button_1_url} className="border border-[#c8a45f]/70 px-3 py-2 text-[10px] font-black uppercase tracking-widest text-[#e0c17e] md:hidden">{header.button_2_label || header.button_1_label}</SmartLink>
        </div>
      </header>}

      <main id="top">{blockOrder.map(block => renderBlock(block.key))}</main>

      {footer && <footer className="border-t border-white/10 bg-[#050809]">
        <div className="mx-auto flex max-w-[1500px] flex-col gap-6 px-5 py-10 md:flex-row md:items-end md:justify-between md:px-8">
          <div><div className="text-lg font-black tracking-[.18em]">{footer.title}</div>{footer.body && <p className="mt-2 text-[10px] font-bold uppercase tracking-[.18em] text-white/35">{footer.body}</p>}</div>
          <div className="flex flex-wrap gap-5 text-[10px] font-black uppercase tracking-wider text-white/50">{footerNav.map(item=><SmartLink key={item.id} to={item.link_url}>{item.title}</SmartLink>)}{contact && !footerNav.some(i=>i.link_url==='#contact') && <SmartLink to="#contact">{t('Contact')}</SmartLink>}</div>
        </div>
      </footer>}
    </div>
  );
}