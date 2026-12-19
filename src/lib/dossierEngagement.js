import { supabase } from '@/api/base44Client';

// One anonymous view per explicit reader opening; no visitor identifier is stored.
export function recordDossierView(dossierId){
  try{
    if(!dossierId||navigator.globalPrivacyControl||navigator.doNotTrack==='1')return;
    const host=window.location.hostname.toLowerCase();
    if(!['www.sckript.com','aistage.one','www.aistage.one','leplateau.ai','www.leplateau.ai','plateau-ia.ca','www.plateau-ia.ca'].includes(host))return;
    void supabase.from('dossier_view_event').insert({id:crypto.randomUUID(),dossier_id:dossierId}).then(({error})=>{if(error)console.warn('Dossier view unavailable',error.code);}).catch(()=>{});
  }catch{}
}
