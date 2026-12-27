import React, { useEffect, useRef, useState } from 'react';
import { assertLinks, bindLine, relativeCut, unbindLine, performanceTrack } from './scenoramaSync.js';
import { renderTakeMix, readTake } from './scenoramaVoice.js';

const btn =
  'min-h-9 border border-white/20 px-3 py-1.5 text-xs font-bold hover:border-[#23c7be] disabled:opacity-40';
const field = 'min-w-0 border border-white/20 bg-[#191e23] p-2 text-sm text-white';
const accent = btn + ' bg-[#23c7be] text-black';

export function useTakePreview(part, result, takes, voice) {
  const [mix, setMix] = useState(null);
  const simulated = [...takes.values()].some((t) => !t.samples);
  const needed = !simulated && result.cues.length > 0 && (takes.size > 0 || (result.delay > 0 && !!voice));
  const signature = needed
    ? JSON.stringify(result.cues.map((c) => [c.box_id, c.start, c.end, c.pause_after]))
    : '';
  useEffect(() => {
    if (!signature) {
      setMix(null);
      return;
    }
    const controller = new AbortController();
    let url;
    const timer = setTimeout(() => {
      renderTakeMix(part, result.cues, controller.signal)
        .then((blob) => {
          if (!controller.signal.aborted && blob) {
            url = URL.createObjectURL(blob);
            setMix({ url, signature, takes, part });
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) setMix({ error: true, signature, takes, part });
        });
    }, 100);
    return () => {
      clearTimeout(timer);
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [signature, part, takes]);
  if (!needed) return { url: simulated ? null : voice, simulated };
  if (mix?.signature !== signature || mix.takes !== takes || mix.part !== part) return { busy: true };
  return mix;
}

// Optional browser-local recognition only. Never send microphone input to a remote recognizer.
async function localWords(stream, lang, started, words, alive) {
  // Chromium's headless shell exposes the API without the speech service.
  // Even a capability probe can terminate its renderer before JS can catch an error.
  if (/HeadlessChrome/i.test(navigator.userAgent)) return;
  const Engine = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  if (!Engine?.available || !('processLocally' in Engine.prototype)) return;
  try {
    if ((await Engine.available({ langs: [lang], processLocally: true })) !== 'available' || !alive()) return;
    const engine = new Engine();
    engine.lang = lang;
    engine.processLocally = true;
    engine.continuous = true;
    engine.interimResults = true;
    if (!engine.processLocally) return;
    const partial = new Map();
    engine.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const result = e.results[i],
          hyp = result[0];
        const now = (performance.now() - started) / 1000;
        const last = partial.get(i) ?? [];
        const current = hyp.transcript
          .trim()
          .split(/\s+/)
          .map((word, k) => ({
            word,
            start: last[k]?.word === word ? last[k].start : now,
            confidence: hyp.confidence,
          }));
        if (result.isFinal) {
          // Only words previously observed in an interim result have a useful individual timestamp.
          words.push(
            ...current.filter(
              (w, k) => w.start !== now && last[k]?.start === w.start && Number.isFinite(w.confidence),
            ),
          );
          partial.delete(i);
        } else partial.set(i, current);
      }
    };
    const ended = new Promise((resolve) => {
      engine.onend = resolve;
      engine.onerror = () => {
        partial.clear();
        resolve();
      };
    });
    engine.start(stream.getAudioTracks()[0]);
    return {
      abort: () => engine.abort(),
      finish: async () => {
        try {
          engine.stop();
        } catch {
          return;
        }
        await Promise.race([ended, new Promise((resolve) => setTimeout(resolve, 900))]);
      },
    };
  } catch {
    return;
  }
}
function Take({ cue, L, stop, apply, lang, markers }) {
  const [busy, setBusy] = useState(''),
    [pending, setPending] = useState(null),
    [error, fail] = useState(false);
  const recorder = useRef(),
    alive = useRef(false),
    audio = useRef(),
    recognizer = useRef();
  const [url, setUrl] = useState('');
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      recognizer.current?.abort();
      recorder.current?.stream.getTracks().forEach((t) => t.stop());
    };
  }, []);
  const blob = pending?.blob ?? cue.take?.blob;
  useEffect(() => {
    const u = blob ? URL.createObjectURL(blob) : '';
    setUrl(u);
    return () => {
      if (u) URL.revokeObjectURL(u);
    };
  }, [blob]);
  async function load(file, words = []) {
    stop();
    setBusy('loading');
    fail(false);
    try {
      const next = await readTake(file);
      if (alive.current) setPending({ ...next, words: [...words] });
    } catch {
      fail(true);
    } finally {
      setBusy('');
    }
  }
  async function record() {
    if (recorder.current?.state === 'recording') {
      setBusy('loading');
      recorder.current.stop();
      return;
    }
    stop();
    audio.current?.pause();
    fail(false);
    setBusy('loading');
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!alive.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const rec = new MediaRecorder(stream),
        chunks = [],
        words = [];
      recorder.current = rec;
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      rec.onerror = () => {
        stream.getTracks().forEach((t) => t.stop());
        fail(true);
        setBusy('');
      };
      rec.onstop = async () => {
        const finalWords = recognizer.current?.finish();
        recognizer.current = null;
        stream.getTracks().forEach((t) => t.stop());
        await finalWords;
        if (alive.current) load(new Blob(chunks, { type: rec.mimeType }), words);
      };
      rec.start();
      setBusy('record');
      if (markers.length)
        recognizer.current = await localWords(
          stream,
          lang,
          performance.now(),
          words,
          () => alive.current && rec.state === 'recording',
        );
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      setBusy('');
      fail(true);
    }
  }
  const [seconds, setSeconds] = useState('8');
  useEffect(() => {
    const panel = audio.current?.closest('section');
    const primary = panel?.querySelector(':scope > audio');
    const pause = () => audio.current?.pause();
    primary?.addEventListener('play', pause);
    return () => primary?.removeEventListener('play', pause);
  });
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btn} disabled={busy === 'loading'} onClick={record}>
          {busy === 'record' ? L('stopRec', 'Arrêter', 'Stop') : L('rec', 'Enregistrer une prise', 'Record take')}
        </button>
        <label className={btn + ' cursor-pointer'}>
          {L('load', 'Importer un son', 'Import audio')}
          <input
            className="sr-only"
            aria-label={L('file', 'Fichier audio', 'Audio file')}
            type="file"
            accept="audio/*"
            disabled={!!busy}
            onChange={(e) => {
              const f = e.target.files[0];
              if (f) load(f);
              e.target.value = '';
            }}
          />
        </label>
        {cue.take && (
          <button
            type="button"
            className={btn}
            disabled={!!busy}
            onClick={() => {
              setPending(null);
              apply(null);
            }}
          >
            {L('restore', 'Revenir à l’original', 'Restore original')}
          </button>
        )}
      </div>
      {url && <audio className="h-9 w-full" controls src={url} ref={audio} onPlay={stop} />}
      {pending && (
        <div className="flex flex-wrap items-center gap-2">
          <span>{pending.duration.toFixed(2)} s</span>
          {pending.trailing_silence > 0 && (
            <label>
              <input
                type="checkbox"
                checked={!pending.keepPause}
                onChange={(e) => setPending({ ...pending, keepPause: !e.target.checked })}
              />{' '}
              {L('tail', 'Inclure le silence final dans la pause', 'Count trailing silence toward pause')} (
              {pending.trailing_silence.toFixed(2)} s)
            </label>
          )}
          <button
            type="button"
            className={accent}
            disabled={!!busy}
            onClick={() => {
              audio.current?.pause();
              apply({
                ...pending,
                trailing_silence: pending.keepPause ? 0 : pending.trailing_silence,
                validated: true,
              });
              setPending(null);
            }}
          >
            {L('accept', 'Valider la prise', 'Approve take')}
          </button>
          <button type="button" className={btn} disabled={!!busy} onClick={() => setPending(null)}>
            {L('discardTake', 'Écarter', 'Discard')}
          </button>
          {markers.map((word) => (
            <button
              type="button"
              key={word}
              className={btn}
              onClick={() => {
                const start = audio.current?.currentTime;
                if (start > 0 && start < pending.duration)
                  setPending({
                    ...pending,
                    words: [...pending.words.filter((w) => w.word !== word), { word, start, manual: true }],
                  });
              }}
            >
              {L('mark', 'Marquer ici', 'Mark here')} « {word} »{' '}
              {pending.words.find((w) => w.word === word && w.manual)?.start.toFixed(2)}
            </button>
          ))}
        </div>
      )}
      {error && (
        <p role="alert">
          {L(
            'takeError',
            'Prise inaccessible. Vérifiez le micro ou le fichier.',
            'Check the microphone or audio file.',
          )}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <label>
          {L('trial', 'Durée d’essai (s)', 'Trial length (s)')}{' '}
          <input
            className={field + ' w-20'}
            type="number"
            min=".05"
            max="3600"
            step=".05"
            value={seconds}
            onChange={(e) => setSeconds(e.target.value)}
          />
        </label>
        <button
          type="button"
          className={btn}
          disabled={!!busy || !!pending || !(+seconds >= 0.05 && +seconds <= 3600)}
          onClick={() => apply({ duration: +seconds, validated: true })}
        >
          {L('simulate', 'Simuler sans son', 'Simulate silently')}
        </button>
      </div>
      <p className="text-white/65">
        {L(
          'private',
          'Essais locaux, effacés à la fermeture du montage. Seuls les repères sont enregistrés dans le projet.',
          'Local trials are cleared when the editor closes. Only cue settings are saved to the project.',
        )}
      </p>
    </div>
  );
}

