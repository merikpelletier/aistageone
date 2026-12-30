import React from 'react';
import { visibleShots } from './scenoramaPlayback.js';

export function DirectedFrame({track,time}) {
  return <div data-directed-frame="" className="relative aspect-video w-full overflow-hidden bg-black">
    {visibleShots(track,time).map(({url,x,y,zoom,alpha},i)=>
      <img key={i} src={url} alt="" className="absolute inset-0 h-full w-full object-cover"
        style={{opacity:alpha,objectPosition:x+'% '+y+'%',transformOrigin:x+'% '+y+'%',transform:'scale('+zoom+')'}}/>)}
  </div>;
}
