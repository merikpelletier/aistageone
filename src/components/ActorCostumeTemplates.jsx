import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ImagePlus, Upload, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/api/supabaseClient';
import { base44 } from '@/api/base44Client';
import { useStudioTranslation } from '@/lib/useStudioTranslation';

const SLOTS = [{ key: 'male', label: 'Male' }, { key: 'female', label: 'Female' }, { key: 'neutral', label: 'Neutral' }];
const QUERY_KEY = ['actor-costume-templates'];

export default function ActorCostumeTemplates({ admin = false, onSelect, selectedUrl, disabled = false }) {
  const t = useStudioTranslation();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(null);
  const { data: rows = [], isLoading, error } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async () => {
      const { data, error } = await supabase.from('actor_costume_templates').select('template_key,image_url');
      if (error) throw error;
      return data || [];
    },
    staleTime: 0,
  });
  const upload = async (key, file) => {
    if (!admin || !file || busy) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      toast.error(t('actor.costume.invalid', 'Choose a PNG, JPEG or WebP image'));
      return;
    }
    setBusy(key);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file, saveToVault: false });
      if (!file_url) throw new Error('Missing image URL');
      const { error } = await supabase.from('actor_costume_templates').update({ image_url: file_url, updated_at: new Date().toISOString() }).eq('template_key', key).select('template_key').single();
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: QUERY_KEY });
      toast.success(t('actor.costume.saved', 'Template updated'));
    } catch (error) {
      toast.error(t('actor.costume.upload_error', 'Image upload failed') + ': ' + error.message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <section className="rounded-2xl border border-white/10 bg-[#121214] p-4 text-white">
      <h3 className="text-base font-bold">{admin ? t('actor.costume.admin', 'Costume templates') : t('actor.costume.title', 'Costume')}</h3>
      {!admin && <p className="mt-1 text-xs text-white/55">{t('actor.costume.select', 'Choose a costume base')}</p>}
      {isLoading && <p className="mt-2 text-xs text-white/50">{t('actor.costume.loading', 'Loading…')}</p>}
      {error && <p role="alert" className="mt-2 text-xs text-red-300">{t('actor.costume.error', 'Unable to load costume templates')}</p>}
      <div className="mt-3 grid grid-cols-3 gap-2">
        {SLOTS.map(({ key, label }) => {
          const url = rows.find(row => row.template_key === key)?.image_url;
          const title = t('actor.costume.' + key, label);
          const selected = Boolean(url && selectedUrl === url);
          const image = url ? <img src={url} alt={title} className="h-full w-full object-contain" /> : <div className="flex h-full flex-col items-center justify-center gap-1 p-2 text-center text-xs text-white/40"><ImagePlus size={22} />{t('actor.costume.empty', 'Image not configured')}</div>;
          return <article key={key} className={'min-w-0 overflow-hidden rounded-lg border bg-black/40 ' + (selected ? 'border-cyan-300' : 'border-white/10')}>
            {admin ? <div className="aspect-[4/3]">{image}</div> : <button type="button" disabled={!url || disabled || isLoading || Boolean(error)} aria-pressed={selected} onClick={() => onSelect?.({ url, title, source: 'costume_template', sourceAssetId: null })} className="block aspect-[4/3] w-full disabled:cursor-not-allowed">{image}</button>}
            <div className="p-2 text-center text-xs font-bold">{title}{selected && !admin && <span className="block text-cyan-300">{t('actor.costume.selected', 'Selected')}</span>}
              {admin && <label className={'mt-2 flex cursor-pointer flex-wrap items-center justify-center gap-1 rounded border border-white/20 px-2 py-2 ' + (busy || error || isLoading ? 'pointer-events-none opacity-50' : '')}>{busy === key ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}{url ? t('actor.costume.replace', 'Replace image') : t('actor.costume.upload', 'Upload image')}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={Boolean(busy || error || isLoading)} className="hidden" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; upload(key, file); }} /></label>}
            </div>
          </article>;
        })}
      </div>
    </section>
  );
}
