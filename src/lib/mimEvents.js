// Keep URLs used by the editor, paid jobs, billing and product placements intact.
// Signed downloads are reconstructed locally from the receipt and original.
const generators=new Set(['generate-image','generateCharacterSheet','generateSpeech','generate-speech',
  'replicateGenerate','generateVideo','generateMusic','generateSoundFx','mixAudioVideo','generateDubbing','regenerateNarration','generateStoryBlock']);
const tables=new Set(['creative_manuscript','creative_manuscript_section','dossier_page','author_story_project','vault_asset','story_set','story_character','character_sheet']);
export function generationEvent(name,input,output) {
  const url=output?.file_url||output?.output_url||output?.audio_url||output?.video_url||output?.job?.file_url;
  if(!generators.has(name)||!url||output?.error||output?.cached_preview||
    (name==='generateCharacterSheet'&&Object.hasOwn(input,'reference_layout_url')))return null;
  const refs=new Set(),sources=new Set();
  function visit(obj){
    if(!obj||typeof obj!=='object')return;
    for(const [key,value] of Object.entries(obj)){
      if(typeof value==='string'){
        if(value.startsWith('https://')&&value!==url)refs.add(value);
        if(/(^|_)asset_id$/.test(key))sources.add(value);
      }else visit(value);
    }
  }
  visit(input);
  return {kind:'media',id:name,url,model:output?.model_key||input.model_key,refs:[...refs],sources:[...sources]};
}

export function eventsFor(path,body,data){
  const name=path.split('/').pop();
  if(path.startsWith('/functions/v1/'))return [generationEvent(name,body,data)].filter(Boolean);
  if(name==='purchase_standard_asset'&&data?.ok&&data.license_id)return [{kind:'acquisition',id:data.license_id}];
  if(name==='submit_vault_asset_to_shop_complete'&&data?.ok&&data.asset_id)return [{kind:'listing',id:data.asset_id}];
  if(!tables.has(name))return [];
  return (Array.isArray(data)?data:[data]).filter(row=>row?.id).flatMap(row=>{
    const events=[{kind:'revision',table:name,id:row.id}];
    if(name==='vault_asset'&&row.url?.startsWith('https://')&&!row.url.includes('/mim-actor/')){
      events.push({kind:'media',id:row.asset_category==='upload'?'Import':'Vault',url:row.url,sources:[row.source_asset_id].filter(Boolean)});
    }
    return events;
  });
}
export function registryFetch(origin){
  return async (input,init)=>{
    const response=await fetch(input,init);
    if(!response.ok||!['POST','PATCH','PUT'].includes(init?.method))return response;
    try {
      const u=new URL(input?.url||input);
      const name=u.pathname.split('/').pop();
      if(u.origin!==new URL(origin).origin||!(generators.has(name)||tables.has(name)||
        ['purchase_standard_asset','submit_vault_asset_to_shop_complete'].includes(name)))return response;
      const authorization=new Headers(init.headers).get('Authorization');
      if(!authorization?.startsWith('Bearer ')||!response.headers.get('content-type')?.includes('json'))return response;
      const body=typeof init.body==='string'?JSON.parse(init.body):{};
      const events=eventsFor(u.pathname,body,await response.clone().json());
      for(const event of events) {
        try {
          const result=await fetch('/api/mim',{method:'POST',headers:{authorization,'Content-Type':'application/json'},
            body:JSON.stringify({action:'register',event}),signal:AbortSignal.timeout(45000)});
          if(!result.ok)throw Error('MIM registration failed');
        }catch{if(typeof window!=='undefined')window.dispatchEvent(new Event('mim-registration-error'));}
      }
    }catch{console.warn('MIM event unavailable');}
    return response;
  };
}

// Compare the six public fields of the listing already shown to the reader.
// This comparison is local and never submitted as a claim for server signing.
export async function matchesListing(row,snapshot){
  if(!snapshot)return null;
  const {id,created_at,title,creator_name,featured_image,preview_images}=row;
  const bytes=new TextEncoder().encode(JSON.stringify({id,created_at,title,creator_name,featured_image,preview_images}));
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return btoa(String.fromCharCode(...new Uint8Array(digest))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')===snapshot;
}
