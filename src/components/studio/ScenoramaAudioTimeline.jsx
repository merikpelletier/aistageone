import React, { useState, useEffect, useRef, useMemo } from 'react';
import { moveSound, scopeClock } from './scenoramaMix.js';

const pct = (x) => Math.min(100, Math.max(0, x * 100)) + '%';
const seconds = (x) => Math.round(x * 100) / 100;
const btn = 'border border-white/25 px-2 py-1 hover:border-teal-300 disabled:opacity-40';
const rail = 'relative h-10 overflow-hidden bg-black/50 border border-white/20 select-none touch-none';
const ratio = (e) => {
  const box = e.currentTarget.getBoundingClientRect();
  return Math.max(0, Math.min(1, (e.clientX - box.left) / box.width));
};
function needle(x) {
  return <span className="absolute inset-y-0 w-0.5 bg-white pointer-events-none" style={{ left: pct(x) }} />;
}
export function SpeechRuler({ time, duration, cues, go, L }) {
  if (!duration) return null;
  return (
    <div>
      <div className="flex justify-between tabular-nums">
        <span>{L('speechGuide', 'Voix · segment', 'Voice · segment')}</span>
        <span>
          {time.toFixed(2)} / {duration.toFixed(2)} s
        </span>
      </div>
      <div
        className={rail + ' cursor-crosshair'}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          go(ratio(e) * duration);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) go(ratio(e) * duration);
        }}
      >
        {cues.map(({ start, end }, i) => (
          <span
            key={i}
            className="absolute inset-y-2 bg-sky-400/40 border-r border-black"
            style={{ left: pct(start / duration), width: pct((end - start) / duration) }}
          />
        ))}
        {needle(time / duration)}
      </div>
    </div>
  );
}

// Decode on demand only. No upload or modification of the source.
function useWave(url, enabled) {
  const [wave, set] = useState(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function read() {
      const response = await fetch(url, { signal });
      if (!response.ok || Number(response.headers.get('content-length')) > 48000000) throw Error();
      const bytes = await response.arrayBuffer();
      if (signal.aborted || bytes.byteLength > 48000000) throw Error();
      const context = new OfflineAudioContext(1, 1, 16000);
      const audio = await context.decodeAudioData(bytes);
      if (signal.aborted) return;
      const samples = audio.getChannelData(0);
      const peaks = Array.from({ length: 480 }, (_, i) => {
        let max = 0;
        for (let j = Math.floor((i * samples.length) / 480); j < ((i + 1) * samples.length) / 480; j++)
          max = Math.max(max, Math.abs(samples[j]));
        return max;
      });
      const scale = 19 / Math.max(0.01, ...peaks);
      set({
        duration: audio.duration,
        path: peaks.map((v, i) => 'M' + i + ' ' + (20 - v * scale) + 'V' + (20 + v * scale)).join(''),
      });
    }
    read().catch(() => {
      if (!signal.aborted) set({ failed: true });
    });
    return () => controller.abort();
  }, [url, enabled]);
  return wave;
}

