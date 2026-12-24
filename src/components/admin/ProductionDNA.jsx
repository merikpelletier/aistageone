import React,{useState,useRef,useEffect} from 'react';
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {Palette,AudioLines,Users,Clapperboard,Layers,Box,LampDesk,Quote,Share2,Plus,Search,Archive,X,ArrowUpRight} from 'lucide-react';
import {supabase} from '@/api/base44Client';
import {brands} from '@/lib/marketingPublishing';
import './ProductionDNA.css';

const sectors=[
  ['visual',Palette,'Visual identity','Identité visuelle','Logos, colors, fonts','Logos, couleurs, typographies'],
  ['sound',AudioLines,'Sound identity','Identité sonore','Music, jingles, sound effects','Musiques, jingles, effets sonores'],
  ['people',Users,'Spokespeople','Porte-parole','Characters, voices, wardrobe, gestures','Personnages, voix, costumes, attitudes'],
  ['motion',Clapperboard,'Video branding','Habillage vidéo','Intros, transitions, animated logos','Génériques, transitions, signatures animées'],
  ['graphics',Layers,'Graphic elements','Habillage graphique','Frames, banners, titles, subtitles','Cadres, bandeaux, titres, sous-titres'],
  ['products',Box,'Products','Produits','Screenshots, demos, presentations','Captures, démonstrations, présentations'],
  ['sets',LampDesk,'Sets','Décors','Studios, environments, lighting','Studios, environnements, éclairages'],
  ['messages',Quote,'Messaging','Messages','Taglines, selling points, calls to action','Signatures, arguments, appels à l’action'],
  ['distribution',Share2,'Distribution','Distribution','Links, QR codes, contact details','Liens, codes QR, coordonnées'],
];
const table='marketing_production_dna';
const sources={
  vault:['vault_asset','id,name,media_type,url'],
  media:['marketing_media','id,name,media_type,vault_asset_id,storage_path,language'],
  person:['marketing_spokespersons','id,name,description,appearance,wardrobe,setting']
};
const types={vault:['Vault','Voûte'],media:['Marketing media','Médiathèque marketing'],person:['Spokesperson','Porte-parole'],text:['Text','Texte'],link:['Link','Lien'],rule:['Usage rule','Règle d’utilisation']};
const languages={both:['All languages','Toutes les langues'],fr:['French','Français'],en:['English','Anglais']};
const blank=(sector,kind)=>({sector,kind,source_id:null,name:'',language:'both',body:'',usage_notes:''});
const options=(dict,L)=>Object.entries(dict).map(([key,labels])=><option key={key} value={key}>{L(...labels)}</option>);
function https(value){
  try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}
}
async function read(q){
  const {data,error}=await q;
  if(error)throw error;
  return data;
}
function source(kind,user,brand){
  const [name,fields]=sources[kind];
  let q=supabase.from(name).select(fields);
  if(kind==='vault')return q.eq('created_by_id',user.id);
  q=q.in('brand',[brand,'both']).eq('archived',false);
  return kind==='media'?q.eq('authorized',true):q;
}

function Preview({item,user,brand,L}){
  const q=useQuery({queryKey:['production-source',user.id,brand,item.kind,item.source_id],staleTime:600000,queryFn:async()=>{
    let data=await read(source(item.kind,user,brand).eq('id',item.source_id).single());
    if(item.kind==='media'){
      if(data.storage_path){
        const signed=await read(supabase.storage.from('marketing-private').createSignedUrl(data.storage_path,1800));
        data={...data,url:signed.signedUrl};
      }else data=await read(source('vault',user,brand).eq('id',data.vault_asset_id).single());
    }
    return data;
  }});
  if(q.isPending)return <small>…</small>;
  if(q.isError)return <small role="alert">{L('Source unavailable','Source indisponible')}</small>;
  const a=q.data,url=https(a.url);
  if(item.kind==='person')return <div>{[a.name,a.description,a.appearance,a.wardrobe,a.setting].filter(Boolean).map((v,i)=><p key={i}>{String(v)}</p>)}</div>;
  if(!url)return <small>{L('Source unavailable','Source indisponible')}</small>;
  return <div className="dnaPreview">
    {a.media_type==='image'?<img src={url} loading="lazy" alt={item.name}/>:a.media_type==='audio'?<audio src={url} controls preload="none"/>:a.media_type==='video'?<video src={url} controls preload="metadata"/>:null}
    <a href={url} target="_blank" rel="noreferrer">{L('Open source','Ouvrir la source')} <ArrowUpRight size={15}/></a>
  </div>;
}

