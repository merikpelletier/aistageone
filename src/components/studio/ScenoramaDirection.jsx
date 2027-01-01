import React,{useLayoutEffect,useRef} from 'react';
import {controls,cues} from './scenoramaDirection.js';

export function InlineText({view,input,...props}){
  const mirror=useRef();
  const sync=()=>{
    const el=input.current,layer=mirror.current;
    if(!layer||!el)return;
    layer.scrollTop=el.scrollTop;
    layer.scrollLeft=el.scrollLeft;
  };
  const annotated=!!view.tokens.length;
  useLayoutEffect(()=>{
    if(!annotated)return;
    const el=input.current,layer=mirror.current;
    const resize=()=>{
      const s=getComputedStyle(el);
      for(const prop of ['font','lineHeight','letterSpacing','wordSpacing','padding','wordBreak','tabSize','textAlign','textIndent','textTransform','fontKerning'])
        layer.style[prop]=s[prop];
      Object.assign(layer.style,{left:el.clientLeft+'px',top:el.clientTop+'px',width:el.clientWidth+'px',height:el.clientHeight+'px'});
      sync();
    };
    resize();
    const observer=new ResizeObserver(resize);
    observer.observe(el);
    return ()=>observer.disconnect();
  },[annotated]);
  useLayoutEffect(sync);
  let last=0;
  return <div className="relative">
    <textarea {...props} ref={input} value={view.display} onScroll={sync}
      style={annotated?{WebkitTextFillColor:'transparent',caretColor:'white'}:undefined}/>
    {annotated&&<div aria-hidden="true" ref={mirror} className="pointer-events-none absolute overflow-hidden whitespace-pre-wrap text-white"
      style={{overflowWrap:'break-word',boxSizing:'border-box'}}>
      {view.tokens.map(({start,end})=>{
        const before=view.display.slice(last,start);
        last=end;
        return <React.Fragment key={start}>{before}<span className="rounded bg-teal-900 text-teal-200">{view.display.slice(start,end)}</span></React.Fragment>;
      })}{view.display.slice(last)}{'\u200b'}
    </div>}
  </div>;
}

export function DirectionPanel({L,box,selected,apply,update,button,close}){
  const settings=box.tts_settings||{};
  return <section className="space-y-2 rounded border border-teal-300/40 bg-[#10191c] p-3 text-xs">
    <div className="flex items-center justify-between gap-2">
      <strong className="text-teal-200">{selected?L('replaceCue','Remplacer l’indication','Replace cue'):L('insertCue','Insérer au curseur','Insert at cursor')}</strong>
      <button type="button" className={button} onClick={close}>{L('done','Terminé','Done')}</button>
    </div>
    {[Object.keys(cues).slice(0,8),Object.keys(cues).slice(8)].map((keys,i)=>
      <div key={i} className="flex flex-wrap gap-1">{keys.map(key=>
        <button key={key} type="button" className={button+(selected?.key===key?' bg-teal-300 text-black':'')} onClick={()=>apply(key)}>
          {L('cue.'+key.replace(' ','_'),...cues[key])}
        </button>)}</div>)}
    {selected&&<button type="button" className={button} onClick={()=>apply(null)}>{L('removeCue','Supprimer l’indication','Remove cue')}</button>}
    <details>
      <summary className="cursor-pointer py-1 font-bold text-teal-200">{L('advanced','Réglages avancés du TTS · bloc actif','Advanced TTS settings · active block')}</summary>
      <div className="grid gap-2 py-2 sm:grid-cols-2">
        {Object.entries(controls).map(([key,[fr,en,min,max,initial]])=>{
          const n=settings[key]??initial;
          return <label key={key}>{L('tts.'+key,fr,en)} · {n.toFixed(2)}
            <input type="range" className="block w-full accent-teal-300" min={min} max={max} step={0.05} value={n}
              onChange={e=>update({tts_settings:{...settings,[key]:Number(e.target.value)}})}/>
          </label>;
        })}
      </div>
      <button type="button" className={button} onClick={()=>update({tts_settings:{}})}>{L('resetTts','Réinitialiser les réglages','Reset settings')}</button>
    </details>
    <p className="text-white/75">{L('cloneCues','Clonage en essai · La voix peut ignorer ou lire les balises à voix haute. Les curseurs restent réservés aux voix TTS prédéfinies.','Experimental cloning · The voice may ignore or read cues aloud. Sliders apply only to preset TTS voices.')}</p>
  </section>;
}
