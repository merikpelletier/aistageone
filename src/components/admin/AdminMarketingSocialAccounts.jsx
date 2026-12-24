import LinkedInAccounts from './LinkedInAccounts';
import {getPlatformLanguage} from '@/lib/translationDictionary';
import {useAuth} from '@/lib/AuthContext';
import React,{useState,useEffect,useRef} from 'react';
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {supabase} from '@/api/base44Client';
const instagramOrigin='https://sckript.com';
const providers=[['meta','Facebook / Instagram'],['youtube','YouTube']];
export default function AdminMarketingSocialAccounts({t}){
 const [selectedBrand,setBrand]=useState(null),[provider,setProvider]=useState('meta'),[client,setClient]=useState(''),[secret,setSecret]=useState('');
 const {user}=useAuth();
 const [showLinkedIn,setShowLinkedIn]=useState(false);
 const owner=user?.id==='fd3ceec1-0d99-4d7e-9793-284e342efe90';
 const brand=selectedBrand||(owner?'sckript':'aistage');
 const facebook=brand==='sckript';
 const linkedin=owner&&facebook&&showLinkedIn;
 const callbackOrigin=facebook?instagramOrigin:'https://aistage.one';
 const callback=callbackOrigin+'/marketing-oauth-callback.html';
 const appId='1834741341142178';
 const token=useRef(null);
 const [igConfig,setIgConfig]=useState('1726402129150645');
 const igAttempt=useRef(null);
 const [igError,setIgError]=useState('');
 const validConfig=/^\d{5,30}$/.test(igConfig)&&igConfig!==appId&&igConfig!=='115310049841736';
 const [waiting,setWaiting]=useState(false);
 const [connected,setConnected]=useState('');
 const label=(en,fr)=>getPlatformLanguage()==='fr'&&t(en)===en?fr:t(en);
 const issues={
   selection:label('Select only the professional Sckript Instagram account in Meta.','Sélectionne uniquement le compte Instagram professionnel de Sckript dans Meta.'),
   permissions:label('Allow Instagram profile and publishing access.','Autorise l’accès au profil Instagram et à la publication.'),
   app:label('Check the Meta configuration for Sckript.','Vérifie la configuration Meta de Sckript.')
 };
 const qc=useQueryClient();
 const configs=useQuery({queryKey:['marketing-social-config'],queryFn:async()=>{const {data,error}=await supabase.rpc('marketing_social_list_config');if(error)throw error;return data;}});
 const current=configs.data?.find(x=>x.brand===brand&&x.provider===provider);
 const save=useMutation({mutationFn:async()=>{const {error}=await supabase.rpc('marketing_social_save_config',{p_brand:brand,p_provider:provider,p_client_id:client.trim(),p_secret:secret});if(error)throw Error(t('Unable to save configuration'));},onSuccess:()=>{setSecret('');setClient('');qc.invalidateQueries({queryKey:['marketing-social-config']});}});
 const [busy,setBusy]=useState(false),[problem,setProblem]=useState('');
 const popup=useRef(null);
 const invoke=async(action,extra={})=>{const {data,error}=await supabase.functions.invoke('marketing-social-oauth',{body:{action,brand,provider,...extra}});if(error||data?.error)throw Error('oauth');return data;};
 const accounts=useQuery({queryKey:['marketing-social-accounts',brand,provider],queryFn:()=>invoke('list'),enabled:!!current});
 const run=async(action,extra={})=>{setBusy(true);setProblem('');try{
   const data=await invoke(action,extra);
   if(data.issue){(facebook&&action==='finish'?setIgError:setProblem)(issues[data.issue]||t('Social authorization failed'));return;}
   if(facebook&&action==='finish'){
     if(!data.instagram)throw Error('missing_profile');
     setConnected(data.instagram);
   }
   if(action==='disconnect')setConnected('');
   await accounts.refetch();
 }catch{
   if(facebook&&action==='finish')setIgError(label('Authorization returned, but Sckript could not finish connecting Instagram.','Autorisation reçue, mais Sckript n’a pas pu terminer la connexion Instagram.'));
   else setProblem(t('Social authorization failed'));
 }finally{setBusy(false);}};
 useEffect(()=>{const listener=e=>{if(facebook||!popup.current||e.origin!==callbackOrigin||e.source!==popup.current||e.data?.type!=='marketing-oauth-result')return;popup.current=null;setWaiting(false);if(e.data.error||!e.data.code){setBusy(false);setProblem(t('Social authorization canceled'));return;}run('finish',{code:e.data.code,state:e.data.state});};window.addEventListener('message',listener);return()=>window.removeEventListener('message',listener);},[brand,provider,t,callbackOrigin]);
 useEffect(()=>()=>igAttempt.current?.dispose(),[]);
 const connectInstagram=async()=>{
   if(!owner||!facebook||!validConfig||busy||igAttempt.current)return;
   setIgError('');setProblem('');setConnected('');
   const w=window.open('about:blank','_blank','width=650,height=780');
   if(!w){setIgError(t('Allow popups to authorize'));return;}
   setBusy(true);
   let channel,timer,state;
   const dispose=()=>{
     clearTimeout(timer);
     window.removeEventListener('message',receive);
     channel?.close();
     igAttempt.current=null;
     try{w.close();}catch{}
   };
   const stop=message=>{
     if(igAttempt.current?.dispose!==dispose)return;
     dispose();setWaiting(false);setBusy(false);setIgError(message);
   };
   const complete=data=>{
     if(!state||data?.type!=='marketing-oauth-result'||data.state!==state||igAttempt.current?.dispose!==dispose)return;
     if(data.error||!data.code){stop(t('Social authorization canceled'));return;}
     dispose();setWaiting(false);
     run('finish',{state,code:data.code});
   };
   function receive(e){
     if(e.origin===instagramOrigin&&e.source===w)complete(e.data);
   }
   igAttempt.current={dispose,stop};
   try{
     const r=await invoke('start',{configId:igConfig});
     if(igAttempt.current?.dispose!==dispose)return;
     const url=new URL(r.url);
     state=url.searchParams.get('state');
     if(!state||url.origin!=='https://www.facebook.com'||url.searchParams.get('redirect_uri')!==callback)throw Error('invalid_start');
     window.addEventListener('message',receive);
     if(window.location.origin===instagramOrigin&&window.BroadcastChannel){
       try{
         channel=new BroadcastChannel('sckript-instagram-'+state);
         channel.onmessage=e=>complete(e.data);
       }catch{/* Window messaging remains available. */}
     }
     timer=setTimeout(()=>stop(label('No Instagram response received. Start again.','Aucune réponse reçue pour Instagram. Relance la connexion.')),600000);
     if(w.closed)throw Error('closed');
     w.location.href=url.href;
     setWaiting(true);
   }catch{stop(label('Sckript could not open Instagram authorization.','Sckript n’a pas pu ouvrir la fenêtre d’autorisation Instagram.'));}
 };
 const authorize=async()=>{const w=window.open('about:blank','marketing-oauth','width=650,height=780');if(!w){setProblem(t('Allow popups to authorize'));return;}popup.current=w;setBusy(true);setConnected('');setProblem('');try{
   const r=await invoke('start');
   if(w.closed)throw Error('closed');
   w.location.href=r.url;
 }catch{w.close();popup.current=null;setWaiting(false);setBusy(false);setProblem(t('Social authorization failed'));}};
 const connectFacebook=async e=>{
   e.preventDefault();
   const userToken=token.current.value.trim();
   if(!owner||!facebook||busy||!userToken)return;
   setBusy(true);setProblem('');
   try{
     if(secret.trim()){
       const {error}=await supabase.rpc('marketing_social_save_config',{p_brand:'sckript',p_provider:'meta',p_client_id:appId,p_secret:secret.trim()});
       if(error)throw Error('configuration');
       setSecret('');await configs.refetch();
     }
     const data=await invoke('connectFacebook',{userToken});
     if(!data.accounts?.some(a=>a.network==='facebook'&&a.account_id==='115310049841736'))throw Error('connection');
     qc.setQueryData(['marketing-social-accounts','sckript','meta'],data);
   }catch{setProblem(t('Facebook connection failed. Check the app secret, user token and Page permissions.'));}
   finally{if(token.current)token.current.value='';setBusy(false);}
 };
 const select=(fn,v)=>{setShowLinkedIn(false);if(v==='sckript')setProvider('meta');setIgError('');setConnected('');setProblem('');fn(v);setClient('');setSecret('');save.reset();};
 const field='w-full border border-white/20 bg-neutral-950 px-3 py-2 text-sm text-white';
 return <section className="min-w-0 space-y-4" data-marketing-social-accounts>
 <div className="flex flex-wrap items-center gap-3">
   <h2 className="text-lg font-medium">{t('Social Accounts')}</h2>
   {owner&&<button type="button" aria-expanded={linkedin} aria-controls="sckript-linkedin" disabled={busy||save.isPending}
     className="inline-flex items-center gap-2 border border-white/40 px-3 py-2 text-sm font-semibold disabled:opacity-50"
     onClick={()=>{if(!facebook)select(setBrand,'sckript');setShowLinkedIn(!linkedin);}}>
     <span aria-hidden="true" className="rounded-sm bg-[#0a66c2] text-white px-1 font-bold">in</span>
     LinkedIn · Sckript <span aria-hidden="true">{linkedin?'−':'+'}</span>
   </button>}
 </div>
 <div className="flex flex-wrap gap-2">{(owner?['sckript','aistage','leplateau']:['aistage','leplateau']).map(b=><button key={b} disabled={save.isPending||busy} className={'px-3 py-2 text-sm border '+(brand===b?'bg-white text-black':'border-white/20')} onClick={()=>select(setBrand,b)}>{b==='sckript'?'Sckript':b==='aistage'?'AISTAGE.ONE':'LEPLATEAU.AI'}</button>)}</div>
 <div className="flex gap-2">{!facebook&&providers.map(([p,label])=><button key={p} disabled={save.isPending||busy} className={'px-3 py-2 text-sm border '+(provider===p?'bg-white text-black':'border-white/20')} onClick={()=>select(setProvider,p)}>{label}</button>)}</div>
 {facebook&&owner&&<div id="sckript-linkedin" hidden={!linkedin}><LinkedInAccounts configs={configs} label={label} t={t}/></div>}
 <div hidden={linkedin}><div className="space-y-4">
 {configs.isError?<p role="alert">{t('Unable to load configuration')}</p>:<p className="text-xs text-white/70">{t(configs.isPending?'Loading':current?'Configuration saved':'Not configured')}</p>}
 {facebook&&owner&&<section className="border border-white/15 p-4 space-y-3">
   <h3>Instagram · Sckript</h3>
   <p className="text-sm text-white/75">{issues.selection}</p>
   <label className="block text-sm">{label('Unified Login configuration ID','Identifiant de configuration Unified Login')}
    <input inputMode="numeric" autoComplete="off" disabled={busy} maxLength={30} className={field} value={igConfig} onChange={e=>setIgConfig(e.target.value.trim())}/>
   </label>
   <div className="flex flex-wrap gap-2">
    <button type="button" disabled={!current||busy||!validConfig} onClick={connectInstagram} className="bg-white text-black px-3 py-2 text-sm disabled:opacity-50">{label('Connect Instagram','Connecter Instagram')}</button>
    {waiting&&<button type="button" className="border border-white/25 px-3" onClick={()=>igAttempt.current?.stop('')}>{t('Cancel')}</button>}
   </div>
   {waiting&&<p role="status">{label('Waiting for Instagram authorization. If the window closed, cancel and start again.','En attente de l’autorisation Instagram. Si la fenêtre est fermée, clique sur Annuler puis relance la connexion.')}</p>}
   {!validConfig&&<p role="alert">{label('Enter the Unified Login configuration ID.','Entre l’identifiant de configuration Unified Login.')}</p>}
   {igError&&<p role="alert" className="text-red-300 text-sm">{igError}</p>}
   <div className="text-xs break-all">{t('Authorized redirect URI')}<br/><code>{callback}</code> <button type="button" className="border border-white/20 px-2 py-1" onClick={()=>navigator.clipboard.writeText(callback)}>{t('Copy')}</button></div>
   {connected&&<p role="status" className="text-emerald-200">{label('Instagram connected','Instagram connecté')} · {connected}</p>}
 </section>}
 {facebook?<form key="sckript" onSubmit={connectFacebook} className="border border-white/15 p-4 space-y-3">
   <p>Facebook · Sckript · 115310049841736</p>
   <p className="text-xs">App ID · {appId}</p>
   <label className="block text-sm">App Secret<input type="password" required={!current} disabled={busy} placeholder={current?'••••••••':''} autoComplete="new-password" maxLength={4096} className={field} value={secret} onChange={e=>setSecret(e.target.value)}/></label>
   <label className="block text-sm">{t('Facebook user access token')}<input ref={token} type="password" required disabled={busy} autoComplete="off" maxLength={8192} className={field}/></label>
   <button disabled={busy||configs.isPending} className="bg-white text-black px-3 py-2 text-sm disabled:opacity-50">{t(busy?'Loading':'Connect Facebook')}</button>
 </form>:<>
 <form className="border border-white/15 p-4 space-y-3" onSubmit={e=>{e.preventDefault();if(client.trim()&&secret&&!save.isPending&&!busy)save.mutate();}}>
 <label className="block text-xs space-y-1">{provider==='meta'?'App ID':'OAuth Client ID'}<input autoComplete="off" required maxLength={512} className={field} value={client} placeholder={current?.client_id||''} onChange={e=>setClient(e.target.value)}/></label>
 <label className="block text-xs space-y-1">{provider==='meta'?'App Secret':'OAuth Client Secret'}<input type="password" autoComplete="new-password" required maxLength={4096} className={field} value={secret} onChange={e=>setSecret(e.target.value)}/></label>
 <button disabled={!client.trim()||!secret||save.isPending||busy} className="bg-white text-black px-3 py-2 text-sm disabled:opacity-50">{t('Save configuration')}</button>
 {save.isError&&<p role="alert" className="text-red-300 text-xs">{t('Unable to save configuration')}</p>}
 </form>
 <div className="border border-white/15 p-3 space-y-2"><p className="text-xs text-white/70">{t('Authorized redirect URI')}</p><code className="text-xs break-all">{callback}</code><button type="button" className="border border-white/20 px-2 py-1 text-xs ml-2" onClick={()=>navigator.clipboard.writeText(callback)}>{t('Copy')}</button></div>
 <div className="flex flex-wrap gap-2"><button disabled={!current||busy||save.isPending} className="bg-white text-black px-3 py-2 text-sm disabled:opacity-50" onClick={authorize}>{t('Authorize account')}</button>{busy&&<button className="border border-white/20 px-3 py-2 text-sm" onClick={()=>{if(popup.current){popup.current.close();popup.current=null;setBusy(false);}}}>{t('Cancel')}</button>}</div>
 </>}
 {problem&&<p role="alert" className="text-red-300 text-sm">{problem}</p>}
 {accounts.isError&&<p role="alert" className="text-red-300">{t('Unable to load configuration')}</p>}
 {(accounts.data?.accounts||[]).map(a=><article key={a.network+':'+a.account_id} className="border border-white/15 p-3 flex flex-wrap items-center justify-between gap-2"><div><div className="font-medium">{a.account_name}</div><div className="text-xs text-white/70">{a.network} · {a.account_id}</div><div className="text-xs text-white/60">{t('Last verification')}: {new Date(a.verified_at).toLocaleString()}</div><div className="text-xs text-white/60">{t('Expiration')}: {a.expires_at?new Date(a.expires_at).toLocaleString():'—'}</div><div className="text-xs break-all text-white/60">{t('Permissions')}: {a.scopes||'—'}</div></div><div className="flex gap-2"><button disabled={busy} className="border border-white/20 px-2 py-1 text-xs" onClick={()=>run('verify',{network:a.network,account_id:a.account_id})}>{t('Verify connection')}</button><button disabled={busy} className="border border-white/20 px-2 py-1 text-xs" onClick={()=>{if(window.confirm(t('Disconnect this social account locally?')))run('disconnect',{network:a.network,account_id:a.account_id});}}>{t('Disconnect')}</button></div></article>)}
 <p className="text-xs text-white/60">{t('No social publication is performed by this module.')}</p>
 <a className="text-sm underline" target="_blank" rel="noreferrer" href={provider==='meta'?'https://developers.facebook.com/apps/':'https://console.cloud.google.com/apis/credentials'}>{t('Open developer console')}</a>
 </div></div>
 </section>;
}
