import {drawGuide,hdInput} from './scenoramaHD.js';
import ScenoramaAngle from './ScenoramaAngle.jsx';
import {linkKey,sameView} from './scenoramaSetViews.js';
import { centeredZoom, frameBox, shotZoom } from './scenoramaFrame.js';
import { createPortal } from 'react-dom';
import ScenoramaScript from './ScenoramaScript.jsx';
import React, { useRef, useState } from 'react';
import { ArrowLeft, Layers, Save, Plus, Search } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useAiPriceQuote } from '@/hooks/useAiPriceQuote';
import ScenoramaFaces from './ScenoramaFaces';
import { editFace } from './scenoramaFaceZones.js';
import { plateInput, plateFaces, savePlate, shots } from './scenoramaPlateModel.js';
import { newProduction } from './scenoramaProduction.js';

const btn =
  'inline-flex items-center justify-center gap-2 min-h-10 px-3 py-2 text-sm font-bold border border-white/20 hover:border-[#23c7be] aria-pressed:border-[#23c7be] aria-pressed:bg-[#153c3c] disabled:opacity-40';
const main = btn + ' bg-[#23c7be] text-black';
const field =
  'block min-w-0 w-full bg-[#181d21] p-2 text-sm text-white border border-white/20 focus:border-[#23c7be]';
