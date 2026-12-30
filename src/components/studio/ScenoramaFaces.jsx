import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { editFace, planFaces } from './scenoramaFaceZones.js';

const button = 'rounded border border-white/25 px-3 py-2 text-sm hover:bg-white/10 disabled:opacity-40';
const percent = n => (100 * n) + '%';

export default function ScenoramaFaces({ panel, cast, t, disabled, onSave, inline }) {
  const dialog = useRef(null);
  const drag = useRef(null);
  const [roles, setRoles] = useState([]);
  const [id, setId] = useState(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const label = (key, fr, en) => t('scenorama.characters.' + key, { fr, en });
  const unavailable = !panel.image_url || panel.frame_type === 'establishing' || !cast.length;
  if (unavailable && !inline) return null;
  const saved = planFaces(panel, cast);
  const active = roles.find(r => r.id === id);
  const title = label('title', 'Préparer les personnages', 'Prepare characters');
  const close = () => inline ? inline.toggle(false) : dialog.current.close();
  function open() {
    setRoles(saved);
    setId((cast.find(c => !saved.some(r => r.id === c.id)) || cast[0]).id);
    setFailed(false);
    if (inline) inline.toggle(true);
    else dialog.current.showModal();
  }
  function replace(role) {
    setRoles(prev => [...prev.filter(r => r.id !== role.id), role]);
  }
  function point(e) {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height };
  }
  function begin(e) {
    if (!e.isPrimary || e.button !== 0 || saving || !loaded) return;
    const target = e.target.closest('[data-role]');
    const role = target ? cast[Number(target.dataset.role)] : cast.find(c => c.id === id);
    const box = roles.find(r => r.id === role.id)?.box;
    const mode = !target ? 'draw' : e.target.dataset.resize ? 'resize' : 'move';
    setId(role.id);
    drag.current = { start: point(e), mode, box, id: role.id, previous: roles };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e) {
    const action = drag.current;
    if (!action || !e.isPrimary) return;
    replace({ id: action.id, box: editFace(action, point(e)) });
  }
  function finish(e) {
    const action = drag.current;
    if (!action || !e.isPrimary) return;
    drag.current = null;
    const box = editFace(action, point(e));
    const rect = e.currentTarget.getBoundingClientRect();
    if (e.type !== 'pointerup' || box.w * rect.width < 5 || box.h * rect.height < 5)
      setRoles(action.previous);
    else replace({ id: action.id, box });
  }
  async function save() {
    setSaving(true);
    try {
      if (await onSave({ source: panel.image_url, scope: 'character', roles })) close();
      else setFailed(true);
    } catch { setFailed(true); }
    finally { setSaving(false); }
  }
  const canvas = (
      <div className="flex justify-center bg-black">
        <div data-mim-canvas="" className="relative w-fit max-w-full touch-none select-none cursor-crosshair"
          onPointerDown={begin} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish}>
          <img className="block max-h-[58dvh] max-w-full" draggable={false} src={panel.image_url} alt={title}
            onLoad={() => setLoaded(true)} onError={() => setLoaded(false)} />
          {roles.map(({ id: key, box }) => {
            if (!box) return null;
            const index = cast.findIndex(c => c.id === key);
            if (index < 0) return null;
            return <div key={key} data-role={index} className={'absolute cursor-move border-2 ' +
              (key === id ? 'z-10 border-[#23c7be] bg-teal-400/10' : 'border-white')}
              style={{left: percent(box.x), top: percent(box.y), width: percent(box.w), height: percent(box.h)}}>
              <span className="absolute left-0 top-0 bg-black/80 px-1 text-xs">{index+1}</span>
              {key === id && <span data-resize="1" className="absolute bottom-0 right-0 h-4 w-4 cursor-nwse-resize bg-[#23c7be]" />}
            </div>;
          })}
        </div>
      </div>
  );
  const selector = (
      <div className="mb-3 flex flex-wrap gap-2">
        {cast.map((c, i) => {
          const role = roles.find(r => r.id === c.id);
          return <button key={c.id} type="button" disabled={saving} aria-pressed={id === c.id} onClick={() => setId(c.id)}
            className={button + (id === c.id ? ' bg-[#23c7be] text-black hover:!bg-[#23c7be]' : '')}>
            {i+1} · {c.name} {role?.hidden ? label('hidden', 'Personnage hors champ', 'Character off screen') : role ? '✓' : '…'}
          </button>;
        })}
      </div>
  );
  const actions = <>
      {failed && <p role="alert">{label('error', 'Sauvegarde impossible. Réessayez.', 'Save failed. Please retry.')}</p>}
      <fieldset disabled={saving} className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={button} onClick={() => replace({ id, hidden: true })}>{label('hidden', 'Personnage hors champ', 'Character off screen')}</button>
        <button type="button" className={button} disabled={!active} onClick={() => setRoles(roles.filter(r => r.id !== id))}>{label('clear', 'Effacer', 'Clear')}</button>
        <button type="button" className={button + ' ml-auto'} onClick={close}>{label('cancel', 'Annuler', 'Cancel')}</button>
        <button type="button" className={button + ' bg-[#23c7be] text-black hover:!bg-[#23c7be]'} onClick={save}>{label('save', 'Enregistrer', 'Save')}</button>
      </fieldset>
  </>;
  if (inline) {
    if (!inline.active) return <button type="button" disabled={unavailable || disabled} onClick={open}
      className={inline.style} title={unavailable ? label('noCast','Aucun personnage à identifier','No characters to mark') : undefined}>
      {label('mimFaces','Identifier les visages pour le MIM','Identify faces for MIM')} ({saved.length}/{cast.length})
    </button>;
    return <>
      {inline.stage && createPortal(canvas,inline.stage)}
      <p className="text-xs leading-5 text-white/80">{label('markRole','Choisis un personnage et encadre sa partie visible sur la grande image.','Select a character and mark the visible part on the main image.')}</p>
      {selector}
      {actions}
    </>;
  }
  return <>
    <button type="button" disabled={disabled} onClick={open} className={button + ' w-full text-[#23c7be]'}>
      {title} · {saved.length}/{cast.length}
    </button>
    {createPortal(<dialog ref={dialog} aria-label={title} onCancel={e => saving && e.preventDefault()}
      className="m-auto w-[96vw] max-w-6xl rounded-lg bg-[#111418] p-4 text-white backdrop:bg-black/80">
      <h2 className="font-bold">{title}</h2>
      <p className="my-2 text-sm text-white/80">{label('help', 'Choisissez un rôle et encadrez toute la partie visible du personnage, même de dos. Glissez un cadre pour le déplacer. Tirez le coin inférieur droit pour le redimensionner.', 'Select a role and frame the entire visible character, even from behind. Drag a box to move it. Drag its bottom right corner to resize.')}</p>
      {selector}
      {canvas}
      {actions}
    </dialog>, document.body)}
  </>;
}
