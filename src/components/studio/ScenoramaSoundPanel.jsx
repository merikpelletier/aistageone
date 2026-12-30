import AudioTimeline, { SpeechRuler } from './ScenoramaAudioTimeline.jsx';
import React, { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { base44 } from '@/api/base44Client';
import VaultPickerModal from './VaultPickerModal';
import { scopeRange } from './scenoramaMix.js';
const Generator = React.lazy(() => import('./StudioAudioTool.jsx'));
const button = 'border border-white/20 px-2 py-2 text-xs font-bold hover:border-teal-300 disabled:opacity-40';
const field = 'min-w-0 w-full bg-[#0d1013] border border-white/20 px-2 py-1.5';
export default function ScenoramaSoundPanel({
  kind,
  user,
  act,
  sid,
  clip,
  items,
  change,
  L,
  stop,
  go,
  time,
  duration,
  cues,
  edits,
}) {
  const [modal, open] = useState('');
  const upload = useRef();
  const [error, report] = useState('');
  const music = kind === 'music';
  const shown = items.filter(
    (item) =>
      item.kind === kind &&
      scopeRange(item, act).some((s) => s.id === sid) &&
      (item.scope !== 'shot' || item.shot === clip?.edit.id),
  );
  const scopes = {
    shot: L('shotScope', 'Plan actuel', 'Current shot'),
    segment: L('segmentScope', 'Segment entier', 'Whole segment'),
    range: L('rangeScope', 'Plusieurs segments', 'Multiple segments'),
    act: L('actScope', 'Acte entier', 'Whole act'),
  };
  const fail = L('badSound', 'Impossible d’ajouter ce fichier audio.', 'Could not add this audio file.');
  function add(url, title) {
    open('');
    if (!/^https:\/\//i.test(url)) return report(fail);
    report('');
    change([
      ...items,
      {
        id: crypto.randomUUID(),
        url,
        title: title || L('trackName', 'Piste audio', 'Audio track'),
        kind,
        segment: sid,
        shot: clip?.edit.id || '',
        scope: 'segment',
        start: time < duration ? Math.round(time * 100) / 100 : 0,
        end: 0,
        volume: music ? 0.25 : 0.65,
        loop: false,
        duck: true,
        fadeIn: 0,
        fadeOut: 0,
      },
    ]);
  }
  async function send(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    open('upload');
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      if (upload.current) add(file_url, file.name);
    } catch {
      open('');
      report(fail);
    }
  }
  const close = L('closeTool', 'Fermer', 'Close');
  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          className={button}
          onClick={() => {
            stop();
            open('vault');
          }}
        >
          {L('mixVault', 'Voûte', 'Vault')}
        </button>
        <button
          type="button"
          className={button}
          onClick={() => {
            stop();
            upload.current.click();
          }}
        >
          {L('mixUpload', 'Téléverser', 'Upload')}
        </button>
        <input hidden type="file" accept="audio/*" ref={upload} onChange={send} />
        <button
          type="button"
          className={button}
          onClick={() => {
            stop();
            open('generate');
          }}
        >
          {L('mixGenerate', 'Générer', 'Generate')}
        </button>
        <a className={button} href="/Catalog" target="_blank" rel="noopener noreferrer">
          Assets Shop ↗
        </a>
      </div>
      <SpeechRuler {...{ time, duration, cues, go, L }} />
      {error && <p role="alert">{error}</p>}
      {!shown.length && (
        <p className="text-white/70">
          {music
            ? L('addMusic', 'Ajoute une musique pour ce segment.', 'Add music to this segment.')
            : L('addSound', 'Ajoute un bruitage ou une ambiance.', 'Add a sound effect or ambience.')}
        </p>
      )}
      {shown.map((item) => {
        const patch = (fields) => change(items.map((row) => (row === item ? { ...row, ...fields } : row)));
        const startIndex = act.segments.findIndex((s) => s.id === item.segment);
        const number = (key, label) => (
          <label className="min-w-0">
            {label}
            <input
              key={item.scope + key}
              type="number"
              className={field}
              min="0"
              step=".01"
              ref={(el) => {
                if (el && el !== document.activeElement) el.value = item[key] || '';
              }}
              placeholder="0"
              onBlur={(e) => {
                e.target.value = item[key] || '';
              }}
              onChange={(e) => patch({ [key]: Math.max(0, Number(e.target.value)) })}
            />
          </label>
        );
        const toggle = (key, label) => (
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              className="accent-teal-400"
              checked={item[key]}
              onChange={(e) => patch({ [key]: e.target.checked })}
            />
            {label}
          </label>
        );
        return (
          <div key={item.id} className="space-y-2 border-t border-white/20 pt-3">
            <div className="flex items-center justify-between gap-1">
              <strong className="truncate text-teal-200" title={item.title}>
                {item.title}
              </strong>
              <button
                type="button"
                className={button}
                onClick={() => change(items.filter((row) => row !== item))}
              >
                {L('removeMix', 'Retirer', 'Remove')}
              </button>
            </div>
            <select
              aria-label={L('scope', 'Portée', 'Scope')}
              className={field}
              value={item.scope}
              onChange={(e) =>
                patch({
                  scope: e.target.value,
                  segment: sid,
                  shot: clip?.edit.id || '',
                  until: act.segments.at(-1).id,
                  start: 0,
                  end: 0,
                })
              }
            >
              {Object.entries(scopes).map(([key, label]) => (
                <option key={key} value={key} disabled={key === 'shot' && !clip}>
                  {label}
                </option>
              ))}
            </select>
            {item.scope === 'range' && (
              <label className="flex items-center gap-1">
                {startIndex + 1} →{' '}
                <select
                  className={field}
                  aria-label={L('lastSegment', 'Dernier segment', 'Last segment')}
                  value={item.until}
                  onChange={(e) => patch({ until: e.target.value })}
                >
                  {act.segments.slice(startIndex).map((s, i) => (
                    <option key={s.id} value={s.id}>
                      {i + startIndex + 1}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <AudioTimeline {...{ item, act, sid, clip, edits, time, duration, patch, go, stop, L, number }} />
            <div className="grid grid-cols-2 gap-2">
              {number('start', L('soundStart', 'Début (s)', 'Start (s)'))}
              {number('end', L('soundEnd', 'Fin (s)', 'End (s)'))}
              {number('fadeIn', L('soundIn', 'Fondu entrée (s)', 'Fade in (s)'))}
              {number('fadeOut', L('soundOut', 'Fondu sortie (s)', 'Fade out (s)'))}
            </div>
            <p className="text-white/70">
              {L(
                'soundBounds',
                'Temps depuis le début de la portée. Fin à 0 = automatique.',
                'Times from scope start. End at 0 = automatic.',
              )}
            </p>
            {((item.end > 0 && item.end <= item.start) ||
              (item.scope === 'shot' && item.start >= clip.duration)) && (
              <p role="alert">
                {L('mixOutside', 'Plage hors limites, piste inaudible.', 'Out of range, track silent.')}
              </p>
            )}
            <label className="flex items-center gap-2">
              Volume{' '}
              <input
                type="range"
                min="0"
                max="100"
                value={Math.round(item.volume * 100)}
                className="min-w-0 flex-1 accent-teal-400"
                onChange={(e) => patch({ volume: Number(e.target.value) / 100 })}
              />
              {Math.round(item.volume * 100)}%
            </label>
            {toggle('loop', L('loop', 'En boucle', 'Loop'))}
            {toggle('duck', L('duck', 'Atténuer pendant les voix', 'Lower during speech'))}
          </div>
        );
      })}
      {modal &&
        createPortal(
          modal === 'vault' ? (
            <VaultPickerModal
              mediaType="audio"
              userEmail={user?.email}
              onSelect={add}
              onClose={() => open('')}
            />
          ) : (
            <div className="fixed inset-0 z-[400] overflow-auto bg-black/95 p-4 text-white" role="dialog">
              <div className="mx-auto max-w-3xl [&_.bg-yellow-400]:!bg-[#23c7be] [&_input]:accent-teal-400 [&_.text-yellow-300]:!text-teal-200">
                {modal === 'upload' ? (
                  L('uploadingSound', 'Téléversement…', 'Uploading…')
                ) : (
                  <>
                    <button type="button" className={button} onClick={() => open('')}>
                      {close}
                    </button>
                    <React.Suspense fallback="…">
                      <Generator user={user} tool={music ? 'music' : 'sound_fx'} onUseAudio={add} />
                    </React.Suspense>
                  </>
                )}
              </div>
            </div>
          ),
          document.body,
        )}
    </div>
  );
}