export default function ScenoramaTiming({
  L,
  clips,
  index,
  lines,
  part,
  result,
  takes,
  setTake,
  update,
  stop,
  characters,
  lang,
}) {
  const [chosen, choose] = useState(''),
    [last, through] = useState(null),
    [error, fail] = useState('');
  const clip = clips[index];
  const current = clip?.edit.timing;
  const linked = current?.line_id;
  const id = linked || lines.find((l) => l.id === chosen)?.id || lines[0]?.id;
  const cue = result.cues.find((c) => c.box_id === id);
  const edits = clips.map((c) => c.edit);
  const until = [];
  for (let i = index; i >= 0 && i < clips.length && edits[i].timing.seconds; i++) until.push(i);
  const end = until.includes(last) ? last : until.at(-1);
  if (!cue) return null;
  function bind() {
    try {
      const next = bindLine(edits, index, end, id);
      assertLinks(next, part);
      update(next, performanceTrack(next, part, takes).clips[index].start);
      fail('');
      through(null);
    } catch {
      fail(
        L(
          'order',
          'Reliez les répliques dans l’ordre, une seule fois chacune.',
          'Link each line once, in script order.',
        ),
      );
    }
  }
  const markers = [
    ...new Set(
      edits
        .filter((e) => e.timing.line_id === id)
        .map((e) => e.timing.word)
        .filter(Boolean),
    ),
  ];
  return (
    <details className="min-w-0 border-t border-white/15 py-2 text-xs lg:col-span-2">
      <summary className="cursor-pointer py-1 text-sm font-bold text-teal-200">
        {L('sync', 'Synchronisation MIM', 'MIM timing')} ·{' '}
        {linked ? Math.round(current.from * 10000) / 100 + ' % · ' : ''}
        {cue.duration.toFixed(2)} s{' '}
        {cue.provisional
          ? L('estimate', '(estimation)', '(estimate)')
          : cue.take
            ? L('test', '(essai)', '(trial)')
            : ''}
      </summary>
      <div className="grid min-w-0 gap-3 bg-[#161b20] p-3 lg:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <select
            className={field + ' w-full'}
            aria-label={L('line', 'Réplique', 'Line')}
            value={id}
            disabled={!!linked}
            onChange={(e) => {
              choose(e.target.value);
              fail('');
            }}
          >
            {lines.map((line, n) => (
              <option value={line.id} key={line.id}>
                {n + 1} ·{' '}
                {characters.find((c) => c.id === line.speaker_id)?.name ??
                  L('narration', 'Narration', 'Narration')}{' '}
                · {line.text}
              </option>
            ))}
          </select>
          <p>{lines.find((l) => l.id === id)?.text}</p>
          {linked ? (
            <>
              {current.from > 0 && (
                <>
                  <label className="flex items-center gap-2">
                    {L('percent', 'Coupe de secours (%)', 'Fallback cut (%)')}
                    <input
                      className={field + ' w-24'}
                      type="number"
                      step=".1"
                      min="0"
                      max="100"
                      value={Number((current.from * 100).toFixed(3))}
                      onChange={(e) => {
                        const next = relativeCut(edits, index, +e.target.value / 100);
                        if (next) {
                          update(next, performanceTrack(next, part, takes).clips[index].start);
                        }
                      }}
                    />
                  </label>
                  <label className="flex flex-wrap items-center gap-2">
                    {L('anchor', 'Mot ou expression', 'Word or phrase')}
                    <input
                      className={field + ' flex-1'}
                      maxLength={150}
                      value={current.word ?? ''}
                      onChange={(e) => {
                        const next = edits.slice(),
                          timing = { ...current };
                        if (e.target.value) timing.word = e.target.value;
                        else delete timing.word;
                        next[index] = { ...clip.edit, timing };
                        update(next, performanceTrack(next, part, takes).clips[index].start);
                      }}
                    />
                  </label>
                  {current.word && (
                    <span className="block text-teal-100">
                      {clip.aligned
                        ? L('aligned', 'Repère reconnu', 'Matched cue')
                        : L(
                            'fallback',
                            'Repère incertain ou absent, coupe proportionnelle.',
                            'Missing or uncertain cue, using proportional timing.',
                          )}
                    </span>
                  )}
                </>
              )}
              <button
                type="button"
                className={btn}
                disabled={takes.has(id)}
                onClick={() => {
                  choose(id);
                  update(unbindLine(clips, id), clip.start);
                }}
              >
                {L('unlink', 'Repasser cette réplique en durées fixes', 'Return this line to fixed durations')}
              </button>
            </>
          ) : (
            clip && (
              <div className="flex flex-wrap items-center gap-2">
                <label>
                  {L('range', 'Du plan', 'From shot')} {index + 1} {L('through', 'au plan', 'through shot')}{' '}
                  <select className={field} value={end} onChange={(e) => through(+e.target.value)}>
                    {until.map((i) => (
                      <option key={i} value={i}>
                        {i + 1}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" className={accent} onClick={bind}>
                  {L('link', 'Lier à la réplique', 'Link to line')}
                </button>
              </div>
            )
          )}
          {error && <p role="alert">{error}</p>}
        </div>
        <Take
          key={id}
          cue={cue}
          stop={stop}
          apply={(take) => setTake(id, take)}
          L={L}
          markers={markers}
          lang={lang}
        />
      </div>
    </details>
  );
}
