import React,{useState,useRef,useEffect} from 'react';
import {useQuery} from '@tanstack/react-query';
import {supabase} from '@/api/base44Client';

const origin='https://sckript.com';
const redirect=origin+'/marketing-oauth-callback.html';
const field='block w-full min-w-0 mt-1 bg-neutral-950 text-white border border-white/25 px-3 py-2';
const button='px-3 py-2 border border-white/30 disabled:opacity-50';
const primary=button+' bg-white text-black font-medium';

export default function LinkedInAccounts({configs,label,t}){
 return <section className="border border-white/20 p-4 text-sm">
  <h3 className="text-base font-medium">LinkedIn · {label('Personal profile and Sckript Page','Profil personnel et page Sckript')}</h3>
  {configs.isError&&<p role="alert" className="text-red-300">{t('Unable to load configuration')}</p>}
  <div className="mt-4 space-y-3">
   <a className="underline" href="https://www.linkedin.com/developers/apps" target="_blank" rel="noreferrer">{label('Open LinkedIn Developers','Ouvrir LinkedIn Developers')}</a>
   <p>{label('Use a separate LinkedIn app for each connection. Under Auth, register this redirect URL in both apps.','Utilise une application LinkedIn distincte pour chaque connexion. Dans Auth, enregistre cette adresse de redirection dans les deux applications.')}</p>
   <div className="flex items-center flex-wrap gap-2"><code className="break-all">{redirect}</code><button type="button" className={button} onClick={()=>navigator.clipboard.writeText(redirect)}>{t('Copy')}</button></div>
   {['linkedin_profile','linkedin_page'].map(provider=><LinkedInAccount key={provider} {...{provider,configs,label,t}}/>)}
   <p>{t('No social publication is performed by this module.')}</p>
  </div>
 </section>;
}