export default function AudioTimeline({
  item,
  act,
  sid,
  clip,
  edits,
  time,
  duration,
  patch,
  go,
  stop,
  L,
  number,
}) {
  const { origin, span } = useMemo(
    () => scopeClock(item, act, sid, clip, duration, edits),
    [item, act, sid, clip, duration, edits],
  );
  const [open, show] = useState(false);
  const wave = useWave(item.url, open);
  const [metadata, setMetadata] = useState(0);
  const length = metadata || wave?.duration || 0;
  const first = item.sourceIn || 0,
    last = length ? Math.min(length, item.sourceOut || length) : item.sourceOut || 0;
  const cursor = time - origin;
  const end = Math.min(span, item.end || span, !item.loop && last ? item.start + last - first : Infinity);
  const drag = useRef(null);
  function move(e) {
    if (!drag.current) return;
    const { offset, initial } = drag.current;
    patch(moveSound(initial, ratio(e) * span - offset, span));
  }
  function trim(e) {
    if (!drag.current) return;
    const x = seconds(ratio(e) * length);
    if (drag.current.left) patch({ sourceIn: Math.max(0, Math.min(x, seconds(last - 0.01))) });
    else patch({ sourceOut: x >= seconds(length) ? 0 : Math.max(x, seconds(first + 0.01)) });
  }
  function release() {
    drag.current = null;
  }
  const visible = item.start + origin >= 0 && item.start + origin < duration;
  return (
    <>
      <audio
        preload="metadata"
        src={item.url}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.target.duration)) setMetadata(e.target.duration);
        }}
      />
      {span > 0 && (
        <div className="space-y-1">
          <div className="flex justify-between">
            <span>{L('slideAudio', 'Glisser pour placer', 'Drag to position')}</span>
            <span>
              {seconds(item.start)} / {seconds(span)} s
            </span>
          </div>
          <div
            className={rail + ' cursor-ew-resize'}
            onPointerDown={(e) => {
              stop();
              e.currentTarget.setPointerCapture(e.pointerId);
              const at = ratio(e) * span;
              drag.current = { initial: item, offset: at >= item.start && at < end ? at - item.start : 0 };
              move(e);
            }}
            onPointerMove={move}
            onLostPointerCapture={release}
            onPointerUp={release}
            onPointerCancel={release}
          >
            <span
              className="absolute inset-y-1 border-x-2 border-teal-200 bg-teal-600/70"
              style={{ left: pct(item.start / span), width: pct((end - item.start) / span), minWidth: 4 }}
            />
            {needle(cursor / span)}
          </div>
          <div className="flex flex-wrap gap-1">
            <button type="button" className={btn} onClick={() => patch(moveSound(item, cursor, span))}>
              {L('placeHere', 'Placer au curseur', 'Place at playhead')}
            </button>
            <button type="button" disabled={!visible} className={btn} onClick={() => go(item.start + origin)}>
              {L('toSound', 'Aller au début du son', 'Go to sound start')}
            </button>
          </div>
        </div>
      )}
      <button type="button" className={btn} aria-expanded={open} onClick={() => show(!open)}>
        {open ? '▾ ' : '▸ '}
        {L('trimFile', 'Extrait du fichier', 'Source excerpt')} · {first} → {seconds(last) || '…'} s
      </button>
      {open && (
        <div className="space-y-2">
          {length > 0 && (
            <div
              className={rail + ' cursor-ew-resize'}
              onPointerDown={(e) => {
                stop();
                e.currentTarget.setPointerCapture(e.pointerId);
                drag.current = { left: ratio(e) * length < (first + last) / 2 };
                trim(e);
              }}
              onPointerMove={trim}
              onPointerUp={release}
              onPointerCancel={release}
              onLostPointerCapture={release}
            >
              <svg className="absolute inset-0 w-full h-full" viewBox="0 0 480 40" preserveAspectRatio="none">
                <path d={wave?.path || ''} stroke="#9ab6ca" />
              </svg>
              <span
                className="absolute inset-y-0 border-x-4 border-teal-200 bg-teal-400/30"
                style={{ left: pct(first / length), width: pct((last - first) / length) }}
              />
            </div>
          )}
          {!wave && <p>{L('waveWait', 'Chargement de la forme d’onde…', 'Loading waveform…')}</p>}
          {wave?.failed && (
            <p>
              {L(
                'waveFailed',
                'Forme d’onde indisponible. Utilisez les secondes.',
                'Waveform unavailable. Use seconds.',
              )}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            {number('sourceIn', L('fileIn', 'Entrée fichier (s)', 'Source in (s)'))}
            {number('sourceOut', L('fileOut', 'Sortie (0 = fin)', 'Out (0 = end)'))}
          </div>
          <button type="button" className={btn} onClick={() => patch({ sourceIn: 0, sourceOut: 0 })}>
            {L('wholeFile', 'Fichier entier', 'Full file')}
          </button>
        </div>
      )}
      {(item.start >= span || (last > 0 && last <= first) || (length > 0 && first >= length)) && (
        <p role="alert">
          {L(
            'badExcerpt',
            'Vérifiez les limites de la piste et de l’extrait.',
            'Check track and excerpt boundaries.',
          )}
        </p>
      )}
    </>
  );
}
