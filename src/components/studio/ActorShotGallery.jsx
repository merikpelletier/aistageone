import React,{useState} from 'react';
import {formats,angles} from './scenoramaActorShots.js';

const pageSize=4;
const emptyFilters={format:'',angle:'',search:''};
const fold=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();

export default function ActorShotGallery({shots,shot,onSelect,label,shotName,L,button,field,checkerboard}) {
  // Browsing or filtering never changes the active shot.
  const [filters,setFilters]=useState(emptyFilters);
  const [requestedPage,setPage]=useState(()=>Math.max(0,Math.floor(shots.indexOf(shot)/pageSize)));
  const query=fold(filters.search);
  const filtered=filters.format || filters.angle || query;
  const matches=filtered ? shots.filter(s=>
    (!filters.format || filters.format===s.shot) && (!filters.angle || filters.angle===s.angle) &&
    (!query || fold([label(formats,s.shot),label(angles,s.angle),s.expression,s.pose,s.gaze,s.costume,s.lighting,s.action].join(' ')).includes(query))
  ) : shots;
  const pageCount=Math.ceil(matches.length/pageSize);
  const page=Math.max(0,Math.min(requestedPage,pageCount-1));
  const visible=matches.slice(page*pageSize,(page+1)*pageSize);
  function filterBy(key,value){
    setFilters(current=>({...current,[key]:value}));
    setPage(0);
  }
  function resetGallery(){
    setFilters(emptyFilters);
    setPage(Math.max(0,Math.floor(shots.indexOf(shot)/pageSize)));
  }
  return <>
      {shots.length>pageSize && <div className="space-y-1.5">
        <div className="grid grid-cols-2 gap-1.5">
          {[[formats,'format',L('allFramings','Cadrages','Framing')],[angles,'angle',L('allAngles','Angles','Angles')]].map(([options,key,title])=>
            <select key={key} aria-label={title} className={field+' w-full min-w-0 text-xs'} value={filters[key]}
              onChange={e=>filterBy(key,e.target.value)}>
              <option value="">{title}</option>
              {options.filter(([v])=>shots.some(s=>s[key==='format'?'shot':'angle']===v)).map(([v])=>
                <option key={v} value={v}>{label(options,v)}</option>)}
            </select>)}
        </div>
        <input type="search" className={field+' block w-full min-w-0 text-xs'} value={filters.search}
          aria-label={L('findActorShot','Chercher un plan','Find a shot')}
          placeholder={L('shotSearchHint','Expression, costume, action…','Expression, wardrobe, action…')}
          onChange={e=>filterBy('search',e.target.value)}/>
        <div className="flex items-center justify-between gap-1 text-xs">
          <span aria-live="polite">{matches.length} / {shots.length} {L('shotCount','plans','shots')}</span>
          {filtered && <button type="button" className="text-teal-200 underline" onClick={resetGallery}>
            {L('clearShotFilters','Tout voir','Show all')}
          </button>}
        </div>
      </div>}
      {!matches.length && <p className="text-xs text-white/75">{L('noShotMatches','Aucun plan ne correspond.','No matching shots.')}</p>}
      <div className="grid min-w-0 grid-cols-2 gap-1.5">
        {visible.map(s=>
          <button type="button" key={s.id} aria-pressed={s.id===shot?.id} title={shotName(s)}
            className="flex min-w-0 flex-col items-center border border-white/20 bg-[#303940] p-1 text-xs leading-tight aria-pressed:border-[#23c7be] aria-pressed:bg-[#154543]"
            onClick={()=>onSelect(s.id)}>
            <img alt="" src={s.image_url} style={checkerboard} className="h-20 w-full min-w-0 object-contain"/>
            <span className="w-full whitespace-normal break-words pt-1"><strong>{label(formats,s.shot)}</strong><br/>{label(angles,s.angle)}</span>
          </button>)}
      </div>
      {pageCount>1 && <div className="flex items-center justify-between gap-1">
        <button type="button" className={button} disabled={!page} onClick={()=>setPage(page-1)}
          aria-label={L('prevShots','Plans précédents','Previous shots')}>←</button>
        <select className={field+' min-w-0 text-xs'} value={page} onChange={e=>setPage(Number(e.target.value))}
          aria-label={L('shotsPage','Page de plans','Shot page')}>
          {Array.from({length:pageCount},(_,n)=><option key={n} value={n}>{n+1} / {pageCount}</option>)}
        </select>
        <button type="button" className={button} disabled={page===pageCount-1} onClick={()=>setPage(page+1)}
          aria-label={L('nextShots','Plans suivants','Next shots')}>→</button>
      </div>}
      {shot && !visible.includes(shot) && <button type="button" className="w-full break-words text-left text-xs text-teal-200 underline" onClick={resetGallery}>
        {L('selectedShot','Revoir le plan actif','Show active shot')} · {label(formats,shot.shot)} · {label(angles,shot.angle)}
      </button>}
      {!shot && <p role="alert">{L('missingActorShot','Choisis un plan disponible.','Choose an available shot.')}</p>}
      {!checkerboard && visible.includes(shot) && shot?.expression && <p className="break-words text-xs text-teal-100">{shot.expression}</p>}
  </>;
}
