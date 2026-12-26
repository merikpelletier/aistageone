import React,{useState} from 'react';

const controls=[
  ['height','Taille','Height',170,80,240],
  ['build','Corpulence','Body build',0,-50,50],
  ['muscle','Musculature','Muscle definition',0,-50,50],
  ['shoulders','Largeur des épaules','Shoulder width',0,-50,50],
  ['waist','Tour de taille','Waist size',0,-50,50],
  ['hips','Largeur des hanches','Hip width',0,-50,50],
  ['legs','Longueur des jambes','Leg length',0,-50,50],
];
function settings(key) {
  let saved;
  try { if(key) saved=JSON.parse(localStorage.getItem(key)); } catch { /* Private browsing */ }
  return Object.fromEntries(controls.map(([id,,,initial,min,max])=>{
    const n=saved?.[id];
    return [id,Number.isInteger(n)&&n>=min&&n<=max?n:initial];
  }));
}

function Silhouette({value:v}) {
  const mass=v.build*.14, muscle=v.muscle*.06;
  const shoulder=19+v.shoulders*.12+muscle+mass*.45;
  const waist=14+mass+v.waist*.10;
  const hip=17+mass*.8+v.hips*.12;
  const pelvis=90-v.legs*.22;
  const elbow=pelvis-22;
  const arm=Math.max(4,8+mass*.4+muscle);
  const hand=Math.max(hip,waist,shoulder)+arm*.6+3;
  return <svg viewBox="0 0 140 260" className="h-[min(23dvh,12rem)] w-full" aria-hidden="true">
    {Array.from({length:25},(_,i)=><path key={i} d={`M8 ${250-10*i} h${i%5?5:14}`} stroke="currentColor" opacity=".5"/>)}
    <path d="M8 250 H132" stroke="currentColor" opacity=".4"/>
    <g transform={`translate(76 250) scale(${v.height/170}) translate(0 -170)`} fill="#99f6e4">
      <ellipse cy="11" rx="8.5" ry="11"/>
      {[1,-1].map(sign=><g key={sign} transform={`scale(${sign} 1)`}>
        <path d={`M0 18 H5 L6 24 L${shoulder} 29 Q${shoulder} 48 ${waist} ${elbow}
          L${hip} ${pelvis-6} Q${hip+1} ${pelvis+4} 14 ${(pelvis+160)/2}
          Q16 139 12 163 L16 169 H6 L5 134 L1 ${pelvis+5} H0 Z`}/>
        <path d={`M${shoulder-1} 33 L${hand} ${elbow} l3 28`} fill="none" stroke="#99f6e4" strokeWidth={arm} strokeLinecap="round"/>
      </g>)}
    </g>
  </svg>;
}

export default function MimBuild({storageKey,t}) {
  const [value,setValue]=useState(()=>settings(storageKey));
  const [failed,setFailed]=useState(false);
  function update(next) {
    setValue(next);
    try {
      localStorage.setItem(storageKey,JSON.stringify(next));
      setFailed(false);
    } catch { setFailed(true); }
  }
  const inches=Math.round(value.height/2.54);
  return <div className="space-y-4 p-4">
    <p className="text-sm">{t('build.help','Ajustez la silhouette de votre personnage. Les proportions sont relatives.','Adjust your character’s silhouette. Proportions are relative.')}</p>
    <div className="sticky top-0 z-10 rounded-xl bg-[#102422] text-teal-100">
      <Silhouette value={value}/>
    </div>
    {controls.map(([id,fr,en,,min,max])=>{
      const label=t('build.'+id,fr,en);
      const display=id==='height' ? `${value.height} cm · ${Math.floor(inches/12)}′ ${inches%12}″` : (value[id]>0?'+':'')+value[id];
      return <label key={id} className="block">
        <span className="flex flex-wrap justify-between gap-1 text-sm">{label}<span className="tabular-nums text-teal-200">{display}</span></span>
        <input type="range" className="h-8 w-full accent-teal-300" min={min} max={max} value={value[id]}
          aria-label={label} aria-valuetext={display} onChange={e=>update({...value,[id]:e.target.valueAsNumber})}/>
      </label>;
    })}
    <button type="button" className="rounded-lg border border-white/30 px-4 py-2" onClick={()=>update(settings())}>{t('build.reset','Réinitialiser','Reset')}</button>
    <p role="status" className="text-xs text-white/80">{failed?t('build.failed','Sauvegarde locale indisponible.','Local storage unavailable.'):
      t('build.local','Réglages enregistrés sur cet appareil pour cet exemplaire.','Settings saved on this device for this copy.')}</p>
  </div>;
}
