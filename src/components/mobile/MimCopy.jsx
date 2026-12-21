import React, { useState } from 'react';
import { Dialog, DialogPortal, DialogOverlay, DialogTitle, DialogDescription, DialogContent, DialogClose } from '@radix-ui/react-dialog';
import { X, BookOpen, Copy } from 'lucide-react';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { supabase } from '@/api/base44Client';
import { guestName } from '../../../supabase/functions/public-mim/nickname.js';

export async function copyRequest(id,action,fields={}) {
  const {data:{session}}=await supabase.auth.getSession();
  const response=await fetch('/api/mim-reader/'+encodeURIComponent(id),{
    method:'POST',cache:'no-store',credentials:'same-origin',keepalive:action==='pulse'||fields.data?.op==='position',
    headers:{'Content-Type':'application/json',...(session?{Authorization:'Bearer '+session.access_token}:{})},
    body:JSON.stringify({action,...fields}),
  });
  if(action==='open' && response.status===404) return null;
  const result=await response.json();
  if(!response.ok) throw Error(result.error||'unavailable');
  return result;
}

const input='mt-2 block w-full rounded-xl border border-white/25 bg-white/5 px-4 py-3 text-base text-white focus:border-teal-300';
const primary='min-h-12 w-full rounded-xl bg-teal-300 px-4 py-3 font-semibold text-black disabled:opacity-50 hover:bg-teal-200';
const link='block w-full min-h-11 text-sm font-medium text-teal-200 hover:underline';
export default function MimCopy({id,title,copy,onClose,onRefresh}) {
  const translate=useStudioTranslation();
  const t=(key,fr,en)=>translate('mim.copy.'+key,{fr,en});
  const [mode,setMode]=useState(copy?'details':'register');
  const [nickname,setNickname]=useState('');
  const [password,setPassword]=useState('');
  const [code,setCode]=useState('');
  const [error,setError]=useState('');
  const [saved,setSaved]=useState(false);
  const [busy,setBusy]=useState(false);
  const [receipt,setReceipt]=useState(null);
  const current=receipt?.copy||copy;
  const register=mode==='register',recover=mode==='recover';
  const labels={
    register:t('register','Enregistrer mon exemplaire','Register my copy'),
    login:t('login','Retrouver mon exemplaire','Open my existing copy'),
    recover:t('recover','Récupérer mon exemplaire','Recover my copy'),
    details:t('details','Mon exemplaire','My copy'),
  };
  const errors={
    taken:t('taken','Ce pseudonyme est déjà utilisé pour ce MIM.','This nickname is taken for this MIM.'),
    credentials:recover?t('badCode','Code invalide ou déjà utilisé.','Invalid or already used code.'):t('credentials','Vérifiez votre pseudonyme et votre mot de passe.','Check your nickname and password.'),
    password:t('length','Choisissez un mot de passe de 10 à 128 caractères.','Choose a password of 10 to 128 characters.'),
    invalid:recover?t('format','Entrez le code de récupération complet.','Enter the complete recovery code.'):t('nicknameError','Commencez par une lettre ou un chiffre. Utilisez des lettres, chiffres, espaces, points, apostrophes ou tirets.','Start with a letter or number. Use letters, numbers, spaces, dots, apostrophes or dashes.'),
    limit:t('limit','Trop de tentatives. Réessayez dans dix minutes.','Too many attempts. Try again in ten minutes.'),
    session:t('session','Autorisez les témoins du site pour retrouver votre exemplaire.','Allow site cookies to access your copy.'),
  };
  function change(next) {
    setMode(next); setPassword(''); setError(''); setCode('');
  }
  async function submit(e) {
    e.preventDefault();
    if(busy) return;
    if(!current && !recover && !guestName(nickname)) return setError('invalid');
    setBusy(true); setError('');
    try {
      if(current) return await onRefresh(true);
      const result=await copyRequest(id,mode,{password,...(recover?{code}:{nickname})});
      setPassword(''); setCode('');
      if(result.recovery) {setReceipt(result); setMode('details');}
      else await onRefresh(true);
    } catch(err) {setError(err.message||'unavailable');}
    finally {setBusy(false);}
  }
  async function logout() {
    setBusy(true);
    try {await copyRequest(id,'logout'); await onRefresh(false);}
    catch {setError('unavailable');}
    finally {setBusy(false);}
  }
  return <Dialog open onOpenChange={open=>{if(!open&&!busy&&(!receipt||error))onClose();}}>
    <DialogPortal>
      <DialogOverlay className="fixed inset-0 z-[2200] bg-black/80 backdrop-blur-sm"/>
      <DialogContent className="fixed left-1/2 top-1/2 z-[2201] max-h-[92dvh] w-[min(92vw,28rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-white/20 bg-[#101617] p-6 font-sans text-white shadow-2xl">
        {(!receipt||error) && <DialogClose disabled={busy} className="absolute right-3 top-3 p-2" aria-label={t('close','Fermer','Close')}><X size={21}/></DialogClose>}
        <DialogDescription className="flex items-center gap-2 pr-9 text-sm text-teal-200"><BookOpen className="shrink-0" size={18}/>{title}</DialogDescription>
        <DialogTitle className="my-4 text-2xl font-semibold">{labels[mode]}</DialogTitle>
        <form onSubmit={submit} className="space-y-4">
          {current ? <>
            <p className="font-medium">{current.nickname}</p>
            <div className="text-sm text-white/75">{t('serial','Numéro de série','Serial number')}<span className="mt-1 block break-all font-mono text-white">{current.serial}</span></div>
            {receipt && <div className="rounded-xl border border-teal-300/40 bg-teal-300/5 p-4">
              <strong>{t('code','Code de récupération','Recovery code')}</strong>
              <p className="my-2 text-sm text-white/80">{t('keep','Conservez ce code en lieu sûr. Il ne sera affiché qu’une fois et permet de remplacer votre mot de passe.','Keep this code safe. It is shown only once and lets you reset your password.')}</p>
              <code className="block select-all break-all text-lg text-teal-200">{receipt.recovery}</code>
              <button type="button" className={link} onClick={async()=>{try{await navigator.clipboard.writeText(receipt.recovery);setSaved(true);}catch{window.getSelection()?.selectAllChildren(document.querySelector('[role=dialog] code'));}}}>
                <Copy size={15} className="mr-2 inline"/>{saved?t('copied','Code copié','Code copied'):t('copy','Copier le code','Copy code')}
              </button>
            </div>}
          </> : <>
            <p className="text-sm leading-5 text-white/75">{recover?t('reset','Le nouveau mot de passe remplacera l’ancien sur tous vos appareils.','Your new password replaces the old one on all devices.'):t('independent','Ces identifiants sont propres à ce MIM. Aucun compte Sckript requis.','These credentials belong to this MIM only. No Sckript account required.')}</p>
            {recover?<label className="block">{t('code','Code de récupération','Recovery code')}<input className={input} required autoComplete="off" value={code} onChange={e=>setCode(e.target.value)}/></label>:
              <label className="block">{t('nickname','Pseudonyme','Nickname')}<input className={input} required autoCapitalize="none" autoComplete="username" maxLength={30} value={nickname} onChange={e=>setNickname(e.target.value)}/></label>}
            <label className="block">{recover?t('new','Nouveau mot de passe','New password'):t('password','Mot de passe','Password')}
              <input type="password" className={input} required autoComplete={mode==='login'?'current-password':'new-password'} minLength={10} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)}/>
              {mode!=='login' && <span className="text-xs text-white/70">{t('minimum','10 caractères minimum','At least 10 characters')}</span>}
            </label>
          </>}
          {error && <p role="alert" className="text-sm text-amber-200">{errors[error]||t('unavailable','Action indisponible. Réessayez.','Unavailable. Please retry.')}</p>}
          <button disabled={busy} className={primary}>{busy?'…':current?t('read','Lire le MIM','Read MIM'):labels[mode]}</button>
        </form>
        {current ? !receipt && <button disabled={busy} className={link} onClick={logout}>{t('logout','Déconnecter cet exemplaire','Sign out of this copy')}</button> :
          <div className="mt-2">
            <button className={link} disabled={busy} onClick={()=>change(register||recover?'login':'register')}>{register?t('existing','J’ai déjà un exemplaire','I already have a copy'):recover?labels.login:labels.register}</button>
            {!recover && <button className={link} disabled={busy} onClick={()=>change('recover')}>{t('forgot','Mot de passe oublié ?','Forgot password?')}</button>}
          </div>}
      </DialogContent>
    </DialogPortal>
  </Dialog>;
}
