import React, { useEffect, useRef, useState } from 'react';
import { visibleShots } from './scenoramaPlayback.js';

export function DirectedFrame({track,time}) {
  return <div data-directed-frame="" className="relative aspect-video w-full overflow-hidden bg-black">
    {visibleShots(track,time).map(({url,x,y,zoom,alpha},i)=>
      <img key={i} src={url} alt="" className="absolute inset-0 h-full w-full object-cover"
        style={{opacity:alpha,objectPosition:x+'% '+y+'%',transformOrigin:x+'% '+y+'%',transform:'scale('+zoom+')'}}/>)}
  </div>;
}

export function DirectionPreview({track,url}) {
  const audio=useRef(null);
  const [time,seek]=useState(0);
  const [playing,play]=useState(false);
  useEffect(()=>{
    if(!playing) return;
    let frame;
    const zero=performance.now()-time*1000;
    function tick(){
      const now=audio.current?.currentTime ?? (performance.now()-zero)/1000;
      seek(now);
      if(!url && now>=track.duration) play(false);
      else frame=requestAnimationFrame(tick);
    }
    tick();
    return ()=>cancelAnimationFrame(frame);
  },[playing,url,track.duration]);
  return <div className="w-full">
    <DirectedFrame track={track} time={time}/>
    {url ? <audio ref={audio} src={url} controls className="mt-2 w-full" onPlay={()=>play(true)}
      onPause={()=>play(false)} onSeeked={e=>seek(e.target.currentTime)}/> :
      <div className="flex gap-2"><button type="button" onClick={()=>{if(time>=track.duration)seek(0);play(!playing)}}>{playing?'Ⅱ':'▶'}</button>
      <input className="flex-1" aria-label="Position" type="range" min="0" max={track.duration} value={time} step=".01" onChange={e=>{play(false);seek(+e.target.value)}}/></div>}
  </div>;
}
