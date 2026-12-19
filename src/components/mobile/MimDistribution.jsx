import { isPublicMim, mimUrl, readerOrigin } from '@/lib/mimDistribution';
import React, { useEffect, useState } from 'react';
import { Check, Download, Link2, Share2, X } from 'lucide-react';
import { useStudioTranslation } from '@/lib/useStudioTranslation';

const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-white/30 bg-black/90 px-3 text-sm font-semibold text-white hover:border-teal-300';

export function MimLink({ id, book, compact = false }) {
  const t = useStudioTranslation();
  const url = mimUrl(id, book, window.location.origin);
  const [status, setStatus] = useState('');
  useEffect(() => {
    if (status !== 'copied') return;
    const timeout = setTimeout(() => setStatus(''), 2500);
    return () => clearTimeout(timeout);
  }, [status]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setStatus('copied');
    } catch { setStatus('manual'); }
  };
  const share = async () => {
    try { await navigator.share({ url }); }
    catch (error) { if (error.name !== 'AbortError') setStatus('manual'); }
  };
  const label = status === 'copied'
    ? t('mim.install.copied',{fr:'Lien copié',en:'Link copied'})
    : t('mim.install.copy',{fr:'Copier le lien du MIM',en:'Copy MIM link'});
  const address = t('mim.install.address',{fr:'Lien de distribution du MIM',en:'MIM distribution link'});
  return <>
    {!compact && <label className="grid w-full min-w-0 gap-2 text-sm text-teal-300">
      {address}
      <textarea readOnly rows={2} value={url} onFocus={e=>e.target.select()} onClick={e=>e.target.select()}
        className="w-full resize-none break-all rounded border border-white/25 bg-black/60 px-3 py-2 text-base leading-6 text-white [field-sizing:content] min-h-11"/>
    </label>}
    <button type="button" aria-live="polite" aria-label={label} title={label} onClick={copy} className={button}>
      {status === 'copied' ? <Check size={18} className="text-teal-300"/> : <Link2 size={18}/>}
      <span className={compact ? 'sr-only lg:not-sr-only' : ''}>{label}</span>
    </button>
    {!compact && navigator.share && <button type="button" className={button} onClick={share}>
      <Share2 size={18}/>{t('mim.install.share',{fr:'Partager',en:'Share'})}
    </button>}
    {status === 'manual' && !compact && <span role="status">{t('mim.install.manual',{fr:'Sélectionne le lien ci-dessus pour le copier.',en:'Select the link above to copy it.'})}</span>}
    {status === 'manual' && compact && <input autoFocus readOnly aria-label={address} value={url} onFocus={e=>e.target.select()}
      className="w-full rounded border border-teal-300 bg-black p-2 text-sm text-white"/>}
  </>;
}

function instructions(t) {
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))
    return t('mim.install.ios',{fr:'Dans Safari, touche Partager, puis Sur l’écran d’accueil et Ajouter.',en:'In Safari, tap Share, then Add to Home Screen and Add.'});
  if (/Android/.test(ua))
    return t('mim.install.android',{fr:'Dans Chrome, ouvre le menu ⋮ puis Ajouter à l’écran d’accueil. Choisis Installer si proposé.',en:'In Chrome, tap ⋮ and Add to Home screen. Choose Install if offered.'});
  if (/Edg\//.test(ua))
    return t('mim.install.edgeMenu',{fr:'Dans Edge, ouvre le menu ⋯ en haut à droite, puis Plus d’outils → Applications → Installer ce site en tant qu’application. Vérifie le titre du MIM et confirme avec Installer.',en:'In Edge, open ⋯ at the top right, then More tools → Apps → Install this site as an app. Check the MIM title and select Install.'});
  if (/Chrome\//.test(ua))
    return t('mim.install.chromeMenu',{fr:'Dans Chrome, ouvre ⋮ → Caster, enregistrer et partager → Installer la page en tant qu’application. Confirme avec Installer.',en:'In Chrome, open ⋮ → Cast, save, and share → Install page as app. Confirm with Install.'});
  if (/Macintosh/.test(ua) && !/Chrome/.test(ua))
    return t('mim.install.mac',{fr:'Dans Safari, ouvre le menu Fichier, puis choisis Ajouter au Dock.',en:'In Safari, open File and choose Add to Dock.'});
  return t('mim.install.desktop',{fr:'L’installation directe n’est pas proposée pour le moment. Ouvre le lien dans Chrome ou Edge et cherche l’icône d’installation dans la barre d’adresse. Si le MIM est déjà installé, ouvre-le depuis tes applications.',en:'Direct installation is currently unavailable. Open the link in Chrome or Edge and look for the install icon in the address bar. If already installed, open the MIM from your apps.'});
}

export default function MimDistribution({ id, book }) {
  const separate = isPublicMim(book) && window.location.origin !== readerOrigin;
  const t = useStudioTranslation();
  const [installed, setInstalled] = useState(()=>window.matchMedia('(display-mode: standalone)').matches || navigator.standalone===true);
  const [ready, setReady] = useState(()=>Boolean(window.dossierInstallPrompt));
  const [help, setHelp] = useState(false);
  useEffect(()=>{
    const done=()=>{setInstalled(true);setHelp(false);window.dossierInstallPrompt=null;};
    const available=()=>{setReady(true);setHelp(false);};
    window.addEventListener('appinstalled',done);
    window.addEventListener('dossier-install-ready',available);
    if (window.dossierInstallPrompt) available();
    return ()=>{
      window.removeEventListener('appinstalled',done);
      window.removeEventListener('dossier-install-ready',available);
    };
  },[]);
  const install = async () => {
    const prompt = window.dossierInstallPrompt;
    if (!prompt && typeof navigator.install==='function') {
      try {
        await navigator.install();
        setHelp(false);
        setInstalled(true);
      } catch (error) {
        if (error.name!=='AbortError') setHelp(true);
      }
      return;
    }
    if (!prompt) return setHelp(value=>!value);
    window.dossierInstallPrompt = null;
    setReady(false);
    try {
      const result = await prompt.prompt();
      const choice = result || await prompt.userChoice;
      if (choice?.outcome === 'accepted') setHelp(false);
    } catch { setHelp(true); }
  };
  const label = ready || typeof navigator.install==='function' ? t('Install application',{fr:'Installer l’application',en:'Install application'})
    : t('mim.install.help',{fr:'Comment installer ce MIM ?',en:'How to install this MIM'});
  return <div className="absolute left-3 top-[calc(0.75rem+env(safe-area-inset-top,0px))] z-[76] flex max-w-[min(92vw,490px)] flex-wrap gap-2 font-sans">
    {separate && <a href={mimUrl(id, book, window.location.origin)} target="_blank" rel="noopener noreferrer" className={button}>
      <Download size={18}/>{t('mim.install.separate',{fr:'Ouvrir pour installer ce MIM',en:'Open to install this MIM'})}
    </a>}
    {!separate && !installed && <button type="button" onClick={install} title={label} aria-label={label} className={button}>
      <Download size={18} className={ready ? 'text-teal-300' : ''}/><span className="sr-only sm:not-sr-only">{label}</span>
    </button>}
    <MimLink id={id} book={book} compact/>
    {help && <div className="w-full max-w-sm rounded-xl border border-white/20 bg-black/95 p-4 text-sm leading-relaxed text-white">
      <button type="button" className="float-right ml-2 p-1" aria-label={t('Close',{fr:'Fermer',en:'Close'})} onClick={()=>setHelp(false)}><X size={20}/></button>
      {instructions(t)}
    </div>}
  </div>;
}
