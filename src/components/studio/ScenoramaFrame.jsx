import React, { useRef } from 'react';
import { frameBox, centeredZoom, dragFrame, MAX_ZOOM } from './scenoramaFrame.js';

export default function ScenoramaFrame({ source, image, point, ratio, loaded, change, L, disabled }) {
  const drag = useRef(null);
  const box = ratio && frameBox(ratio, point);
  function start(e) {
    if (disabled || !box || !e.isPrimary || e.button !== 0) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    drag.current = { point, x:e.clientX, y:e.clientY, rect:el.getBoundingClientRect(), resize:e.target.hasAttribute('data-resize') };
  }
  function move(e) {
    const d = drag.current;
    if (!d || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    change(dragFrame(ratio, d.point, (e.clientX-d.x)/d.rect.width, (e.clientY-d.y)/d.rect.height, d.resize));
  }
  return <>
    <div className="flex justify-center bg-black">
      <div data-frame="" className="relative max-w-full touch-none select-none overflow-hidden"
        onPointerDown={start} onPointerMove={move} onLostPointerCapture={()=>{drag.current=null}}>
        <img ref={image} crossOrigin="anonymous" src={source.image_url} alt={source.title} draggable={false}
          className="block max-h-[46vh] max-w-full" onError={()=>loaded(-1)}
          onLoad={e=>loaded(e.target.naturalWidth/e.target.naturalHeight)}/>
        {ratio>0 && <div className="absolute cursor-move border-2 border-teal-300"
          style={{left:box.x*100+'%',top:box.y*100+'%',width:box.w*100+'%',height:box.h*100+'%',boxShadow:'0 0 0 200vw #0009'}}>
          <span data-resize="" className="absolute bottom-0 right-0 h-6 w-6 cursor-nwse-resize bg-teal-300"/>
        </div>}
      </div>
    </div>
    {ratio<0 && <p role="alert">{L('missing','Image inaccessible','Image unavailable')}</p>}
    <div className="flex items-center gap-2 py-2 text-sm">
      <b>16:9</b>
      <input className="min-w-0 flex-1 accent-teal-400" type="range" min="1" max={MAX_ZOOM} step=".01" aria-label="Zoom"
        disabled={disabled || !box} value={point.zoom} onChange={e=>change(centeredZoom(ratio,box,+e.target.value))}/>
      <output className="tabular-nums">{+point.zoom.toFixed(2)}×</output>
      <button type="button" disabled={disabled} onClick={()=>change({x:50,y:50,zoom:1})}>{L('resetFrame','Réinitialiser','Reset')}</button>
    </div>
  </>;
}