const pct = (n) => n * 100 + '%';
const full = { x: 0, y: 0, w: 1, h: 1 };
const blank = (master_id) => ({ master_id, crop: full, shot: 'medium', character_ids: [] });
function Composition({ master, crop, onChange, L, disabled, image, onReady }) {
  const drag = useRef();
  const [error, fail] = useState(false);
  function point(e) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  }
  function start(e) {
    if (disabled || !e.isPrimary || e.button !== 0 || !image.current.naturalWidth) return;
    const mode = e.target.dataset.mode || 'draw';
    drag.current = { mode, start: point(e), box: crop };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e) {
    const d = drag.current;
    if (!e.isPrimary || !d) return;
    const box = editFace(d, point(e));
    const end = e.type !== 'pointermove';
    const r = e.currentTarget.getBoundingClientRect();
    if (end) drag.current = null;
    if (e.type === 'pointercancel' || box.w * r.width < 5 || box.h * r.height < 5) {
      if (end) onChange(d.box);
      return;
    }
    onChange(box);
  }
  return (
    <div className="flex justify-center bg-black">
      {error ? (
        <p className="p-8">{L('error', 'Image inaccessible', 'Image unavailable')}</p>
      ) : (
        <div
          className="relative w-fit max-w-full cursor-crosshair touch-none select-none overflow-hidden"
          data-composition=""
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={move}
          onPointerCancel={move}
        >
          <img
            crossOrigin="anonymous"
            className="block max-h-[58dvh] max-w-full"
            ref={image}
            src={master.image_url}
            draggable={false}
            alt={master.title}
            onLoad={() => onReady(master.id)}
            onError={() => fail(true)}
          />
          <div
            data-mode="move"
            className="absolute border-2 border-[#23c7be]"
            style={{
              left: pct(crop.x),
              top: pct(crop.y),
              width: pct(crop.w),
              height: pct(crop.h),
              boxShadow: '0 0 0 200vw #0009',
              pointerEvents: crop.w === 1 && crop.h === 1 ? 'none' : 'auto',
              cursor: 'move',
            }}
          >
            <span
              data-mode="resize"
              className="absolute bottom-0 right-0 h-5 w-5 cursor-nwse-resize bg-[#23c7be]"
              style={{ pointerEvents: 'auto' }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
function cropBounds(image, b, square) {
  const w = image.naturalWidth,
    h = image.naturalHeight;
  let sw = b.w * w,
    sh = b.h * h,
    x = b.x * w,
    y = b.y * h;
  if (square) {
    const side = Math.min(w, h, Math.max(sw, sh));
    x = Math.max(0, Math.min(w - side, x + (sw - side) / 2));
    y = Math.max(0, Math.min(h - side, y + (sh - side) / 2));
    sw = sh = side;
  }
  return { x, y, sw, sh };
}
function CropPreview({ image, crop }) {
  const ref = useRef(null);
  React.useEffect(() => {
    const { x, y, sw, sh } = cropBounds(image.current, crop, true);
    const h = (sh * 9) / 16;
    ref.current.getContext('2d').drawImage(image.current, x, y + (sh - h) / 2, sw, h, 0, 0, 640, 360);
  }, [image, crop]);
  return <canvas ref={ref} width={640} height={360} className="aspect-video w-full" />;
}
function cropCanvas(image, b, square = false) {
  const { x, y, sw, sh } = cropBounds(image, b, square);
  const canvas = document.createElement('canvas');
  const scale = square ? 1 : Math.min(1, 1024 / Math.max(sw, sh));
  canvas.width = Math.max(1, Math.round(sw * scale));
  canvas.height = Math.max(1, Math.round(sh * scale));
  canvas.getContext('2d').drawImage(image, x, y, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas;
}
function Price({ input, L, run }) {
  const { quote, loading } = useAiPriceQuote({
    service: 'generate-image',
    kind: 'image',
    input: { prompt: input.prompt, resolution: '2K', aspect_ratio: input.fields.aspect_ratio || '1:1' },
  });
  const cost = Number(quote?.credits);
  const ok = !loading && !!quote?.model_key && Number.isFinite(cost) && cost > 0;
  return (
    <button type="button" className={main + ' w-full'} disabled={!ok} onClick={() => run(quote)}>
      {ok
        ? (input.fields.framed_from ? L('makeHD','Recréer ce cadrage en 2K','Regenerate this frame in 2K') : L('generate', 'Générer', 'Generate')) + ' · ' + cost + ' ' + L('credits', 'crédits', 'credits')
        : loading
          ? '…'
          : L('price', 'Prix indisponible', 'Price unavailable')}
    </button>
  );
}
export default function ScenoramaPlates({
  project,
  chapter,
  segment,
  t,
  onSave,
  onClose,
  openMaster,
  saving,
  prepareInput,
  inline,
}) {
  const L = (key, fr, en) => t('scenorama.plates.' + key, { fr, en });
  const shotName = (key) => (shots[key] ? L(key, ...shots[key]) : key);
  const lib = project.production_settings?.scenorama ?? newProduction();
  const scenes = (id) => lib.scenes.filter((s) => s.chapter_id === id && s.master_ids.length);
  const initial = inline?.scene ?? scenes(chapter.id).find((s) => s.segment_ids.includes(segment.id)) ?? scenes(chapter.id)[0];
  const [act, setAct] = useState(chapter.id),
    [selected, select] = useState(initial?.id);
  const scene = scenes(act).find((s) => s.id === selected);
  const [form, setDraft] = useState(() => ({
    ...blank(inline?.master.id ?? initial?.active_master_id ?? initial?.master_ids[0]),
    ...(inline?.direction && {expression:inline.direction.text,character_ids:inline.direction.ids}),
  }));
  const draft = inline ? {...form, shot:inline.shot||form.shot, crop:inline.crop} : form;
  const [aiOpen, setAiOpen] = useState(false);
  const master = lib.masters.find((m) => m.id === draft.master_id);
  const [view, show] = useState(null),
    [all, scope] = useState(false),
    [query, search] = useState(''),
    [filter, byType] = useState('');
  const [busy, work] = useState(false),
    [notice, say] = useState(''),
    [ready, loaded] = useState(null),
    [unmasked, unmask] = useState(false);
  const localImage = useRef(), image = inline?.image ?? localImage,
    lock = useRef(false);
  const pending = view && !view.id;
  const leave = () =>
    !pending ||
    window.confirm(L('discard', 'Quitter sans enregistrer cette plate ?', 'Discard this unsaved plate?'));
  function reset(s = scene, id = s?.active_master_id ?? s?.master_ids[0], next = null) {
    select(s?.id);
    setDraft(next ?? blank(id));
    show(null);
    say('');
    unmask(false);
    if (view || id !== master?.id) loaded(null);
  }
  const edit = (change) => {
    setDraft(prev=>({...prev,...change}));
    if(inline && 'character_ids' in change && !draft.expression){
      inline.frame({direction:{ids:change.character_ids,text:''}});
    }
  };
  function selectShot(shot){
    const ratio=image.current.naturalWidth/image.current.naturalHeight;
    const point=centeredZoom(ratio,draft.crop,shotZoom[shot]);
    if(inline) inline.frame({shot,point});
    else edit({shot,crop:frameBox(ratio,point)});
  }
  const toggle = (id) =>
    edit({
      character_ids: draft.character_ids.includes(id)
        ? draft.character_ids.filter((v) => v !== id)
        : [...draft.character_ids, id],
    });
  const input = master && scene && !view ? plateInput(project, scene.id, draft, 'selection') : null;
  // On a variant of a plate the pixel selection and its full reference share a source.
  if (input && inline?.source?.master_id) {
    const original = input.references[0];
    input.references[0] = {...original, url:inline.source.image_url};
    if (original.url !== inline.source.image_url && !input.references.some(r=>r.url===original.url)) {
      input.references.push(original);
      input.prompt += '\nReference '+input.references.length+': Original scene master for identity, wardrobe, lighting and set continuity only. Keep the selected composition.';
    }
  }
  const hd=inline && input && !inline.choosingAngle ? hdInput(input,inline.source) : null;
  const [confirmedCast,confirmCast]=useState('');
  const groupKey=hd && hd.fields.character_ids.length>1 && (hd.fields.crop.w<.99 || hd.fields.crop.h<.99)
    ? JSON.stringify([inline.source.id,hd.fields.crop,hd.fields.character_ids]) : '';
  const available = input
    ? plateInput(project, scene.id, { ...draft, references: {} }, 'selection').references.slice(2)
    : [];
  const linked = lib.plates.filter((p) => scene?.plate_ids.includes(p.id));
  const visible = (all ? lib.plates : linked).filter(
    (p) =>
      (!filter || p.shot === filter) &&
      [
        p.title,
        p.expression,
        p.action_text,
        shotName(p.shot),
        ...project.characters.filter((c) => p.character_ids?.includes(c.id)).map((c) => c.name),
      ]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const failed = L(
    'retry',
    'Sauvegarde non confirmée. Réessayez sans régénérer.',
    'Save unconfirmed. Retry without generating again.',
  );
  async function task(fn) {
    if (lock.current || saving) return;
    lock.current = true;
    inline?.busy(true);
    work(true);
    say('');
    try {
      await fn();
    } catch (e) {
      say(e.message || failed);
    } finally {
      inline?.busy(false);
      work(false);
      lock.current = false;
    }
  }
  async function produce(ai, request=input, quote) {
    const canvas = request.fields.framed_from ? drawGuide(image.current,request.fields.crop,document.createElement('canvas')) :
      request.fields.set_view ? null : cropCanvas(image.current, draft.crop, !ai);
    let result;
    if (ai) {
      const refs = request.references.map((r) =>
        r.url === 'selection' ? { ...r, url: canvas.toDataURL('image/jpeg', 0.93) } : r,
      );
      result = await base44.integrations.Core.GenerateImage(await prepareInput(request.prompt, refs, request.fields.aspect_ratio || '1:1', t, quote));
    } else {
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error(L('badCrop', 'Découpe impossible', 'Crop failed'));
      result = await base44.integrations.Core.UploadFile({
        file: new File([blob], 'plate.png', { type: 'image/png' }),
        saveToVault: false,
      });
    }
    if (!result?.file_url) throw new Error(L('missing', 'Image manquante', 'Missing image'));
    inline?.pending(true);
    show({
      ...request.fields,
      source: ai ? 'generated' : 'crop',
      source_prompt: ai ? request.prompt : '',
      image_url: result.file_url,
    });
    unmask(false);
    loaded(null);
  }
  async function save() {
    if (view.framed_from) {
      if(!await inline.acceptHD(view)) throw Error(failed);
      return;
    }
    const result = savePlate(project, scene.id, view);
    const saved = (await onSave(result.next, { silent: true }))?.production_settings?.scenorama;
    if (
      !saved?.scenes.some((s) => s.id === scene.id && s.plate_ids.includes(result.plate.id)) ||
      !saved.plates.some((p) => p.id === result.plate.id && p.image_url === view.image_url &&
        (!view.set_view || sameView(p.set_view,view.set_view))) ||
      (inline && view.set_view && !saved.scenes.some(s=>s.id===scene.id && s.set_links?.[linkKey(master)]===view.set_view.id))
    )
      throw new Error(failed);
    if (inline) return inline.usePlate(result.plate);
    show(result.plate);
    scope(false);
    search('');
    byType('');
    say(L('saved', 'Plate enregistrée', 'Plate saved'));
  }
  const options = Object.keys(shots).map((k) => (
    <option key={k} value={k}>
      {shotName(k)}
    </option>
  ));
  const editor = (
            <aside className="min-w-0 space-y-3 bg-[#14181c] p-3 lg:max-h-[72vh] lg:overflow-y-auto">
              {inline && !view && <button type="button" className={btn+' w-full'} aria-pressed={!!inline.choosingAngle}
                onClick={()=>{say('');inline.frame({choosingAngle:!inline.choosingAngle})}}>
                {inline.choosingAngle ? L('returnCrop','Retour au cadrage','Back to framing') :
                  L('switchAngle','Changer d’angle · Contrechamp','Change angle · Reverse')}
              </button>}
              {inline?.choosingAngle && <div hidden={!!view}>
                <ScenoramaAngle {...{project,master,inline,L,t,Price,produce,task,field}}/>
              </div>}
              {view ? (
                <>
                  {inline && <>
                    {inline.stage && createPortal(
                      <img src={view.image_url} className="mx-auto max-h-[55dvh] max-w-full" alt={view.title}
                        onLoad={()=>loaded(view.image_url)} onError={()=>say(failed)}/>,inline.stage)}
                    <button type="button" className={btn} onClick={()=>{if(leave()){inline.pending(false);show(null);loaded(null)}}}>{L('discardDraft','Abandonner la variante','Discard variation')}</button>
                  </>}
                  <b className="block text-teal-200">
                    {view.set_view && view.title+' · '}{shotName(view.shot)} · M{lib.masters.findIndex((m) => m.id === view.master_id) + 1}
                  </b>
                  <p className="text-sm">
                    {[
                      ...project.characters.filter((c) => view.character_ids?.includes(c.id)).map((c) => c.name),
                      view.expression,
                      view.action_text,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {(!view.id || !scene.plate_ids.includes(view.id)) && (
                    <button
                      type="button"
                      className={main + ' w-full'}
                      disabled={ready !== view.image_url}
                      onClick={() => task(save)}
                    >
                      <Save size={16} />
                      {view.framed_from ? L('approveHD','Utiliser ce plan 2K','Use this 2K shot') : inline ? L('use','Enregistrer et cadrer','Save and frame') : pending
                        ? L('save', 'Enregistrer', 'Save')
                        : L('reuse', 'Ajouter à la scène', 'Add to scene')}
                    </button>
                  )}
                  {view.id && (
                    <ScenoramaFaces
                      key={view.id}
                      panel={view}
                      cast={project.characters.filter((c) => view.character_ids?.includes(c.id))}
                      t={t}
                      disabled={busy || saving}
                      onSave={async (zones) => {
                        const saved = await onSave(plateFaces(project, view.id, zones), { silent: true });
                        const updated = saved?.production_settings?.scenorama?.plates.find(
                          (p) => p.id === view.id,
                        );
                        if (
                          !updated ||
                          updated.face_zones?.source !== zones.source ||
                          updated.face_zones?.roles?.length !== zones.roles.length
                        )
                          return false;
                        show(updated);
                        return true;
                      }}
                    />
                  )}
                  {!inline && scene.master_ids.includes(view.master_id) && (
                    <button
                      type="button"
                      className={btn + ' w-full'}
                      onClick={() =>
                        leave() &&
                        reset(scene, view.master_id, {
                          ...blank(view.master_id),
                          crop: view.crop ?? full,
                          references: view.references,
                          shot: view.shot,
                          title:
                            view.title ===
                            [
                              ...(view.character_ids ?? []).map(
                                (id) => project.characters.find((c) => c.id === id)?.name,
                              ),
                              view.expression,
                              view.action_text,
                            ]
                              .filter(Boolean)
                              .join(' · ')
                              ? ''
                              : view.title,
                          character_ids: view.character_ids ?? [],
                          expression: view.expression,
                          action_text: view.action_text,
                        })
                      }
                    >
                      {L('variant', 'Préparer une variante', 'Prepare a variation')}
                    </button>
                  )}
                </>
              ) : inline?.choosingAngle ? null : (
                <>
                  {hd && <p className="text-xs text-teal-200">
                    {L('identitySheets','Fiches utilisées en 2K','Character sheets for 2K')} · {project.characters
                      .filter(c=>hd.fields.character_ids.includes(c.id) && hd.fields.references[c.id]?.length)
                      .map(c=>c.name).join(', ') || L('pickVisible','Sélectionne les personnages visibles ci-dessous.','Select visible characters below.')}
                  </p>}
                  {hd && hd.fields.character_ids.some(id=>!hd.fields.references[id]?.length) ?
                    <p>{L('needSheet','Sélectionne une fiche pour chaque personnage du cadre.','Select a sheet for each character in frame.')}</p> :
                  groupKey && confirmedCast!==groupKey ?
                    <button type="button" className={btn+' w-full'} onClick={()=>confirmCast(groupKey)}>
                      {L('groupVisible','Tous ces personnages sont dans le cadre','All these characters are in frame')}
                    </button> :
                  hd && (hd.references.length>14 ?
                    <p>{L('limit','Maximum de 14 images, sélection comprise.','Maximum 14 images including selection.')}</p> :
                    <Price key={hd.prompt} L={L} input={hd} run={quote=>task(()=>produce(true,hd,quote))}/>)}
                  <label className="block text-xs text-teal-200">
                    {L('shot', 'Type de plan', 'Shot type')}
                    <select className={field} disabled={inline ? !image.current?.naturalWidth : ready!==master.id}
                      value={inline ? inline.shot||'' : draft.shot} onChange={e=>selectShot(e.target.value)}>
                      {inline && <option value="" disabled>{L('manual','Manuel','Manual')}</option>}
                      {options}
                    </select>
                  </label>
                  <div className="flex flex-wrap gap-1">
                    {project.characters.map((c) => (
                      <button
                        type="button"
                        className={btn}
                        key={c.id}
                        aria-pressed={draft.character_ids.includes(c.id)}
                        onClick={() => toggle(c.id)}
                      >
                        {c.name}
                      </button>
                    ))}
                  </div>
                  {[
                    ['title', L('name', 'Nom du plan', 'Shot name')],
                    ['action_text', L('actionText', 'Action ou indication de jeu', 'Action or direction')],
                  ].map(([key, label]) => (
                    <label key={key} className="block text-xs text-teal-200">
                      {label}
                      <input
                        className={field}
                        maxLength={key === 'action_text' ? 2000 : 250}
                        value={draft[key] ?? ''}
                        onChange={(e) => edit({ [key]: e.target.value })}
                      />
                    </label>
                  ))}
                  <div className="flex flex-wrap gap-1">
                    {available.map((r) => (
                      <button
                        key={r.url}
                        type="button"
                        className="border-2 border-transparent opacity-40 aria-pressed:border-[#23c7be] aria-pressed:opacity-100"
                        aria-pressed={input.references.some((i) => i.url === r.url)}
                        onClick={() => {
                          const enabled = input.references.some((i) => i.url === r.url);
                          const allRefs = plateInput(project, scene.id, { ...draft, references: {} }).fields
                            .references;
                          const references = { ...draft.references, ...input.fields.references };
                          for (const [key, urls] of Object.entries(allRefs))
                            if (urls.includes(r.url))
                              references[key] = enabled
                                ? references[key].filter((url) => url !== r.url)
                                : [...references[key], r.url];
                          edit({ references });
                        }}
                      >
                        <img
                          key={r.url}
                          src={r.url}
                          alt={r.labels.join(', ')}
                          title={r.labels.join(', ')}
                          className="h-12 w-12 object-cover"
                        />
                      </button>
                    ))}
                  </div>
                  {inline && !aiOpen && <button type="button" className={btn+' w-full'} onClick={()=>setAiOpen(true)}>{L('squareAI','Variante carrée 1:1','Square variation 1:1')}</button>}
                  {(!inline && ready === master.id || inline && aiOpen) &&
                    (input.references.length > 14 ? (
                      <p>
                        {L(
                          'limit',
                          'Maximum de 14 images, sélection comprise.',
                          'Maximum 14 images including selection.',
                        )}
                      </p>
                    ) : (
                      <Price key={input.prompt} L={L} input={input} run={quote => task(() => produce(true,input,quote))} />
                    ))}
                  <button
                    type="button"
                    className={btn + ' w-full'}
                    disabled={!inline && ready !== master.id}
                    onClick={() => task(() => produce(false))}
                  >
                    {L('crop', 'Découpe carrée · 0 crédit', 'Square crop · 0 credits')}
                  </button>
                </>
              )}
            </aside>
  );
  if (inline) return <fieldset disabled={busy || saving} className="min-w-0">
    {notice && <p role="status">{notice}</p>}
    {editor}
  </fieldset>;
  return (
    <section className="mx-auto max-w-[1900px] bg-[#0d1013] p-3 text-white" data-scenorama-plates="">
      <fieldset disabled={saving || busy} className="min-w-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-white/15 pb-3">
          <button type="button" className={btn} onClick={() => leave() && onClose()}>
            <ArrowLeft size={16} />
            {L('back', 'Retour', 'Back')}
          </button>
          <strong className="text-sm tracking-widest text-[#23c7be]">PLATES</strong>
          <select
            className={field + ' !w-28'}
            aria-label={L('act', 'Acte', 'Act')}
            value={act}
            onChange={(e) => {
              if (leave()) {
                setAct(e.target.value);
                reset(scenes(e.target.value)[0] ?? null);
              }
            }}
          >
            {project.chapters.map((a) => (
              <option value={a.id} key={a.id}>
                {L('act', 'Acte', 'Act')} {a.number}
              </option>
            ))}
          </select>
          {scene && (
            <select
              className={field + ' flex-1 basis-48'}
              aria-label={L('scene', 'Scène', 'Scene')}
              value={scene.id}
              onChange={(e) => leave() && reset(scenes(act).find((s) => s.id === e.target.value))}
            >
              {scenes(act).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          )}
          {scene && (
            <button type="button" className={btn} onClick={() => leave() && reset()}>
              <Plus size={16} />
              Plate
            </button>
          )}
        </div>
        <div role="status" className="py-2 text-sm text-teal-100">
          {busy ? L('wait', 'Préparation…', 'Preparing…') : notice}
        </div>
        <ScenoramaScript onSave={onSave} act={project.chapters.find(c => c.id === act)} scene={scene} segment={segment} project={project} t={t}>
        {!scene ? (
          <div className="py-16 text-center">
            <Layers className="mx-auto mb-4 text-[#23c7be]" />
            <p className="mb-4">
              {L(
                'empty',
                'Enregistrez un MASTER dans cet acte pour préparer vos plans.',
                'Save a MASTER in this act to prepare your shots.',
              )}
            </p>
            <button type="button" className={main} onClick={() => openMaster(act)}>
              MASTER
            </button>
          </div>
        ) : (
          <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="min-w-0">
              {view ? (
                <>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <b className="truncate">{view.title}</b>
                    <button type="button" className={btn + ' shrink-0'} onClick={() => unmask(!unmasked)}>
                      {unmasked ? '16:9' : '1:1'}
                    </button>
                  </div>
                  <div
                    className={
                      'relative mx-auto w-full overflow-hidden bg-black ' +
                      (unmasked ? 'aspect-square max-w-[60vh]' : 'aspect-video max-w-[106vh]')
                    }
                    data-plate-mask={unmasked ? '1:1' : '16:9'}
                  >
                    <img
                      key={view.image_url}
                      className="h-full w-full object-cover"
                      src={view.image_url}
                      alt={view.title}
                      onLoad={() => loaded(view.image_url)}
                      onError={() => say(L('error', 'Image inaccessible', 'Image unavailable'))}
                    />
                    {unmasked && (
                      <div
                        className="absolute inset-x-0 top-[21.875%] aspect-video border-y border-[#23c7be]"
                        style={{ boxShadow: '0 0 0 100vh #0008' }}
                      />
                    )}
                  </div>
                </>
              ) : (
                <>
                  <select
                    className={field + ' mb-2'}
                    value={master.id}
                    aria-label="MASTER"
                    onChange={(e) => reset(scene, e.target.value)}
                  >
                    {lib.masters
                      .filter((m) => scene.master_ids.includes(m.id))
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          M{lib.masters.indexOf(m) + 1} · {m.title}
                        </option>
                      ))}
                  </select>
                  <Composition
                    key={master.id}
                    master={master}
                    image={image}
                    onReady={loaded}
                    disabled={busy || saving}
                    crop={draft.crop}
                    onChange={(crop) => edit({ crop })}
                    L={L}
                  />
                  <div className="mt-2 flex items-center justify-between gap-2 text-xs text-white/80">
                    {ready === master.id && (
                      <div className="w-1/3 max-w-60 shrink-0">
                        <CropPreview image={image} crop={draft.crop} />
                        <span>{L('window', 'Découpe · masque 16:9', 'Crop · 16:9 mask')}</span>
                      </div>
                    )}
                    <span>
                      {L(
                        'help',
                        'Tracez la zone, déplacez-la ou tirez le coin turquoise.',
                        'Draw a selection, drag it or resize using the teal corner.',
                      )}
                    </span>
                    <button type="button" className={btn} onClick={() => edit({ crop: full })}>
                      {L('reset', 'Réinitialiser', 'Reset')}
                    </button>
                  </div>
                </>
              )}
            </div>
            {editor}
          </div>
        )}
        </ScenoramaScript>
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/15 py-3">
          <button type="button" className={btn} aria-pressed={!all} onClick={() => scope(false)}>
            {L('scene', 'Scène', 'Scene')} · {linked.length}
          </button>
          <button type="button" className={btn} aria-pressed={all} onClick={() => scope(true)}>
            {L('project', 'Projet', 'Project')} · {lib.plates.length}
          </button>
          <select
            className={field + ' !w-40'}
            aria-label={L('filter', 'Filtrer', 'Filter')}
            value={filter}
            onChange={(e) => byType(e.target.value)}
          >
            <option value="">{L('types', 'Tous les plans', 'All shots')}</option>
            {options}
          </select>
          <label className="flex min-w-0 flex-1 basis-52 items-center gap-2">
            <Search size={16} />
            <input
              type="search"
              placeholder={L('search', 'Personnage, expression, action…', 'Character, expression, action…')}
              value={query}
              onChange={(e) => search(e.target.value)}
              className={field}
            />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
          {visible.map((p) => (
            <button
              type="button"
              key={p.id}
              disabled={!scene}
              aria-pressed={view?.id === p.id}
              className="min-w-0 border border-white/20 p-1 text-left text-xs aria-pressed:border-[#23c7be]"
              onClick={() => {
                if (leave()) {
                  show(p);
                  say('');
                  unmask(false);
                }
              }}
            >
              <img loading="lazy" className="aspect-video w-full object-cover" src={p.image_url} alt="" />
              <span className="block truncate text-teal-200">
                P{lib.plates.indexOf(p) + 1} · {shotName(p.shot)}
              </span>
              <span className="block truncate" title={p.title}>
                {p.title}
              </span>
            </button>
          ))}
        </div>
      </fieldset>
    </section>
  );
}
