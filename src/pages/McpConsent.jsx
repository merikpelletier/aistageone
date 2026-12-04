import React, { useEffect, useState } from 'react';
import { supabase } from '@/api/base44Client';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { getPlatformLanguage } from '@/lib/translationDictionary';

const clientId=import.meta.env.VITE_AISTAGE_MCP_OAUTH_CLIENT_ID;
const redirectUri=import.meta.env.VITE_AISTAGE_MCP_REDIRECT_URI;
function trustedRedirect(value){
  if(!redirectUri||!value)return false;
  try{
    const actual=new URL(value), expected=new URL(redirectUri);
    return expected.protocol==='https:'&&expected.hostname==='chatgpt.com'&&actual.origin===expected.origin&&actual.pathname===expected.pathname&&!actual.username&&!actual.password&&!actual.hash;
  }catch{return false;}
}
export default function McpConsent(){
  const t=useStudioTranslation();
  const fr=getPlatformLanguage()==='fr';
  const tr=(key,en,frText)=>t(key,fr?frText:en);
  const authorizationId=new URLSearchParams(window.location.search).get('authorization_id');
  const [details,setDetails]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(true);
  useEffect(()=>{
    let current=true;
    async function load(){
      try{
        if(!clientId||!redirectUri||!authorizationId)throw new Error('Configuration unavailable');
        const verified=await supabase.auth.getUser();
        if(verified.error||verified.data?.user?.app_metadata?.role!=='admin'||verified.data?.user?.is_anonymous)throw new Error('Administrator permission required');
        const {data,error}=await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
        if(error)throw error;
        const actualClient=data?.client?.id||data?.client_id;
        if(actualClient!==clientId||!trustedRedirect(data?.redirect_uri))throw new Error('Unrecognized authorization request');
        if(current)setDetails(data);
      }catch{if(current)setError(tr('mcp.consent.error','Authorization request is unavailable or untrusted.','La demande d’autorisation est indisponible ou non reconnue.'));}
      finally{if(current)setBusy(false);}
    }
    load();
    return ()=>{current=false;};
  },[authorizationId]);
  async function decide(approve){
    setBusy(true);setError('');
    try{
      const verified=await supabase.auth.getUser();
      if(verified.error||verified.data?.user?.app_metadata?.role!=='admin'||verified.data?.user?.is_anonymous)throw new Error('Administrator permission required');
      const result=approve?await supabase.auth.oauth.approveAuthorization(authorizationId,{skipBrowserRedirect:true}):await supabase.auth.oauth.denyAuthorization(authorizationId,{skipBrowserRedirect:true});
      if(result.error||!trustedRedirect(result.data?.redirect_url))throw new Error('Invalid callback');
      window.location.assign(result.data.redirect_url);
    }catch{setError(tr('mcp.consent.failed','Unable to complete authorization.','Impossible de terminer l’autorisation.'));setBusy(false);}
  }
  return <main className="min-h-screen bg-[#05090b] text-white flex items-center justify-center p-6">
    <section className="w-full max-w-lg border border-white/15 bg-[#0a1114] p-7">
      <p className="text-xs tracking-widest font-bold text-[#c8a45f]">AI STAGE ONE</p>
      <h1 className="mt-3 text-2xl font-black">{tr('mcp.consent.title','Connect ChatGPT','Connecter ChatGPT')}</h1>
      <p className="mt-4 text-sm leading-6 text-white/70">{tr('mcp.consent.description','Authorize ChatGPT to access your aistage one creative workspace: read, create and edit characters, FotoPlay, Timeline, Vault and dossiers; request image, audio and video generation using existing credit billing. Only approve if you initiated this connection.','Autorisez ChatGPT à accéder à votre espace créatif aistage one : consulter, créer et modifier les personnages, FotoPlay, Timeline, Vault et dossiers; demander des générations d’images, d’audio et de vidéos avec la facturation existante. N’autorisez que si vous avez lancé cette connexion.')}</p>
      <p className="mt-3 text-sm text-white/55">{tr('mcp.consent.billing','Generation may consume credits. Your existing permissions apply.','La génération peut consommer des crédits. Vos permissions existantes s’appliquent.')}</p>
      {error&&<p role="alert" className="mt-4 text-sm text-[#e0c17e]">{error}</p>}
      {details&&<div className="mt-6 flex gap-3"><button disabled={busy} onClick={()=>decide(true)} className="flex-1 bg-[#c8a45f] p-3 text-sm font-black text-black disabled:opacity-50">{tr('mcp.consent.approve','Authorize','Autoriser')}</button><button disabled={busy} onClick={()=>decide(false)} className="flex-1 border border-white/20 p-3 text-sm font-bold disabled:opacity-50">{tr('mcp.consent.deny','Deny','Refuser')}</button></div>}
      {busy&&!details&&<p className="mt-4 text-sm text-white/50">{tr('mcp.consent.loading','Checking authorization…','Vérification de l’autorisation…')}</p>}
    </section>
  </main>;
}
