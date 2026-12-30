import { createPortal } from 'react-dom';
import React, { useRef, useState } from 'react';
import { Download, Save, Loader2, Upload } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { saveStoryImage, storyImageFilename } from './storyImageFiles.js';
import { useStudioTranslation } from '@/lib/useStudioTranslation';

const ALLOWED_UPLOAD_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

export default function StoryImageFileActions({ url, userEmail, name = 'FotoPlay image', ratio = '16:9', onUploaded, compact }) {
  const t = useStudioTranslation();
  const [busy, setBusy] = useState('');
  const [savedUrl, setSavedUrl] = useState('');
  const [error, setError] = useState('');
  const lock = useRef(false);
  const fileInputRef = useRef(null);
  if (!url && !onUploaded) return null;
  const run = async (kind) => {
    if (lock.current) return;
    lock.current = true; setBusy(kind); setError('');
    try {
      if (kind === 'vault') {
        await saveStoryImage(base44.entities.VaultAsset, { url, userEmail, name, ratio });
        setSavedUrl(url);
      } else {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`${t('fotoplay.files.download_error', 'Unable to download this image')} (${response.status}).`);
        const blob = await response.blob();
        if (!blob.size || !blob.type.startsWith('image/')) throw new Error(t('fotoplay.files.invalid_response', 'The server did not return an image.'));
        const href = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = href; link.download = storyImageFilename(name, blob.type);
        document.body.appendChild(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(href), 60000);
      }
    } catch (failure) { setError(failure.message || t('fotoplay.files.save_error', 'Unable to save this image.')); }
    finally { lock.current = false; setBusy(''); }
  };
  const handleUploadPick = () => { if (!lock.current) fileInputRef.current?.click(); };
  const handleUploadFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || lock.current) return;
    if (!ALLOWED_UPLOAD_TYPES.includes(file.type)) { setError(t('fotoplay.files.invalid_type', 'Please choose a JPG, JPEG, PNG or WEBP image file.')); return; }
    if (!window.confirm(`${t('fotoplay.files.confirm_replace', 'Replace this image with')} "${file.name}"?`)) return;
    lock.current = true; setBusy('upload'); setError('');
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      if (!file_url) throw new Error(t('fotoplay.files.upload_no_url', 'Upload did not return a file URL.'));
      if (onUploaded) await onUploaded(file_url);
    } catch (failure) { setError(failure.message || t('fotoplay.files.upload_error', 'Unable to upload this image.')); }
    finally { lock.current = false; setBusy(''); }
  };
  if (compact) {
    const download=t('scenorama.shot.download',{fr:'Télécharger l’image',en:'Download image'});
    return <>
      <button type="button" className={compact.style} disabled={!!busy || savedUrl===url} onClick={()=>run('vault')}>
        {busy==='vault' && <Loader2 size={14} className="animate-spin"/>}
        {savedUrl===url ? t('scenorama.shot.stored',{fr:'Image sauvegardée dans la Voûte',en:'Image saved to Vault'})
          : t('scenorama.shot.vault',{fr:'Sauvegarder l’image dans la Voûte',en:'Save image to Vault'})}
      </button>
      {compact.stage && createPortal(<button type="button" className="absolute bottom-2 right-2 rounded bg-black/70 p-2 text-white hover:text-teal-300"
        aria-label={download} title={download} disabled={!!busy} onClick={()=>run('download')}><Download size={16}/></button>,compact.stage)}
      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
    </>;
  }
  const style = 'inline-flex items-center justify-center gap-2 rounded border border-white/15 px-2.5 py-2 text-xs font-semibold disabled:opacity-40';
  return <div className="my-2 w-full" aria-label={`${t('fotoplay.files.file_label', 'Image files')}: ${name}`}>
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => run('vault')} disabled={Boolean(busy) || savedUrl === url} className={`${style} bg-[#153c3c] text-teal-100 hover:border-[#23c7be]`}>{busy === 'vault' ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}{savedUrl === url ? t('fotoplay.files.saved', {fr:'Dans la Voûte', en:'Saved to Vault'}) : t('fotoplay.files.save', {fr:'Sauvegarder dans la Voûte', en:'Save to Vault'})}</button>
      <button type="button" onClick={() => run('download')} disabled={Boolean(busy)} className={`${style} bg-white/10 text-white`}>{busy === 'download' ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}{t('fotoplay.files.download', {fr:'Télécharger', en:'Download'})}</button>
      {onUploaded && <>
        <button type="button" onClick={handleUploadPick} disabled={Boolean(busy)} className={`${style} bg-white/10 text-white`}>{busy === 'upload' ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}{t('fotoplay.files.upload', {fr:'Téléverser', en:'Upload'})}</button>
        <input ref={fileInputRef} type="file" accept="image/jpeg,image/jpg,image/png,image/webp" className="hidden" onChange={handleUploadFile} />
      </>}
    </div>
    {error && <p role="alert" className="mt-2 text-xs text-red-300">{error}</p>}
    {savedUrl === url && <p role="status" className="mt-2 text-xs text-green-300">{t('fotoplay.files.saved_status', {fr:'Image sauvegardée dans la Voûte.', en:'Image saved to your Vault.'})}</p>}
  </div>;
}
