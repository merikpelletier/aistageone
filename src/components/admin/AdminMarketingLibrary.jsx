import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44, supabase } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { fetchTranslationDictionary, translationLookup, translatedLabel, getPlatformLanguage } from '@/lib/translationDictionary';

const speakerBrands={aistage:'AISTAGE.ONE',leplateau:'LEPLATEAU.AI',both:'Both'};
const languages={en:'English',fr:'French',both:'Both'};
const types={image:'Image',video:'Video',audio:'Audio'};
const purposes={portrait:'Portrait',voice:'Reference',opening:'Opening clip',closing:'Closing clip',voiceover:'Voice-over',music:'Music',logo:'Logo',demo:'Demonstration',other:'Other'};
const allowed={portrait:['image'],voice:['audio'],opening:['video'],closing:['video'],voiceover:['audio'],music:['audio'],logo:['image','video'],demo:['image','video','audio'],other:['image','video','audio']};
const field='w-full bg-neutral-950 border border-white/20 px-3 py-2 text-sm text-white';
const btn='border border-white/20 px-3 py-2 text-sm disabled:opacity-40 hover:bg-white/10';
const primary='bg-white text-black px-3 py-2 text-sm font-medium disabled:opacity-40';
const speakerDefaults={name:'',brand:'both',description:'',appearance:'',wardrobe:'',setting:'',archived:false};
const mediaDefaults={name:'',brand:'both',language:'both',media_type:'image',purpose:'other',spokesperson_id:'',description:'',authorized:false,archived:false};
const speakerAssetGroups=[['portrait','image','Portrait','both'],['voice','audio','French voice','fr'],['voice','audio','English voice','en'],['demo','video','Video','both'],['opening','video','Opening clip','both'],['closing','video','Closing clip','both'],['other','image','Wardrobe','both'],['other','image','Setting','both']];
const keys=(defaults,row)=>Object.fromEntries(Object.entries(defaults).map(([k,v])=>[k,row?.[k]??v]));
async function readRows(table){const rows=[];for(let offset=0;;){const {data,error}=await supabase.from(table).select('*').order('created_at',{ascending:false}).order('id').range(offset,offset+99);if(error)throw error;rows.push(...data);if(data.length<100)return rows;offset+=data.length;}}
async function previewUrl(row){
 if(row.storage_path){const {data,error}=await supabase.storage.from('marketing-private').createSignedUrl(row.storage_path,3600);if(error)throw error;return data.signedUrl;}
 const {data,error}=await supabase.from('vault_asset').select('url').eq('id',row.vault_asset_id).single();if(error)throw error;return data.url;
}
function Preview({row,t}){
 const query=useQuery({queryKey:['marketing-preview',row.id,row.storage_path,row.vault_asset_id],queryFn:()=>previewUrl(row),staleTime:300000});
 if(!query.data)return <p className="text-xs text-white/50">{t(query.isPending?'Loading':'No preview available')}</p>;
 if(row.media_type==='image')return <img src={query.data} alt={row.name} className="w-full max-h-44 object-contain bg-black" loading="lazy"/>;
 if(row.media_type==='video'){
  let streamPlayer=null;
  try{
   const url=new URL(query.data);
   const id=url.pathname.split('/')[1];
   if(url.protocol==='https:'&&/^customer-[a-z0-9]+\.cloudflarestream\.com$/i.test(url.hostname)&&/^[a-z0-9_-]+$/i.test(id))streamPlayer=url.origin+'/'+id+'/iframe';
  }catch{}
  if(streamPlayer)return <iframe src={streamPlayer} title={row.name} allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen loading="lazy" className="w-full aspect-video bg-black border-0"/>;
  return <video src={query.data} controls preload="metadata" className="w-full max-h-44 bg-black"/>;
 }
 return <audio src={query.data} controls preload="none" className="w-full"/>;
}
export default function AdminMarketingLibrary({section='media',speaker=null}){
 const {user,isAuthenticated}=useAuth();
 const admin=isAuthenticated&&user?.role==='admin';
 const qc=useQueryClient();
 const [form,setForm]=useState(null),[editing,setEditing]=useState(null),[source,setSource]=useState('vault'),[selected,setSelected]=useState(null),[file,setFile]=useState(null),[files,setFiles]=useState([]),[vaultPage,setVaultPage]=useState(0),[savedSpeaker,setSavedSpeaker]=useState(null),[pendingAssets,setPendingAssets]=useState([]),[assetAuthorized,setAssetAuthorized]=useState(false),[assetPicker,setAssetPicker]=useState(null),[createdSpeaker,setCreatedSpeaker]=useState(null),[search,setSearch]=useState(''),[filter,setFilter]=useState('all'),[brandFilter,setBrandFilter]=useState('all'),[langFilter,setLangFilter]=useState('all'),[typeFilter,setTypeFilter]=useState('all');
 const dictionary=useQuery({queryKey:['translationDictionary'],queryFn:fetchTranslationDictionary,enabled:admin});
 const lookup=translationLookup(dictionary.data),lang=getPlatformLanguage(),t=k=>translatedLabel(lookup,'ui',k,lang);
 const speakers=useQuery({queryKey:['marketing-speakers',user?.id],queryFn:()=>readRows('marketing_spokespersons'),enabled:admin});
 const media=useQuery({queryKey:['marketing-media',user?.id],queryFn:()=>readRows('marketing_media'),enabled:admin});
 const vault=useQuery({queryKey:['marketing-vault',user?.id,search,form?.media_type,vaultPage,assetPicker?.[1]],enabled:admin&&!!form&&((section==='media'&&source==='vault'&&!editing)||(section==='speakers'&&!!assetPicker)),queryFn:async()=>{
  let q=supabase.from('vault_asset').select('id,name,url,media_type').eq('media_type',assetPicker?.[1]||form.media_type).order('created_date',{ascending:false}).order('id').range(vaultPage*100,vaultPage*100+99);
  if(search.trim())q=q.ilike('name','%'+search.trim()+'%');
  const {data,error}=await q;if(error)throw error;return data;
 }});
 useEffect(()=>{setForm(null);setEditing(null);setSelected(null);setFile(null);},[section]);
 const isSpeaker=section==='speakers';
 const brands=isSpeaker?speakerBrands:{...speakerBrands,sckript:'Sckript'};
 useEffect(()=>{setVaultPage(0);},[search,form?.media_type,assetPicker]);
 const activeQuery=isSpeaker?speakers:media;
 const open=(row=null,speakerId='',purpose='other',mediaType='image')=>{save.reset();setPendingAssets([]);setAssetAuthorized(false);setAssetPicker(null);setCreatedSpeaker(null);setEditing(row);setForm(isSpeaker?keys(speakerDefaults,row):{...keys({...mediaDefaults,purpose,media_type:mediaType},row),spokesperson_id:row?.spokesperson_id||speaker?.id||speakerId,brand:row?.brand||speaker?.brand||'both'});setSelected(null);setFile(null);setFiles([]);setSource('vault');setSearch('');};
 const change=(k,v)=>setForm(f=>({...f,[k]:v}));
 const save=useMutation({mutationFn:async()=>{
  if(!admin)throw Error('Admin access only');
  if(isSpeaker){
   const payload={...form,name:form.name.trim()};
   const id=editing?.id||createdSpeaker?.id;
   const request=id?supabase.from('marketing_spokespersons').update(payload).eq('id',id):supabase.from('marketing_spokespersons').insert(payload);
   const {data,error}=await request.select('id').single();if(error)throw error;
   const saved={...payload,id:data.id};setCreatedSpeaker(saved);
   for(const item of pendingAssets){
    const [purpose,media_type,label,language]=item.group;
    const mediaPayload={name:(item.file?.name||item.vault?.name||label).slice(0,200),brand:payload.brand,language,media_type,purpose,spokesperson_id:saved.id,description:label,authorized:true,archived:false};
    let uploaded=null;
    if(item.vault)mediaPayload.vault_asset_id=item.vault.id;
    else if(media_type==='video'){
     const file=item.file;
     const asset=await base44.integrations.Core.UploadFile({file,saveToVault:true});
     if(!asset?.vault_asset_id)throw Error(t('No preview available'));
     mediaPayload.vault_asset_id=asset.vault_asset_id;
    }else{
     const file=item.file;
     uploaded=crypto.randomUUID()+'.'+(file.name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,8)||'bin');
     const {error}=await supabase.storage.from('marketing-private').upload(uploaded,file,{contentType:file.type,upsert:false});if(error)throw error;
     mediaPayload.storage_path=uploaded;
    }
    const {error}=await supabase.from('marketing_media').insert(mediaPayload);
    if(error){if(uploaded)await supabase.storage.from('marketing-private').remove([uploaded]);throw error;}
    setPendingAssets(old=>old.filter(a=>a.id!==item.id));
   }
   return saved;
  }
  if(!isSpeaker&&!editing&&source==='file'&&files.length>0){
   if(files.some(f=>!f.type.startsWith(form.media_type+'/')))throw Error(t('File required'));
   for(const file of files){
    if(!file.type.startsWith(form.media_type+'/'))throw Error(t('File required'));
    const payload={...form,name:files.length===1?form.name.trim():file.name.slice(0,200),spokesperson_id:form.spokesperson_id||null};
    let uploaded=null;
    if(form.media_type==='video'){
     const asset=await base44.integrations.Core.UploadFile({file,saveToVault:true});
     if(!asset?.vault_asset_id)throw Error(t('No preview available'));
     payload.vault_asset_id=asset.vault_asset_id;
    }else{
     uploaded=crypto.randomUUID()+'.'+(file.name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,8)||'bin');
     const {error}=await supabase.storage.from('marketing-private').upload(uploaded,file,{contentType:file.type,upsert:false});if(error)throw error;
     payload.storage_path=uploaded;
    }
    const {error}=await supabase.from('marketing_media').insert(payload);
    if(error){if(uploaded)await supabase.storage.from('marketing-private').remove([uploaded]);throw error;}
    setFiles(old=>old.filter(f=>f!==file));setFile(null);await qc.invalidateQueries({queryKey:['marketing-media']});
   }
   return;
  }
  const table=isSpeaker?'marketing_spokespersons':'marketing_media';
  let payload={...form,name:form.name.trim()},uploaded=null;
  if(!isSpeaker){
   payload.spokesperson_id=payload.spokesperson_id||null;
   if(!editing){
    if(source==='vault'){if(!selected||selected.media_type!==form.media_type)throw Error(t('File required'));payload.vault_asset_id=selected.id;}
    else{
     if(!file||!file.type.startsWith(form.media_type+'/'))throw Error(t('File required'));
     if(form.media_type==='video'){
      const asset=await base44.integrations.Core.UploadFile({file,saveToVault:true});
      if(!asset?.vault_asset_id)throw Error(t('No preview available'));
      payload.vault_asset_id=asset.vault_asset_id;
     }else{
      const ext=file.name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,8)||'bin';
      uploaded=crypto.randomUUID()+'.'+ext;
      const {error}=await supabase.storage.from('marketing-private').upload(uploaded,file,{contentType:file.type,upsert:false});if(error)throw error;
      payload.storage_path=uploaded;
     }
    }
   }
  }
  const request=editing?supabase.from(table).update(payload).eq('id',editing.id):supabase.from(table).insert(payload);
  const {data,error}=await request.select('id').single();
  if(error){if(uploaded)await supabase.storage.from('marketing-private').remove([uploaded]);throw error;}
  return isSpeaker?{...payload,id:data.id}:null;
 },onSuccess:async(saved)=>{await Promise.all([qc.invalidateQueries({queryKey:['marketing-speakers']}),qc.invalidateQueries({queryKey:['marketing-media']})]);setForm(null);setEditing(null);if(isSpeaker&&saved){setSavedSpeaker(saved);setPendingAssets([]);setAssetPicker(null);setCreatedSpeaker(null);}}});
 if(!admin)return null;
 const speakerRows=speakers.data||[],mediaRows=media.data||[];
 const rows=(activeQuery.data||[]).filter(r=>(!speaker||r.spokesperson_id===speaker.id)&&(filter==='all'||(filter==='active'?!r.archived:r.archived))&&(brandFilter==='all'||r.brand===brandFilter||r.brand==='both')&&(isSpeaker||((langFilter==='all'||r.language===langFilter||r.language==='both')&&(typeFilter==='all'||r.media_type===typeFilter))));
 const select=(k,label,options,onChange)=> <label className="block text-xs text-white/70 space-y-1">{t(label)}<select style={{colorScheme:"dark",color:"#fff",backgroundColor:"#171717"}} className={field} value={form[k]} onChange={e=>onChange?onChange(e.target.value):change(k,e.target.value)}>{Object.entries(options).map(([v,l])=><option style={{color:"#fff",backgroundColor:"#171717"}} key={v} value={v}>{t(l)}</option>)}</select></label>;
 const input=(k,label,area=false)=><label className="block text-xs text-white/70 space-y-1">{t(label)}{area?<textarea className={field} rows={3} value={form[k]} onChange={e=>change(k,e.target.value)}/>:<input className={field} maxLength={200} required value={form[k]} onChange={e=>change(k,e.target.value)}/>}</label>;
 const validMedia=form&&form.authorized&&allowed[form.purpose]?.includes(form.media_type)&&(editing||(source==='vault'?selected?.media_type===form.media_type:files.length>0&&files.every(f=>f.type.startsWith(form.media_type+'/'))));
 const valid=form&&form.name.trim()&&(isSpeaker?(!pendingAssets.length||assetAuthorized):validMedia);
 const filterSelect=(value,onChange,options,label)=><select style={{colorScheme:"dark",color:"#fff",backgroundColor:"#171717"}} aria-label={t(label)} className={btn+' bg-neutral-950'} value={value} onChange={e=>onChange(e.target.value)}>{Object.entries(options).map(([v,l])=><option style={{color:"#fff",backgroundColor:"#171717"}} key={v} value={v}>{t(l)}</option>)}</select>;
 return <section className="space-y-4" data-marketing-library={section}>
  <div className="flex items-center justify-between gap-3"><h2 className="text-xl font-medium">{t(isSpeaker?'Spokespersons':'Media Library')}{speaker&&' · '+speaker.name}</h2><button className={primary} disabled={!!form} onClick={()=>{setSavedSpeaker(null);open();}}>{t(isSpeaker?'New spokesperson':'New media')}</button></div>
  {speaker&&<div className="flex flex-wrap gap-2">{[['portrait','image','Portrait'],['voice','audio','Reference'],['demo','video','Video'],['other','image','Wardrobe'],['other','image','Setting']].map(([purpose,type,label])=><button type="button" key={label} className={btn} disabled={!!form} onClick={()=>{open(null,speaker.id,purpose,type);if(label==='Wardrobe'||label==='Setting')change('description',t(label));}}>{t(label)} +</button>)}</div>}
  <div className="flex flex-wrap gap-2">{filterSelect(filter,setFilter,{all:'All',active:'Active',archived:'Archived'},'Status')}{filterSelect(brandFilter,setBrandFilter,{all:'All brands',...brands},'Brand')}{!isSpeaker&&filterSelect(langFilter,setLangFilter,{all:'All languages',...languages},'Language')}{!isSpeaker&&filterSelect(typeFilter,setTypeFilter,{all:'All types',...types},'Media type')}</div>
  {form&&<form className="border border-white/15 bg-neutral-950 p-4 space-y-3" onSubmit={e=>{e.preventDefault();if(valid&&!save.isPending)save.mutate();}}>
   <div className="grid gap-3 md:grid-cols-2">{input('name','Name')}{select('brand','Brand',brands)}
   {isSpeaker?<>{input('description','Description',true)}{input('appearance','Appearance',true)}{input('wardrobe','Wardrobe',true)}{input('setting','Setting',true)}</>:<>
   {select('language','Language',languages)}{select('purpose','Purpose',editing?Object.fromEntries(Object.entries(purposes).filter(([k])=>allowed[k].includes(form.media_type))):purposes,v=>{setForm(f=>({...f,purpose:v,media_type:allowed[v].includes(f.media_type)?f.media_type:allowed[v][0]}));setSelected(null);setFile(null);setFiles([]);})}
   {editing?<label className="text-xs">{t('Media type')}<p>{t(types[form.media_type])}</p></label>:select('media_type','Media type',Object.fromEntries(Object.entries(types).filter(([k])=>allowed[form.purpose].includes(k))),v=>{change('media_type',v);setSelected(null);setFile(null);setFiles([]);})}
   {!speaker&&select('spokesperson_id','Spokesperson',{'':'Unassigned',...Object.fromEntries(speakerRows.filter(s=>!s.archived||s.id===form.spokesperson_id).map(s=>[s.id,s.name]))})}{input('description','Description',true)}
   </>}
   <label className="flex gap-2 items-center text-sm"><input type="checkbox" checked={form.archived} onChange={e=>change('archived',e.target.checked)}/>{t('Archived')}</label></div>
   {isSpeaker&&<fieldset disabled={save.isPending} className="border-t border-white/15 pt-3 space-y-3" data-speaker-create-assets>
    <h3 className="font-medium">{t('Media Library')}</h3>
    <div className="grid gap-3 md:grid-cols-2">{speakerAssetGroups.map(group=><div key={group[2]} className="border border-white/15 p-3 space-y-2">
     <label className="block text-sm font-medium">{t(group[2])}<input aria-label={t(group[2])} className={field+' mt-2'} type="file" multiple accept={group[1]+'/*'} onChange={e=>{const picked=Array.from(e.target.files||[]).filter(f=>f.type.startsWith(group[1]+'/'));setPendingAssets(old=>[...old,...picked.map(file=>({id:crypto.randomUUID(),group,file}))]);e.target.value='';}}/></label>
     <button type="button" className={btn} onClick={()=>{setAssetPicker(group);setSearch('');setVaultPage(0);}}>{t('Select from Vault')}</button>
     {pendingAssets.filter(a=>a.group[2]===group[2]).map(a=><div key={a.id} className="flex gap-2 items-center text-xs"><span className="flex-1 break-all">{a.file?.name||a.vault?.name}</span><button type="button" className={btn} onClick={()=>setPendingAssets(old=>old.filter(x=>x.id!==a.id))}>{t('Cancel')}</button></div>)}
    </div>)}</div>
    {assetPicker&&<div className="border border-white/15 p-3 space-y-2">
     <div className="flex justify-between"><strong>{t(assetPicker[2])}</strong><button type="button" className={btn} onClick={()=>setAssetPicker(null)}>{t('Cancel')}</button></div>
     <input className={field} placeholder={t('Search Vault')} value={search} onChange={e=>setSearch(e.target.value)}/>
     {vault.error&&<p role="alert">{vault.error.message}</p>}
     <div className="max-h-48 overflow-y-auto grid gap-1 sm:grid-cols-2">{(vault.data||[]).map(v=><button type="button" key={v.id} className={btn} disabled={pendingAssets.some(a=>a.vault?.id===v.id&&a.group[2]===assetPicker[2])} onClick={()=>setPendingAssets(old=>[...old,{id:crypto.randomUUID(),group:assetPicker,vault:v}])}>{v.name||v.id}</button>)}</div>
     <div className="flex gap-2"><button type="button" className={btn} disabled={!vaultPage} onClick={()=>setVaultPage(p=>p-1)}>‹</button><span>{vaultPage+1}</span><button type="button" className={btn} disabled={(vault.data||[]).length<100} onClick={()=>setVaultPage(p=>p+1)}>›</button></div>
    </div>}
    {!!pendingAssets.length&&<label className="flex gap-2 items-center text-sm"><input type="checkbox" checked={assetAuthorized} onChange={e=>setAssetAuthorized(e.target.checked)}/>{t('Authorized for promotion')}</label>}
   </fieldset>}
   {!isSpeaker&&!editing&&<div className="space-y-2 border-t border-white/10 pt-3">
    <div className="flex gap-2">{['vault','file'].map(s=><button key={s} type="button" className={source===s?primary:btn} onClick={()=>{setSource(s);setSelected(null);setFile(null);setFiles([]);}}>{t(s==='vault'?'Select from Vault':'Import file')}</button>)}</div>
    {source==='vault'?<><input className={field} placeholder={t('Search Vault')} value={search} onChange={e=>setSearch(e.target.value)}/>
     {vault.error&&<p role="alert" className="text-red-300">{vault.error.message}</p>}
     <div className="max-h-48 overflow-y-auto grid gap-1 sm:grid-cols-2">{(vault.data||[]).map(v=><button type="button" key={v.id} className={(selected?.id===v.id?primary:btn)+' text-left truncate'} onClick={()=>{setSelected(v);if(!form.name)change('name',v.name||'');}}>{v.name||v.id}</button>)}</div>
     <div className="flex gap-2"><button type="button" className={btn} disabled={!vaultPage} onClick={()=>setVaultPage(p=>p-1)}>‹</button><span>{vaultPage+1}</span><button type="button" className={btn} disabled={(vault.data||[]).length<100} onClick={()=>setVaultPage(p=>p+1)}>›</button></div>
     {selected&&<div className="text-xs text-white/80">{selected.name}{selected.media_type==='image'&&<img src={selected.url} className="max-h-24 mt-2" alt={selected.name}/>}</div>}
     {!vault.isPending&&!vault.error&&!vault.data?.length&&<p className="text-xs text-white/50">{t('No matching assets')}</p>}</>:<input className={field} type="file" multiple accept={form.media_type+'/*'} onChange={e=>{const all=Array.from(e.target.files||[]);setFiles(all);const f=all[0];setFile(f||null);if(f&&!form.name)change('name',f.name.slice(0,200));}}/>}
   </div>}
   {!isSpeaker&&<label className="flex gap-2 items-center text-sm"><input type="checkbox" checked={form.authorized} onChange={e=>change('authorized',e.target.checked)}/>{t('Authorized for promotion')}</label>}
   {save.error&&<p role="alert" className="text-red-300 text-sm">{save.error.message}</p>}
   <div className="flex gap-2"><button className={primary} disabled={!valid||save.isPending}>{t(save.isPending?'Loading':'Save')}</button><button type="button" className={btn} disabled={save.isPending} onClick={()=>{setForm(null);setEditing(null);if(isSpeaker)setSavedSpeaker(null);}}>{t('Cancel')}</button></div>
  </form>}
  
  {isSpeaker&&(editing||savedSpeaker)&&<div className="border border-white/15 p-3">{!editing&&<button type="button" className={btn} onClick={()=>setSavedSpeaker(null)}>{t('Cancel')}</button>}<AdminMarketingLibrary key={(editing||savedSpeaker).id} section="media" speaker={editing||savedSpeaker}/></div>}
  {(activeQuery.isPending||speakers.isPending||media.isPending)&&<p>{t('Loading')}</p>}
  {[speakers.error,media.error].filter(Boolean).map((e,i)=><p key={i} role="alert" className="text-red-300">{e.message}</p>)}
  <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{rows.map(r=><article key={r.id} className="border border-white/15 bg-neutral-950 p-3 space-y-2">
   {!isSpeaker&&<Preview row={r} t={t}/>}
   {isSpeaker&&mediaRows.filter(m=>m.spokesperson_id===r.id&&m.purpose==='portrait'&&!m.archived).slice(0,1).map(m=><Preview key={m.id} row={m} t={t}/>)}
   <div className="flex justify-between gap-2 items-start"><div><h3 className="font-medium">{r.name}</h3><p className="text-xs text-white/60">{t(brands[r.brand])}{!isSpeaker&&' · '+t(languages[r.language])+' · '+t(purposes[r.purpose])}{r.archived&&' · '+t('Archived')}</p></div><button className={btn} disabled={!!form} onClick={()=>{if(isSpeaker)setSavedSpeaker(r);open(r);}}>{t('Edit')}</button></div>
   {r.description&&<p className="text-sm whitespace-pre-wrap">{r.description}</p>}
   {isSpeaker?<div className="space-y-1">{['appearance','wardrobe','setting'].map(k=>r[k]&&<p key={k} className="text-xs text-white/65">{t(k[0].toUpperCase()+k.slice(1))}: {r[k]}</p>)}{mediaRows.filter(m=>m.spokesperson_id===r.id&&!m.archived).map(m=><div key={m.id} className="border-t border-white/10 pt-2"><p className="text-xs">{t(purposes[m.purpose])} · {t(languages[m.language])} · {m.name}</p>{m.purpose!=='portrait'&&<Preview row={m} t={t}/>}</div>)}</div>:<p className="text-xs text-white/50">{speakerRows.find(s=>s.id===r.spokesperson_id)?.name||t('Unassigned')} · {t(r.vault_asset_id?'Vault':'Import file')}</p>}
  </article>)}</div>
  {!activeQuery.isPending&&!activeQuery.error&&!rows.length&&<p className="text-white/50 text-sm">{t(isSpeaker?'No spokespersons':'No media')}</p>}
 </section>;
}