function Picker({kind,user,brand,onPick,L}){
  const [search,setSearch]=useState(''),[page,setPage]=useState(0);
  const q=useQuery({queryKey:['dna-picker',user.id,brand,kind,search,page],queryFn:()=>{
    let req=source(kind,user,brand);
    if(search.trim())req=req.ilike('name','%'+search.trim()+'%');
    return read(req.order(kind==='vault'?'updated_date':'created_at',{ascending:false}).order('id').range(page*12,page*12+12));
  }});
  return <div className="dnaPicker">
    <input type="search" aria-label={L('Find a source','Chercher une source')} placeholder={L('Search by name','Chercher par nom')} value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}/>
    {q.isError?<p role="alert">{L('Could not load sources','Chargement impossible')}</p>:q.isPending?<p>…</p>:!q.data.length?<p>{L('No results','Aucun résultat')}</p>:null}
    <div className="dnaChoices">{q.data?.slice(0,12).map(a=><button type="button" key={a.id} onClick={()=>onPick(a)}>
      {a.media_type==='image'&&https(a.url)?<img loading="lazy" alt="" src={a.url}/>:null}
      <span>{a.name||a.media_type}<small>{a.media_type} {a.language?.toUpperCase()}</small></span>
    </button>)}</div>
    <div className="dnaRow"><button type="button" disabled={!page} onClick={()=>setPage(page-1)}>← {L('Previous','Précédent')}</button><small>{page+1}</small>
    <button type="button" disabled={q.data?.length!==13} onClick={()=>setPage(page+1)}>{L('Next','Suivant')} →</button></div>
  </div>;
}

function Editor({initial,brand,user,L,save,close,busy,error}){
  const [item,setItem]=useState(initial);
  const dialog=useRef(null);
  useEffect(()=>{dialog.current.showModal();},[]);
  const field=(name,value)=>setItem(old=>({...old,[name]:value}));
  const linked=!!sources[item.kind];
  const ready=item.name.trim()&&(linked?item.source_id:item.kind==='link'?https(item.body):item.body.trim());
  return <dialog className="dnaModal" ref={dialog} onCancel={e=>{e.preventDefault();if(!busy)close();}} aria-labelledby="dnaHeading">
    <form onSubmit={e=>{e.preventDefault();if(ready&&!busy)save(item);}}>
      <div className="dnaRow"><h3 id="dnaHeading">{item.id?L('Edit resource','Modifier la ressource'):L('Add resource','Ajouter une ressource')} · {brands[brand]}</h3>
        <button type="button" aria-label={L('Close','Fermer')} disabled={busy} onClick={close}><X size={18}/></button></div>
      <fieldset disabled={busy}>
        <div className="dnaPair">
          <label>{L('Section','Secteur')}<select value={item.sector} onChange={e=>field('sector',e.target.value)}>{sectors.map(([key,,en,fr])=><option key={key} value={key}>{L(en,fr)}</option>)}</select></label>
          <label>{L('Type','Type')}<select disabled={!!item.id} value={item.kind} onChange={e=>setItem(blank(item.sector,e.target.value))}>{options(types,L)}</select></label>
        </div>
        {linked&&!item.source_id?<Picker key={item.kind} {...{user,brand,L}} kind={item.kind} onPick={a=>setItem({...item,source_id:a.id,name:(a.name||a.media_type||'').slice(0,200),language:a.language||'both'})}/>:<>
          {linked&&<><Preview {...{item,user,brand,L}}/>{!item.id&&<button type="button" onClick={()=>setItem(blank(item.sector,item.kind))}>{L('Change source','Changer la source')}</button>}</>}
          <div className="dnaPair">
            <label>{L('Name','Nom')}<input required maxLength={200} value={item.name} onChange={e=>field('name',e.target.value)}/></label>
            <label>{L('Language','Langue')}<select value={item.language} onChange={e=>field('language',e.target.value)}>{options(languages,L)}</select></label>
          </div>
          {item.kind==='link'?<label>URL HTTPS<input type="url" required placeholder="https://" maxLength={2048} value={item.body} onChange={e=>field('body',e.target.value)}/></label>:!linked&&<label>{L(...types[item.kind])}<textarea required rows={5} maxLength={12000} value={item.body} onChange={e=>field('body',e.target.value)}/></label>}
          {item.kind!=='rule'&&<label>{L('Usage instructions and rights','Consignes d’utilisation et droits')}<textarea rows={3} maxLength={6000} value={item.usage_notes} onChange={e=>field('usage_notes',e.target.value)}/></label>}
        </>}
      </fieldset>
      {error}
      <div className="dnaRow"><button type="button" disabled={busy} onClick={close}>{L('Cancel','Annuler')}</button>
      <button type="submit" className="dnaPrimary" disabled={!ready||busy}>{busy?'…':L('Save','Enregistrer')}</button></div>
    </form>
  </dialog>;
}

