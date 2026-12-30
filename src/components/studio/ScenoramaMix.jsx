import React, { useEffect, useRef } from 'react';
import { mixPosition } from './scenoramaMix.js';

function Layer({ item, time, playing, speech, onError }) {
  const ref = useRef(null);
  const failed = useRef(false);
  useEffect(() => {
    const el = ref.current;
    return () => el.pause();
  }, []);
  useEffect(() => {
    const el = ref.current;
    const sync = () => {
      const pos = mixPosition(item, time, el.duration || Infinity, speech);
      if (!playing || !pos) {
        el.pause();
        return;
      }
      if (failed.current) return;
      // Wait for a seekable media timeline before playing an excerpt.
      if (!el.readyState && (item.sourceIn || item.sourceOut)) return;
      el.volume = pos.volume;
      if (
        el.readyState &&
        (el.paused ||
          el.currentTime < (item.sourceIn || 0) ||
          el.currentTime >= (item.sourceOut || Infinity) ||
          Math.abs(el.currentTime - pos.offset) > 0.12)
      )
        el.currentTime = pos.offset;
      if (el.paused)
        el.play().catch((error) => {
          if (error.name !== 'AbortError' && ref.current) {
            failed.current = true;
            onError?.();
          }
        });
    };
    if (!playing) failed.current = false;
    sync();
    el.addEventListener('loadedmetadata', sync);
    return () => el.removeEventListener('loadedmetadata', sync);
  }, [item, time, playing, speech, onError]);
  return (
    <audio
      ref={ref}
      src={item.url}
      loop={item.loop && !item.sourceIn && !item.sourceOut}
      preload="metadata"
      onError={() => {
        failed.current = true;
        onError?.();
      }}
    />
  );
}

export default function ScenoramaMix({ mix, time, playing, onError }) {
  return (
    mix?.tracks.map((item) => (
      <Layer key={item.id + item.url} {...{ item, time, playing, onError }} speech={mix.speech} />
    )) ?? null
  );
}