function LinkedInAccount({provider,configs,label,t}){
 const page=provider==='linkedin_page';
 const config=configs.data?.find(c=>c.brand==='sckript'&&c.provider===provider);
 const [busy,setBusy]=useState(false),[waiting,setWaiting]=useState(false);
 const [msg,setMsg]=useState(''),[error,setError]=useState(''),[pageUrl,setPageUrl]=useState('');
 const attempt=useRef(null);
 const issues={
   admin:label('LinkedIn did not confirm administrator access to this Page.','LinkedIn n’a pas confirmé ton accès administrateur à cette page.'),
   page:label('Check the LinkedIn company Page URL.','Vérifie le lien de la page d’entreprise LinkedIn.'),
   permission:label('Check product access in LinkedIn Developers.','Vérifie les accès dans Products sur LinkedIn Developers.'),
   expired:label('Authorization expired. Reconnect.','Autorisation expirée. Reconnecte le compte.'),
   state:label('Session expired. Start again.','Session expirée. Relance la connexion.'),
   mismatch:label('This is a different account. The saved connection was kept.','Ce compte est différent. La connexion existante a été conservée.'),
   storage:label('Unable to save the connection.','Impossible d’enregistrer la connexion.'),
   provider:label('Check the LinkedIn app credentials, product and redirect URL.','Vérifie les identifiants, le produit et l’adresse de redirection de l’application LinkedIn.'),
   denied:label('Authorization refused. Check the requested product under Products.','Autorisation refusée. Vérifie le produit demandé dans Products.'),
   popup:t('Allow popups to authorize')
 };
 const invoke=async(action,extra={})=>{
   const {data,error}=await supabase.functions.invoke('marketing-linkedin-oauth',{body:{provider,action,...extra}});
   if(error||!data||data.issue)throw Error(data?.issue||'provider');
   return data;
 };
 const account=useQuery({queryKey:['sckript-linkedin',provider],queryFn:()=>invoke('list'),enabled:!!config,retry:false});
 const row=account.data?.account;
 useEffect(()=>()=>attempt.current?.dispose(),[]);
 const reset=()=>{setMsg('');setError('');setBusy(true);};
 const fail=e=>{setError(issues[e.message]||issues.provider);setBusy(false);};
 async function save(e){
   e.preventDefault();
   const form=e.currentTarget;
   reset();
   try{
     const {error}=await supabase.rpc('marketing_social_save_config',{p_brand:'sckript',p_provider:provider,p_client_id:form.elements.client.value.trim(),p_secret:form.elements.secret.value.trim()});
     if(error)throw Error('storage');
     form.reset();await configs.refetch();setMsg(t('Configuration saved'));
   }catch{setError(t('Unable to save configuration'));}
   finally{form.elements.secret.value='';setBusy(false);}
 }
 async function run(action,extra){
   reset();
   try{
     await invoke(action,extra);
     await account.refetch();
     setMsg(action==='disconnect'?label('Disconnected','Déconnecté'):action==='verify'?label('Connection verified','Connexion vérifiée'):label('LinkedIn connected','LinkedIn connecté'));
     setBusy(false);
   }catch(e){fail(e);}
 }
 async function authorize(){
   if(busy||attempt.current)return;
   reset();
   const popup=window.open('about:blank','_blank','width=690,height=790');
   if(!popup){fail(Error('popup'));return;}
   let state,timer,channel;
   function dispose(){
     window.removeEventListener('message',receive);
     clearTimeout(timer);channel?.close();attempt.current=null;
     try{popup.close();}catch{}
   }
   function cancel(reason){
     if(attempt.current?.dispose!==dispose)return;
     dispose();setWaiting(false);setBusy(false);
     if(reason)fail(Error(reason));
   }
   function finish(data){
     if(attempt.current?.dispose!==dispose||!state||data?.type!=='marketing-oauth-result'||data.state!==state)return;
     if(!data.code||data.error){cancel('denied');return;}
     dispose();setWaiting(false);run('finish',{state,code:data.code});
   }
   function receive(e){if(e.source===popup&&e.origin===origin)finish(e.data);}
   attempt.current={dispose,cancel};
   try{
     const result=await invoke('start',{pageUrl});
     if(attempt.current?.dispose!==dispose)return;
     const url=new URL(result.url);
     state=url.searchParams.get('state');
     if(!state||url.origin!=='https://www.linkedin.com'||url.searchParams.get('redirect_uri')!==redirect)throw Error('provider');
     window.addEventListener('message',receive);
     if(window.location.origin===origin&&window.BroadcastChannel){
       try{
         // Existing shared callback uses this channel prefix for same-origin returns.
         channel=new BroadcastChannel('sckript-instagram-'+state);
         channel.onmessage=e=>finish(e.data);
       }catch{/* Opener messaging remains available. */}
     }
     timer=setTimeout(()=>cancel('state'),600000);
     popup.location.href=url.href;setWaiting(true);
   }catch(e){cancel(e.message);}
 }
 return <section className="space-y-3 pt-3 border-t border-white/20">
   <h3 className="font-semibold">{page?label('Company Page · Sckript','Page d’entreprise · Sckript'):label('Personal profile','Profil personnel')}</h3>
   <p className="text-white/80">{page?label('Request Community Management API on a new app. LinkedIn must approve Page administration access (rw_organization_admin).','Demande Community Management API sur une nouvelle application. LinkedIn doit approuver l’accès de gestion des pages (rw_organization_admin).'):row&&!row.publishing?label('Reconnect to allow posting (w_member_social).','Reconnecte le profil pour autoriser la publication (w_member_social).'):label('Share on LinkedIn and OpenID Connect · Personal posts require confirmation.','Share on LinkedIn et OpenID Connect · Chaque publication personnelle nécessite une confirmation.')}</p>
   <details key={config?.updated_at||'new'} open={!config}>
    <summary className="cursor-pointer">{config?'Client ID · '+config.client_id:label('Configure LinkedIn','Configurer LinkedIn')}</summary>
    <form className="flex flex-wrap gap-3 items-end mt-2" onSubmit={save}>
     <label className="flex-1 min-w-40">Client ID<input className={field} name="client" required defaultValue={config?.client_id||''} disabled={busy} autoComplete="off"/></label>
     <label className="flex-1 min-w-40">Client Secret<input className={field} type="password" name="secret" disabled={busy} required autoComplete="new-password"/></label>
     <button disabled={busy||configs.isPending} className={button}>{t('Save configuration')}</button>
    </form>
   </details>
   {row&&<p className="break-words">{row.name} · {row.id} · {t('Expiration')} {new Date(row.expires).toLocaleDateString()}</p>}
   {page&&!row&&<label className="block">{label('LinkedIn company Page URL','Adresse de la page LinkedIn de Sckript')}<input className={field} value={pageUrl} onChange={e=>setPageUrl(e.target.value.trim())} disabled={busy} placeholder="https://www.linkedin.com/company/…"/></label>}
   <div className="flex flex-wrap gap-2">
    <button type="button" className={primary} disabled={busy||!config||(page&&!row&&!pageUrl)} onClick={authorize}>{page?label('Connect Page','Connecter la page'):row?label('Reconnect profile','Reconnecter le profil'):label('Connect profile','Connecter le profil')}</button>
    {waiting&&<button type="button" className={button} onClick={()=>attempt.current?.cancel()}>{t('Cancel')}</button>}
    {row&&<><button type="button" className={button} disabled={busy} onClick={()=>run('verify')}>{t('Verify connection')}</button>
     <button type="button" className={button} disabled={busy} onClick={()=>{if(window.confirm(t('Disconnect this social account locally?')))run('disconnect');}}>{t('Disconnect')}</button></>}
   </div>
   {msg&&<p role="status" className="text-emerald-200">{msg}</p>}
   {(error||account.isError)&&<p role="alert" className="text-red-300">{error||t('Unable to load configuration')}</p>}
 </section>;
}