export default function ProductionDNA({user,lang,t}){
  const L=(en,fr)=>{const translation=t(en);return lang==='fr'&&translation===en?fr:translation;};
  const [brand,setBrand]=useState('sckript'),[sector,setSector]=useState('visual'),[editor,setEditor]=useState(null);
  const [archive,setArchive]=useState(false),[search,setSearch]=useState('');
  const qc=useQueryClient();
  const cache=['production-dna',user.id,brand];
  const q=useQuery({queryKey:cache,queryFn:async()=>{
    const rows=[];
    for(let start=0;;start+=200){
      const page=await read(supabase.from(table).select('*').eq('brand',brand).order('created_at',{ascending:false}).order('id').range(start,start+199));
      rows.push(...page);
      if(page.length<200)return rows;
    }
  }});
  const write=useMutation({mutationFn:async({item,archived})=>{
    const {id,revision,sector,name,body,usage_notes,language,kind,source_id}=item;
    const fields={name:name.trim(),body:kind==='link'?body.trim():body,usage_notes,language,sector};
    const req=id?supabase.from(table).update({...((archived===undefined)?fields:{archived}),revision:crypto.randomUUID()}).eq('id',id).eq('brand',brand).eq('revision',revision)
      :supabase.from(table).insert({...fields,brand,kind,source_id});
    return read(req.select('*').single());
  },onSuccess:async data=>{
    qc.setQueryData(cache,old=>[data,...(old||[]).filter(x=>x.id!==data.id)]);
    setSector(data.sector);setSearch('');setEditor(null);
    if(!data.archived)setArchive(false);
    await qc.invalidateQueries({queryKey:cache});
  }});
  const error=write.error&&<p role="alert">{write.error.code==='23505'?L('Already linked in this section.','Cette source est déjà dans ce secteur.'):L('Save failed. Refresh and check source access.','Échec de l’enregistrement. Actualise et vérifie l’accès à la source.')}</p>;
  function open(item){write.reset();setEditor(item);}
  const list=(q.data||[]).filter(x=>x.archived===archive);
  const selected=sectors.find(s=>s[0]===sector);
  const shown=list.filter(x=>x.sector===sector&&[x.name,x.body,x.usage_notes].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  const choose=id=>{setSector(id);setSearch('');write.reset();};
  const counts=id=>list.filter(x=>x.sector===id).length;
  const add=kind=>open(blank(sector,kind));
  const busy=write.isPending;
  return <section className="dna" data-production-dna>
    <header className="dnaRow">
      <h2>{L('Production DNA','ADN de production')}</h2>
      <div className="dnaControls">
        <select aria-label={L('Brand','Marque')} disabled={busy} value={brand} onChange={e=>{setBrand(e.target.value);setArchive(false);choose('visual');}}>
          {['sckript','aistage','leplateau'].map(k=><option key={k} value={k}>{brands[k]}</option>)}
        </select>
        <button aria-pressed={archive} disabled={busy} onClick={()=>{setArchive(!archive);choose(sector);}}><Archive size={16}/>{archive?L('Back to active','Retour aux actifs'):L('Archives','Archives')}</button>
      </div>
    </header>
    {q.isError?<p role="alert">{L('Unable to load library','Impossible de charger la bibliothèque')} <button onClick={()=>q.refetch()}>{L('Retry','Réessayer')}</button></p>:q.isPending?<p>{L('Loading','Chargement…')}</p>:
    <div className="dnaLayout">
      <nav aria-label={L('Sections','Secteurs')}>
        {sectors.map(([id,Icon,en,fr])=><button key={id} disabled={busy} aria-pressed={sector===id} onClick={()=>choose(id)}><Icon size={18}/><span>{L(en,fr)}</span><small>{counts(id)}</small></button>)}
      </nav>
      <div className="dnaPanel">
        <div className="dnaRow"><div><h3>{L(selected[2],selected[3])}</h3><small>{L(selected[4],selected[5])}</small></div>
          {!archive&&<button className="dnaPrimary" disabled={busy} onClick={()=>add(({messages:'text',distribution:'link',people:'person'})[sector]||'vault')}><Plus size={18}/>{L('Add','Ajouter')}</button>}
        </div>
        {!archive&&<div className="dnaControls">
          <button disabled={busy} onClick={()=>add('rule')}>＋ {L('Usage rule','Règle d’utilisation')}</button>
          {sector!=='messages'&&<button disabled={busy} onClick={()=>add('text')}>＋ {L('Text','Texte')}</button>}
          {sector!=='distribution'&&<button disabled={busy} onClick={()=>add('link')}>＋ {L('Link','Lien')}</button>}
        </div>}
        {counts(sector)>0&&<label className="dnaSearch"><Search size={16}/><input type="search" aria-label={L('Search section','Rechercher dans ce secteur')} placeholder={L('Search section','Rechercher dans ce secteur')} value={search} onChange={e=>setSearch(e.target.value)}/></label>}
        {!editor&&error}
        {!shown.length&&<div className="dnaEmpty">{search?L('No results','Aucun résultat'):archive?L('No archived items here','Aucune archive dans ce secteur'):L('No resources yet. Choose Add to link an existing source or write a new entry.','Aucune ressource ici. Choisis Ajouter pour rattacher une source ou créer une fiche.')}</div>}
        <div className="dnaCards">
          {[...shown].sort((a,b)=>Number(b.kind==='rule')-Number(a.kind==='rule')).map(item=><article key={item.id} className={item.kind==='rule'?'dnaRule':''}>
            <small>{L(...types[item.kind])} · {L(...languages[item.language])}</small>
            <h4>{item.name}</h4>
            {sources[item.kind]&&<Preview {...{item,user,brand,L}}/>}
            {item.kind==='link'&&https(item.body)?<a target="_blank" rel="noreferrer" href={https(item.body)}>{item.body} ↗</a>:item.body&&<p>{item.body}</p>}
            {item.usage_notes&&<p className="dnaNotes">{item.usage_notes}</p>}
            <footer className="dnaControls">
              {!archive&&<button disabled={busy} onClick={()=>open(item)}>{L('Edit','Modifier')}</button>}
              <button disabled={busy} onClick={()=>write.mutate({item,archived:!archive})}>{archive?L('Restore','Restaurer'):L('Archive','Archiver')}</button>
            </footer>
          </article>)}
        </div>
      </div>
    </div>}
    {editor&&<Editor initial={editor} {...{user,brand,L,busy,error}} close={()=>open(null)} save={item=>write.mutate({item})}/>}
  </section>;
}
