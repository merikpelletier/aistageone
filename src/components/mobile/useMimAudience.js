import {useEffect, useMemo} from 'react';
import {readingClock, readingPoint} from '@/lib/mimAudience';
import {copyRequest} from './MimCopy';

// Analytics must never block opening a page or saving a bookmark.
export function useMimAudience(id, serial, locations, location) {
  const clock = useMemo(() => readingClock(data => {
    copyRequest(id,'pulse',{serial,data}).catch(() => {});
  }), [id,serial]);
  const point = useMemo(() => readingPoint(locations,location), [locations,location]);
  useEffect(() => {
    const visible = () => !document.hidden && document.hasFocus();
    const sync = () => clock.move(visible() ? point : null);
    const activity = () => { if (visible()) clock.activity(); };
    document.addEventListener('visibilitychange',sync);
    window.addEventListener('pagehide',clock.pause);
    window.addEventListener('pageshow',sync);
    window.addEventListener('focus',sync);
    window.addEventListener('blur',clock.pause);
    for (const event of ['keydown','pointerdown','wheel','touchstart'])
      window.addEventListener(event,activity,{passive:true});
    sync();
    return () => {
      document.removeEventListener('visibilitychange',sync);
      window.removeEventListener('pagehide',clock.pause);
      window.removeEventListener('pageshow',sync);
      window.removeEventListener('focus',sync);
      window.removeEventListener('blur',clock.pause);
      for (const event of ['keydown','pointerdown','wheel','touchstart'])
        window.removeEventListener(event,activity);
    };
  },[clock,point]);
  // Keep one timer across rapid page turns.
  useEffect(() => {
    const timer = setInterval(clock.flush,20000);
    return () => { clearInterval(timer); clock.pause(); };
  },[clock]);
}
