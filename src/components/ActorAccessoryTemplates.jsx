import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ImagePlus, Upload, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/api/supabaseClient';
import { base44 } from '@/api/base44Client';
import { useStudioTranslation } from '@/lib/useStudioTranslation';

const SLOTS = [{ key: 'male', label: 'Male' }, { key: 'female', label: 'Female' }, { key: 'neutral', label: 'Neutral' }];
// Keep persisted keys unchanged: existing uploads must remain attached to their slots.
const FOOT_SLOTS = [
  { key: 'male', label: 'Flat', translationKey: 'actor.accessory.feet.flat' },
  { key: 'female', label: 'Mid heel', translationKey: 'actor.accessory.feet.mid' },
  { key: 'neutral', label: 'High heel', translationKey: 'actor.accessory.feet.high' },
];
const NEUTRAL_ONLY = new Set(['neck', 'arms', 'waist', 'legs']);
export const accessorySlotsForZone = zone => zone === 'feet' ? FOOT_SLOTS : NEUTRAL_ONLY.has(zone) ? SLOTS.filter(slot => slot.key === 'neutral') : SLOTS;
export const ACCESSORY_ZONES = [{"key":"head","label":"Head","types":[{"key":"hair","label":"Hair"},{"key":"hats","label":"Hats"},{"key":"headbands","label":"Headbands & crowns"},{"key":"glasses","label":"Glasses"},{"key":"masks","label":"Masks"},{"key":"earrings","label":"Earrings"},{"key":"headgear","label":"Helmets & headphones"},{"key":"other","label":"Other"}]},{"key":"neck","label":"Neck","types":[{"key":"necklace","label":"Necklaces"},{"key":"scarf","label":"Scarves"},{"key":"other","label":"Other"}]},{"key":"torso","label":"Torso","types":[{"key":"brooch","label":"Brooches"},{"key":"harness","label":"Harnesses"},{"key":"other","label":"Other"}]},{"key":"arms","label":"Arms & hands","types":[{"key":"gloves","label":"Gloves"},{"key":"bracelet","label":"Bracelets"},{"key":"ring","label":"Rings"},{"key":"other","label":"Other"}]},{"key":"waist","label":"Waist","types":[{"key":"belt","label":"Belts"},{"key":"bag","label":"Bags"},{"key":"other","label":"Other"}]},{"key":"legs","label":"Legs","types":[{"key":"legwear","label":"Leg accessories"},{"key":"other","label":"Other"}]},{"key":"feet","label":"Feet","types":[{"key":"footwear","label":"Footwear"},{"key":"other","label":"Other"}]}];
const QUERY_KEY = ['actor-accessory-templates'];

export default function ActorAccessoryTemplates({ admin = false, zone = 'head', onSelect, selectedUrl, disabled = false }) {
  const t = useStudioTranslation();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(null);
  const [adminZone,setAdminZone]=useState('head');
  const selectedZone=admin?adminZone:zone;
  const slots=accessorySlotsForZone(selectedZone);
  const { data: rows = [], isLoading, error } = useQuery({
    queryKey: [...QUERY_KEY,selectedZone],
    queryFn: async () => {
      const { data, error } = await supabase.from('actor_accessory_templates').select('template_key,image_url').eq('zone_key',selectedZone);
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
      const { error } = await supabase.from('actor_accessory_templates').update({ image_url: file_url, updated_at: new Date().toISOString() }).eq('zone_key',selectedZone).eq('template_key', key).select('template_key').single();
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
      <h3 className="text-base font-bold">{admin ? t('actor.accessory.admin', 'Accessory templates') : t('actor.accessory.title', 'Accessory')}</h3>
      {admin && <div className="mt-3 flex flex-wrap gap-2">{ACCESSORY_ZONES.map(item=><button type="button" key={item.key} disabled={Boolean(busy)} aria-pressed={selectedZone===item.key} onClick={()=>setAdminZone(item.key)} className={'rounded border px-3 py-2 text-sm '+(selectedZone===item.key?'border-cyan-300 text-cyan-300':'border-white/15')}>{t('actor.accessory.zone.'+item.key,item.label)}</button>)}</div>}
      {!admin && <p className="mt-1 text-xs text-white/55">{t('actor.accessory.select', 'Choose an accessory base')}</p>}
      {isLoading && <p className="mt-2 text-xs text-white/50">{t('actor.costume.loading', 'Loading…')}</p>}
      {error && <p role="alert" className="mt-2 text-xs text-red-300">{t('actor.costume.error', 'Unable to load templates')}</p>}
      <div className={slots.length === 1 ? "mt-3 grid grid-cols-1 gap-2 max-w-xl" : "mt-3 grid grid-cols-3 gap-2"}>
        {slots.map(({ key, label, translationKey }) => {
          const url = rows.find(row => row.template_key === key)?.image_url;
          const title = t(translationKey || 'actor.costume.' + key, label);
          const selected = Boolean(url && selectedUrl === url);
          const image = url ? <img src={url} alt={title} className="h-full w-full object-contain" /> : <div className="flex h-full flex-col items-center justify-center gap-1 p-2 text-center text-xs text-white/40"><ImagePlus size={22} />{t('actor.costume.empty', 'Image not configured')}</div>;
          return <article key={key} className={'min-w-0 overflow-hidden rounded-lg border bg-black/40 ' + (selected ? 'border-cyan-300' : 'border-white/10')}>
            {admin ? <div className="aspect-[4/3]">{image}</div> : <button type="button" disabled={!url || disabled || isLoading || Boolean(error)} aria-pressed={selected} onClick={() => onSelect?.({ url, title, source: 'accessory_template', sourceAssetId: null })} className="block aspect-[4/3] w-full disabled:cursor-not-allowed">{image}</button>}
            <div className="p-2 text-center text-xs font-bold">{title}{selected && !admin && <span className="block text-cyan-300">{t('actor.costume.selected', 'Selected')}</span>}
              {admin && <label className={'mt-2 flex cursor-pointer flex-wrap items-center justify-center gap-1 rounded border border-white/20 px-2 py-2 ' + (busy || error || isLoading ? 'pointer-events-none opacity-50' : '')}>{busy === key ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}{url ? t('actor.costume.replace', 'Replace image') : t('actor.costume.upload', 'Upload image')}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={Boolean(busy || error || isLoading)} className="hidden" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; upload(key, file); }} /></label>}
            </div>
          </article>;
        })}
      </div>
    </section>
  );
}
