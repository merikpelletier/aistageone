import React, {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {BarChart3, ChevronDown, RefreshCw} from 'lucide-react';
import {supabase} from '@/api/base44Client';
import {useAuth} from '@/lib/AuthContext';
import {useStudioTranslation} from '@/lib/useStudioTranslation';

const button='rounded-lg border border-white/20 px-3 py-2 text-sm hover:bg-white/10 disabled:opacity-40';
const row='flex flex-wrap items-center justify-between gap-2';
const percent=value=>value==null?'—':value+' %';

function Regions({regions,t,locale}) {
  // Natural Earth admin-1 representative points, never reader coordinates.
  const {data:points}=useQuery({queryKey:['mim-region-labels'],staleTime:Infinity,
    enabled:regions.length>0,queryFn:async()=>{
      const result=await fetch('/mim-regions.json');
      if(!result.ok)throw Error();
      return result.json();
    }});
  const names=new Intl.DisplayNames([locale],{type:'region'});
  const items=regions.map(({area,n})=>{
    const [country,region]=area.split('-');
    const [x,y,en,fr]=points?.[area]||[];
    const name=(locale==='fr-CA'?fr:null)||en||region;
    return {area,n,x,y,label:name+' · '+(names.of(country)||country)};
  });
  return <section className="mt-4">
    <h4 className="font-semibold">{t('area','Première lecture par région','First reading by region')}</h4>
    <p className="mt-1 text-xs leading-relaxed text-white/65">{t('areaInfo',
      'Régions approximatives. Seules celles qui regroupent au moins 3 exemplaires par MIM sont affichées. Les adresses IP ne sont pas enregistrées dans les statistiques.',
      'Approximate regions with at least 3 copies per MIM. IP addresses are not stored in analytics.')}</p>
    {!items.length ? <p className="mt-2 text-sm text-white/60">{t('noArea','Aucune région à afficher pour le moment.','No regions to display yet.')}</p> :
    <div className="mt-2 flex flex-wrap items-start gap-3">
      <svg className="min-w-0 flex-1 basis-80 rounded-lg bg-[#101d25]" viewBox="0 0 720 360" role="img"
        aria-label={t('map','Carte des régions de lecture','Map of reading regions')}>
        <image href="/mim-world.svg" width="720" height="360"/>
        {items.map(({area,n,x,y,label})=>x!=null&&<circle key={area} cx={x} cy={y}
          r={Math.min(16,4+Math.sqrt(n))} fill="#5eead4" fillOpacity=".85" stroke="#123e42" strokeWidth="2">
          <title>{label} · {n}</title></circle>)}
      </svg>
      <div className="max-h-52 min-w-0 flex-1 basis-56 overflow-auto">
        <table className="w-full text-left text-sm"><thead><tr className="text-white/60">
          <th>{t('region','Région','Region')}</th><th className="text-right">{t('copies','Exemplaires','Copies')}</th>
        </tr></thead><tbody>{items.map(item=><tr key={item.area} className="border-t border-white/10">
          <td className="py-2">{item.label}</td><td className="text-right tabular-nums">{item.n}</td>
        </tr>)}</tbody></table>
      </div>
    </div>}
  </section>;
}

function Report({book,select,offset,setOffset,t}) {
  const {user}=useAuth();
  const locale=t('locale','fr-CA','en-CA')==='fr-CA'?'fr-CA':'en-CA';
  const query=useQuery({queryKey:['mim-audience',user?.id,book,offset],gcTime:0,retry:1,
    enabled:!!user?.id,queryFn:async()=>{
      const {data,error}=await supabase.rpc('mim_audience',{p_book:book||null,p_offset:offset});
      if(error)throw error;
      return data;
    }});
  const {books=[],rows=[],regions=[]}=query.data||{};
  const sum=field=>books.reduce((s,b)=>s+Number(b[field]||0),0);
  const number=n=>n.toLocaleString(locale);
  const date=value=>value?new Date(value).toLocaleString(locale,{dateStyle:'medium',timeStyle:'short'}):'—';
  const duration=ms=>{
    const s=Math.floor(ms/1000);
    return s<60?s+' s':s<3600?Math.floor(s/60)+' min '+s%60+' s':Math.floor(s/3600)+' h '+Math.floor(s%3600/60)+' min';
  };
  const labels={
    copies:t('copies','Exemplaires','Copies'),covers:t('covers','Visites de couverture','Cover visits'),
    readers:t('readers','Exemplaires lus','Copies read'),sessions:t('sessions','Séances','Sessions'),
    active:t('active','Temps actif','Active time'),progress:t('progress','Progression','Progress'),
    last:t('last','Dernière lecture','Last read'),interactions:t('interactions','Interactions publiques','Public interactions')
  };
  const metrics=[
    [labels.copies,number(sum('copies'))],[labels.covers,number(sum('covers'))],
    [labels.readers,number(sum('readers'))],[labels.sessions,number(sum('sessions'))],
    [t('frequency','Séances par exemplaire lu','Sessions per copy read'),sum('readers')?
      (sum('sessions')/sum('readers')).toLocaleString(locale,{maximumFractionDigits:1}):'—'],
    [labels.active,duration(sum('active_ms'))],[labels.interactions,number(sum('interactions'))],
    [labels.last,date(books[0]?.last_read)]
  ];
  return <div className="mt-3 min-w-0 text-sm text-white">
    <div className={row}>
      {book&&select&&<button type="button" className={button} onClick={()=>select(null)}>← {t('all','Tous mes MIM','All my MIMs')}</button>}
      <strong className="min-w-0 break-words">{book?books[0]?.title:t('overall','Vue d’ensemble','Overview')}</strong>
      <button type="button" className={button+' inline-flex items-center gap-2'} disabled={query.isFetching}
        onClick={()=>query.refetch()}><RefreshCw size={14}/>{t('refresh','Actualiser','Refresh')}</button>
    </div>
    {query.isError?<p role="alert">{t('error','Statistiques indisponibles. Réessayez.','Statistics unavailable. Try again.')}</p>:
    query.isLoading?<p role="status">{t('loading','Chargement…','Loading…')}</p>:
    !books.length?<p className="mt-3 text-white/65">{t('empty','Aucun MIM à afficher.','No MIMs to display.')}</p>:<>
      <dl className="my-3 grid gap-2" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,145px),1fr))'}}>
        {metrics.map(([label,value])=><div key={label} className="rounded-lg bg-white/5 p-3">
          <dt className="text-xs text-white/70">{label}</dt><dd className="mt-1 font-semibold tabular-nums text-teal-200">{value}</dd>
        </div>)}
      </dl>
      <p className="text-xs leading-relaxed text-white/65">{t('method',
        'Seuls les exemplaires enregistrés sont comptés, séparément pour chaque MIM. Les visites de couverture ne sont pas des lectures. Après 30 min de pause, une nouvelle séance commence. Le temps actif exclut les onglets masqués et s’arrête après 2 min sans activité.',
        'Only registered copies are counted, separately for each MIM. Cover visits are not reads. A new session starts after 30 min away. Active time excludes hidden tabs and pauses after 2 min of inactivity.')}</p>
      <p className="mt-1 text-xs leading-relaxed text-white/65">{t('scope',
        'La progression indique la page la plus avancée atteinte, avec une moyenne par publication. Les interactions comptent les notes publiques, questions et réponses encore publiées, même antérieures au suivi des lectures.',
        'Progress shows the furthest page reached, averaged per title. Interactions count published public notes, questions and replies, including those predating reading analytics.')}</p>
      {book?<section className="mt-4">
        <h4 className="mb-2 font-semibold">{t('detail','Par exemplaire','By copy')}</h4>
        {!rows.length?<p>{t('noCopies','Aucun exemplaire enregistré.','No registered copies.')}</p>:
        <div className="max-h-80 overflow-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="sticky top-0 bg-neutral-900"><tr>{[t('serial','N° abrégé','Short ID'),labels.sessions,labels.active,labels.progress,labels.last,labels.interactions]
              .map(label=><th key={label} className="px-2 py-2 font-medium text-white/70">{label}</th>)}</tr></thead>
            <tbody>{rows.map((r,i)=><tr key={i} className="border-b border-white/10">
              {[r.code,r.sessions,duration(r.active_ms),percent(r.progress),date(r.last_read),r.interactions].map((v,k)=>
                <td key={k} className="whitespace-nowrap px-2 py-3">{v}</td>)}</tr>)}</tbody>
          </table>
        </div>}
        {sum('copies')>25&&<div className={row+' mt-2'}>
          <button type="button" disabled={!offset} className={button} onClick={()=>setOffset(offset-25)}>← {t('prev','Précédent','Previous')}</button>
          <span>{offset+1}–{offset+rows.length} / {sum('copies')}</span>
          <button type="button" disabled={offset+25>=sum('copies')} className={button} onClick={()=>setOffset(offset+25)}>{t('next','Suivant','Next')} →</button>
        </div>}
      </section>:<section className="mt-4">
        <h4 className="font-semibold">{t('titles','Par publication','By publication')}</h4>
        {books.map(b=><button type="button" className={row+' w-full border-b border-white/10 py-3 text-left hover:bg-white/5'} key={b.id} onClick={()=>select(b.id)}>
          <span className="break-words text-teal-200">{b.title} →</span>
          <span className="text-xs">{labels.readers} {b.readers} · {labels.sessions} {b.sessions} · {labels.progress} {percent(b.progress)}</span>
        </button>)}
      </section>}
      <Regions regions={regions} t={t} locale={locale}/>
    </>}
  </div>;
}

export default function MimAudience({dossierId}) {
  const translate=useStudioTranslation();
  const t=(key,fr,en)=>translate('mim.audience.'+key,{fr,en});
  const [open,setOpen]=useState(false);
  const [selected,setSelected]=useState(null);
  const [offset,setOffset]=useState(0);
  return <section className="my-3 min-w-0 rounded-xl border border-white/15 bg-neutral-950 p-4 text-white">
    <button type="button" className={row+' w-full text-left font-semibold'} aria-expanded={open} onClick={()=>setOpen(!open)}>
      <span className="inline-flex items-center gap-2"><BarChart3 size={18} className="text-teal-300"/>
        {dossierId?t('title','Gérer mon MIM · Audience','Manage my MIM · Audience'):t('dashboard','Audience de mes MIM','My MIM audience')}</span>
      <ChevronDown size={17} className={open?'rotate-180':''}/>
    </button>
    {open&&<Report book={dossierId||selected} t={t} offset={offset} setOffset={setOffset}
      select={dossierId?null:id=>{setOffset(0);setSelected(id);}}/>}
  </section>;
}
