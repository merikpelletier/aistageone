export function voicePatch(samples) {
  return {
    shopVoices: samples,
    voice: samples ? 'custom:replicate' : '',
    voice_sample_url: samples?.en?.url || '',
    voice_sample_text: samples?.en?.text || '',
    voice_sample_name: samples?.en?.name || '',
    voice_sample_url_fr: samples?.fr?.url || '',
    voice_sample_text_fr: samples?.fr?.text || '',
    voice_sample_name_fr: samples?.fr?.name || '',
  };
}

export function actorDefaults(draft,asset) {
  // Keep explicit project choices, including voices assigned in AI Pilots.
  const samples = asset.actor_details?.studioVoices;
  if (draft.voice_id || (!draft.shopVoices && (draft.voice || draft.voice_sample_url || draft.voice_sample_url_fr))) return {};
  if (draft.shopVoices && draft.voice !== 'custom:replicate') return {...voicePatch(null),voice:draft.voice};
  if (!samples?.en?.url && !samples?.fr?.url) return draft.shopVoices ? voicePatch(null) : {};
  return voicePatch(samples);
}

export function shootVoice(asset) {
  const samples = asset.actor_details?.studioVoices;
  return samples?.direction || '';
}

// Restrict automatic import to owners, administrators or active license holders.
export async function authorizedActors(db,user,assets) {
  const candidates=assets.filter(a=>a.actor_details?.studioVoices && a.owner_id!==user?.id);
  if(!candidates.length || user?.role==='admin') return assets;
  const allowed=new Set();
  if(user?.id) {
    try {
      const {data,error}=await db.from('asset_license').select('asset_id,expiration_date')
        .eq('buyer_id',user.id).eq('status','active').in('asset_id',candidates.map(a=>a.id));
      if(!error) for(const row of data||[]) if(!row.expiration_date || Date.parse(row.expiration_date)>Date.now()) allowed.add(row.asset_id);
    } catch { /* Keep the existing image workflow available. */ }
  }
  return assets.map(a=>candidates.includes(a)&&!allowed.has(a.id)?{...a,actor_details:null}:a);
}
