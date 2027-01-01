import ScenoramaScript from './ScenoramaScript.jsx';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Clapperboard, Save, Upload } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useAiPriceQuote } from '@/hooks/useAiPriceQuote';
import VaultPickerModal from './VaultPickerModal';
import { masterInput, masterScenes, saveMaster } from './scenoramaMasterModel.js';
import { newProduction } from './scenoramaProduction.js';

const btn =
  'inline-flex min-h-8 items-center justify-center gap-1 border border-white/20 px-2 py-1 text-xs font-bold hover:border-[#23c7be] disabled:opacity-40 aria-pressed:border-[#23c7be] aria-pressed:bg-[#153c3c]';
const primary = btn + ' bg-[#23c7be] text-black';
const field =
  'block w-full min-w-0 border border-white/20 bg-[#181d21] p-2 text-sm text-white focus:border-[#23c7be]';
const caption = 'mb-2 block text-xs font-bold text-teal-200';
const toggle = (ids, id) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);

function Generate({ input, run, label }) {
  const { quote, loading } = useAiPriceQuote({
    service: 'generate-image',
    kind: 'image',
    input: { prompt: input.prompt, resolution: '2K', aspect_ratio: '16:9' },
  });
  const price = Number(quote?.credits);
  const ready = !loading && !!quote?.model_key && Number.isFinite(price) && price > 0;
  return (
    <button type="button" className={primary + ' w-full'} disabled={!ready} onClick={() => run(quote)}>
      {ready
        ? label('generate', 'Générer', 'Generate') + ' · ' + price + ' ' + label('credits', 'crédits', 'credits')
        : loading
          ? label('pricing', 'Calcul…', 'Checking…')
          : label('noPrice', 'Prix indisponible', 'Price unavailable')}
    </button>
  );
}

export default function ScenoramaMaster({
  project,
  chapter,
  segment,
  onSave,
  onClose,
  saving,
  t,
  email,
  getReferences,
  prepareInput,
  Shop,
  Picker,
}) {
  const label = (key, fr, en) => t('scenorama.master.' + key, { fr, en });
  const library = project.production_settings?.scenorama ?? newProduction();
  const [actId, setActId] = useState(chapter.id);
  const act = project.chapters.find((a) => a.id === actId);
  const choices = masterScenes(act, library);
  const blank = (a) => ({ title: '', chapter_id: a.id, segment_ids: a.segments.some(s=>s.id===segment.id)?[segment.id]:[], master_ids: [] });
  const initial = choices.find((s) => s.segment_ids?.includes(segment.id)) ?? choices.find(s=>!s.id);
  const [scene, setScene] = useState(() => ({ ...blank(act), ...initial }));
  const masterFor = (s) => library.masters.find((m) => m.id === s.active_master_id);
  const [draft, setDraft] = useState(() => masterFor(scene) ?? {});
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [modal, setModal] = useState('');
  const [full, setFull] = useState(false);
  const [pendingImage, setPendingImage] = useState(false);
  const [broken, setBroken] = useState('');
  const [gallery, setGallery] = useState('scene');
  const lock = useRef(false);
  const file = useRef(null);
  const discard = label('discard', 'Abandonner les changements non enregistrés ?', 'Discard unsaved changes?');
  const leave = () => !lock.current && (!dirty || window.confirm(discard));
  useEffect(() => {
    if (!dirty && !busy) return;
    function protect(e) {
      e.preventDefault();
      e.returnValue = '';
    }
    window.addEventListener('beforeunload', protect);
    return () => window.removeEventListener('beforeunload', protect);
  }, [dirty, busy]);

  function selectScene(a, s) {
    if (!leave()) return;
    const next = { ...blank(a), ...s };
    setActId(a.id);
    setScene(next);
    setDraft(masterFor(next) ?? {});
    setPendingImage(false);
    setDirty(false);
    setMessage('');
    setGallery('scene');
    setFull(false);
  }
  function editScene(change) {
    setScene({ ...scene, ...change });
    setDirty(true);
    setMessage('');
  }
  function revise(change) {
    const { id, ...rest } = draft;
    // Only local text corrections can keep the ID. Shared or visual edits still fork.
    if (id && scene.master_ids.includes(id) && Object.keys(change).every(k=>k==='direction'||k==='title')
        && !library.scenes.some(s=>s.id!==scene.id && s.master_ids.includes(id))) {
      setDraft({...draft,...change});
      setDirty(true);
      setMessage('');
      return;
    }
    if (change.image_url && change.image_url !== draft.image_url) delete rest.face_zones;
    setDraft({ ...rest, ...(id ? { parent_id: id } : {}), ...change });
    setDirty(true);
    setMessage('');
  }
  function restartMaster() {
    if (lock.current || !draft.image_url) return;
    if (pendingImage && !window.confirm(label('restartConfirm',
      'Écarter cette image non enregistrée ? Les consignes et les références seront conservées.',
      'Discard this unsaved image? Your instructions and references will be kept.'))) return;
    setDraft({
      title: draft.title,
      direction: draft.direction,
      character_ids: cast,
      location_ids: locations,
      references: current.references,
      parent_id: draft.id ?? draft.parent_id,
    });
    setPendingImage(false);
    setBroken('');
    setFull(false);
    setDirty(true);
    setMessage(label('restartReady',
      'Consignes et références conservées. Modifiez la mise en scène avant de générer.',
      'Instructions and references kept. Edit the stage direction before generating.'));
  }
  function choose(master) {
    if (dirty && draft.image_url && (!draft.id || library.masters.find(m=>m.id===draft.id)!==draft) && !window.confirm(discard)) return;
    setPendingImage(false);
    setDraft(master);
    setDirty(true);
    setFull(false);
    setMessage('');
  }
  const linked = scene.segment_ids.includes(segment.id) ? segment : act.segments.find((s) => scene.segment_ids.includes(s.id));
  const ids = (key) => draft[key] ?? linked?.[key] ?? [];
  const cast = ids('character_ids'),
    locations = ids('location_ids');
  const assets = [
    ...project.locations.map((item) => ({ item, kind: 'location', selected: locations.includes(item.id) })),
    ...project.characters.map((item) => ({ item, kind: 'character', selected: cast.includes(item.id) })),
  ];
  const entries = assets
    .filter((a) => a.selected)
    .map(({ item, kind }) => {
      const refs = getReferences(item, kind, act, linked);
      const details =
        kind === 'character'
          ? { ...act.appearance_continuity?.[item.id], ...linked?.character_directions?.[item.id] }
          : { set: linked?.location_changes?.[item.id] };
      return {
        id: item.id,
        name: item.name,
        label: (kind === 'character' ? 'Cast: ' : 'Set: ') + item.name,
        gallery: refs.gallery,
        urls: draft.references?.[item.id] ?? refs.selected,
        details: Object.entries(details)
          .filter(([, v]) => typeof v === 'string' && v.trim())
          .map(([k, v]) => k + ': ' + v)
          .join('; '),
      };
    });
  const input = masterInput(draft, entries, draft.image_url);
  const title =
    draft.title ??
    (scene.script_number ? scene.title.split(/SC[ÈE]NE\s+\d+\s*[—:-]?\s*/i).at(-1) || scene.title : scene.title);
  const current = {
    ...draft,
    title: title.trim(),
    character_ids: cast,
    location_ids: locations,
    references: Object.fromEntries(entries.map((e) => [e.id, e.urls])),
  };
  const linkedMasters = library.masters.filter((m) => scene.master_ids.includes(m.id));
  const shown = gallery === 'all' ? library.masters : linkedMasters;
  const replaceImage = () => !pendingImage || window.confirm(discard);
  const nameOK = Boolean(scene.title.trim() && current.title);
  async function task(status, fn) {
    if (lock.current || saving) return;
    lock.current = true;
    setBusy(status);
    setMessage('');
    setModal('');
    try {
      await fn();
    } catch (error) {
      setMessage(error.message || label('failed', 'Échec de l’opération', 'Operation failed'));
    } finally {
      lock.current = false;
      setBusy('');
    }
  }
  function importImage(url, source) {
    if (!url) throw new Error(label('missing', 'Image manquante', 'Missing image'));
    revise({ image_url: url, source, position_x: 50, position_y: 50, source_prompt: '' });
    setFull(false);
    setBroken('');
    setPendingImage(true);
  }
  async function save() {
    const result = saveMaster(project, scene, current, {updateText:true});
    const saved = await onSave(result.next, { silent: true });
    const stored = saved?.production_settings?.scenorama;
    if (
      !stored?.scenes?.some((s) => s.id === result.scene.id && s.active_master_id === result.master.id) ||
      !stored.masters.some((m) => m.id === result.master.id && m.image_url === result.master.image_url)
    ) {
      throw new Error(
        label(
          'retry',
          'Sauvegarde non confirmée. Réessayer sans régénérer.',
          'Save unconfirmed. Retry without generating again.',
        ),
      );
    }
    setPendingImage(false);
    setScene(result.scene);
    setDraft(result.master);
    setDirty(false);
    setGallery('scene');
    setMessage(label('saved', 'Master enregistré', 'Master saved'));
  }
  async function generate(quote) {
    const payload = await prepareInput(input.prompt, input.references, '16:9', t, quote);
    const result = await base44.integrations.Core.GenerateImage(payload);
    if (!result?.file_url) throw new Error(label('missing', 'Image manquante', 'Missing image'));
    revise({
      references: current.references,
      character_ids: cast,
      location_ids: locations,
      image_url: result.file_url,
      source: 'generated',
      source_prompt: input.prompt,
      position_x: 50,
      position_y: 50,
      parent_id: draft.id ?? draft.parent_id,
    });
    setBroken('');
    setFull(false);
    setPendingImage(true);
  }
  const sceneIndex = choices.findIndex((s) =>
    scene.id ? s.id === scene.id : scene.script_number != null && scene.script_number === s.script_number,
  );
  const savingText = label('saving', 'Enregistrement…', 'Saving…');
  return (
    <section data-scenorama-master="" className="mx-auto max-w-[1900px] bg-[#0d1013] p-3 text-white">
      <fieldset disabled={saving || !!busy} className="min-w-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-white/15 pb-3">
          <button type="button" className={btn} onClick={() => leave() && onClose()}>
            <ArrowLeft size={16} />
            {label('back', 'Retour', 'Back')}
          </button>
          <strong className="mr-2 text-sm tracking-widest text-[#23c7be]">{label('sceneImage', 'Image de scène', 'Scene image')}</strong>
          <select
            className={field + ' !w-24'}
            aria-label={label('act', 'Acte', 'Act')}
            value={actId}
            onChange={(e) => {
              const a = project.chapters.find((c) => c.id === e.target.value);
              selectScene(a, masterScenes(a, library)[0]);
            }}
          >
            {project.chapters.map((a) => (
              <option key={a.id} value={a.id}>
                {label('act', 'Acte', 'Act')} {a.number}
              </option>
            ))}
          </select>
          <select
            className={field + ' flex-1 basis-48'}
            aria-label={label('scene', 'Scène', 'Scene')}
            value={sceneIndex}
            onChange={(e) => selectScene(act, choices[Number(e.target.value)])}
          >
            {sceneIndex < 0 && <option value="-1">{label('new', 'Nouvelle scène', 'New scene')}</option>}
            {choices.map((s, i) => (
              <option key={s.id || i} value={i}>
                {s.title}
              </option>
            ))}
          </select>
          <button type="button" className={btn} onClick={() => selectScene(act, null)}>
            + {label('scene', 'Scène', 'Scene')}
          </button>
          <button
            type="button"
            className={primary}
            disabled={!dirty || !nameOK || !draft.image_url || broken === draft.image_url}
            onClick={() => task(savingText, save)}
          >
            <Save size={16} />
            {label('save', 'Enregistrer', 'Save')}
          </button>
        </div>
        <div role="status" className="py-2 text-xs text-teal-100">
          {busy ||
            message ||
            (dirty ? label('dirty', 'Modifications non enregistrées', 'Unsaved changes') : project.title)}
        </div>
        <ScenoramaScript onSave={onSave} act={act} scene={scene} segment={segment} project={project} t={t}>
        <div className="grid min-w-0 gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(280px,31%)]">
          <div className="min-w-0">
            <div
              className="relative mx-auto aspect-video w-full max-w-[108vh] overflow-hidden border border-white/20 bg-black"
              data-master-mask="16:9"
            >
              {draft.image_url && broken !== draft.image_url ? (
                <img
                  src={draft.image_url}
                  alt={title}
                  onError={() => setBroken(draft.image_url)}
                  className={'h-full w-full ' + (full ? 'object-contain' : 'object-cover')}
                  style={{
                    objectPosition: full
                      ? 'center'
                      : (draft.position_x ?? 50) + '% ' + (draft.position_y ?? 50) + '%',
                  }}
                />
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-3 text-center text-sm text-white/70">
                  <Clapperboard size={32} />
                  {draft.image_url
                    ? label('broken', 'Image inaccessible', 'Image unavailable')
                    : label(
                        'empty',
                        'Importez ou générez le plan large de la scène.',
                        'Import or generate the wide master shot.',
                      )}
                </div>
              )}
            </div>
            <div className="my-2 flex flex-wrap items-center gap-2">
              <button type="button" className={btn} aria-pressed={!full} onClick={() => setFull(false)}>
                16:9
              </button>
              <button type="button" className={btn} aria-pressed={full} onClick={() => setFull(true)}>
                {label('full', 'Image entière', 'Full image')}
              </button>
              {draft.image_url && (
                <button type="button" className={btn} onClick={restartMaster}>
                  {label('restart', 'Recommencer', 'Start over')}
                </button>
              )}
              {draft.image_url &&
                !full &&
                ['x', 'y'].map((axis) => (
                  <label key={axis} className="flex items-center gap-1 text-xs uppercase">
                    {axis}
                    <input
                      className="w-20 accent-[#23c7be]"
                      type="range"
                      value={draft['position_' + axis] ?? 50}
                      onChange={(e) => revise({ ['position_' + axis]: Number(e.target.value) })}
                    />
                  </label>
                ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btn} onClick={() => replaceImage() && setModal('vault')}>
                {label('vault', 'Voûte', 'Vault')}
              </button>
              <button type="button" className={btn} onClick={() => replaceImage() && file.current.click()}>
                <Upload size={15} />
                {label('upload', 'Téléverser', 'Upload')}
              </button>
              <input
                hidden
                type="file"
                ref={file}
                accept="image/*"
                onChange={(e) => {
                  const image = e.target.files?.[0];
                  e.target.value = '';
                  if (image)
                    task(label('uploading', 'Téléversement…', 'Uploading…'), async () =>
                      importImage((await base44.integrations.Core.UploadFile({ file: image })).file_url, 'upload'),
                    );
                }}
              />
              <button type="button" className={btn} onClick={() => replaceImage() && setModal('shop')}>
                Assets Shop
              </button>
              {act.master_reference_url && (
                <button
                  type="button"
                  className={btn}
                  onClick={() => replaceImage() && importImage(act.master_reference_url, 'chapter')}
                >
                  {label('actRef', 'Référence de l’acte', 'Act reference')}
                </button>
              )}
            </div>
            <div className="my-3 flex flex-wrap gap-2 border-t border-white/15 pt-3">
              <button
                type="button"
                className={btn}
                aria-pressed={gallery === 'scene'}
                onClick={() => setGallery('scene')}
              >
                {label('scene', 'Scène', 'Scene')} · {linkedMasters.length}
              </button>
              <button
                type="button"
                className={btn}
                aria-pressed={gallery === 'all'}
                onClick={() => setGallery('all')}
              >
                {label('reuse', 'Projet', 'Project')} · {library.masters.length}
              </button>
              <button type="button" className={btn} onClick={() => choose({})}>
                + Master
              </button>
            </div>
            <div className="grid gap-2 pb-2 [grid-template-columns:repeat(auto-fill,minmax(min(112px,100%),1fr))]">
              {shown.map((m) => (
                <button
                  type="button"
                  key={m.id}
                  onClick={() => choose(m)}
                  aria-pressed={draft.id === m.id}
                  className="min-w-0 border border-white/20 p-1 text-left text-xs aria-pressed:border-[#23c7be]"
                  title={m.title}
                >
                  <img
                    src={m.image_url}
                    alt=""
                    className="aspect-video w-full object-cover"
                    style={{ objectPosition: (m.position_x ?? 50) + '% ' + (m.position_y ?? 50) + '%' }}
                  />
                  <span className="block truncate pt-1">
                    <b className="text-teal-200">M{library.masters.indexOf(m) + 1} </b>
                    {m.id === scene.active_master_id ? '✓ ' : ''}
                    {m.title}
                  </span>
                </button>
              ))}
            </div>
          </div>
          <aside className="min-w-0 space-y-3 bg-[#14181c] p-3 lg:max-h-[74vh] lg:overflow-y-auto">
            <label className={caption}>
              {label('sceneTitle', 'Nom de la scène', 'Scene name')}
              <input
                className={field}
                value={scene.title}
                onChange={(e) => editScene({ title: e.target.value })}
              />
            </label>
            <div>
              <span className={caption}>{label('segments', 'Segments associés', 'Linked segments')}</span>
              <div className="flex gap-1">
                {act.segments.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className="h-9 flex-1 border border-white/20 text-xs aria-pressed:bg-[#23c7be] aria-pressed:text-black"
                    aria-pressed={scene.segment_ids.includes(s.id)}
                    onClick={() => editScene({ segment_ids: toggle(scene.segment_ids, s.id) })}
                  >
                    {s.number}
                  </button>
                ))}
              </div>
            </div>
            <label className={caption}>
              {label('title', 'Nom du master', 'Master name')}
              <input className={field} value={title} onChange={(e) => revise({ title: e.target.value })} />
            </label>
            <label className={caption}>
              {label('direction', 'Mise en scène', 'Stage direction')}
              <textarea
                className={field}
                rows={4}
                value={draft.direction ?? ''}
                onChange={(e) => revise({ direction: e.target.value })}
                placeholder={label(
                  'hint',
                  'Positions, regards, costumes, accessoires, lumière…',
                  'Positions, eyelines, wardrobe, props, lighting…',
                )}
              />
            </label>
            {['location', 'character'].map((kind) => (
              <div key={kind}>
                <span className={caption}>
                  {kind === 'location' ? label('sets', 'Décors', 'Sets') : label('cast', 'Distribution', 'Cast')}
                </span>
                <div className="flex flex-wrap gap-1">
                  {assets
                    .filter((a) => a.kind === kind)
                    .map(({ item, selected }) => (
                      <button
                        type="button"
                        className={btn}
                        key={item.id}
                        aria-pressed={selected}
                        onClick={() => revise({ [kind + '_ids']: toggle(ids(kind + '_ids'), item.id) })}
                      >
                        {item.image_url && (
                          <img src={item.image_url} loading="lazy" alt="" className="h-6 w-6 object-cover" />
                        )}
                        {item.name}
                      </button>
                    ))}
                </div>
              </div>
            ))}
            {entries.length > 0 && (
              <details>
                <summary className="cursor-pointer text-sm">
                  {label('refs', 'Références', 'References')} · {input.references.length}/14
                </summary>
                {entries.map((e) => (
                  <Picker
                    key={e.id}
                    title={e.name}
                    images={[...new Set([...e.gallery, ...e.urls])]}
                    selected={e.urls}
                    onChange={(urls) => revise({ references: { ...draft.references, [e.id]: urls } })}
                  />
                ))}
              </details>
            )}
            {draft.image_url && (
              <p className="text-xs text-white/75">
                {label(
                  'version',
                  'Le plan affiché sert de référence. Chaque version enregistrée conserve l’original.',
                  'The displayed shot is used as a reference. Saving a version keeps the original.',
                )}
              </p>
            )}
            {input.references.length > 14 ? (
              <p role="alert">
                {label(
                  'limit',
                  'Limite de 14 références, master compris.',
                  'Maximum 14 references including master.',
                )}
              </p>
            ) : pendingImage ? (
              <p className="text-xs text-teal-200">
                {label(
                  'keep',
                  'Enregistrez cette image avant de générer une variante.',
                  'Save this image before generating a variation.',
                )}
              </p>
            ) : nameOK && (draft.direction?.trim() || entries.length > 0) ? (
              <Generate
                key={JSON.stringify(input)}
                input={input}
                run={quote => task(label('generating', 'Génération…', 'Generating…'), () => generate(quote))}
                label={label}
              />
            ) : (
              <p className="text-xs text-white/60">
                {label(
                  'required',
                  'Pour générer, nommez la scène et ajoutez des consignes ou des sujets.',
                  'To generate, name the scene and add directions or subjects.',
                )}
              </p>
            )}
          </aside>
        </div>
        </ScenoramaScript>
      </fieldset>
      {modal === 'vault' && (
        <VaultPickerModal
          userEmail={email}
          allowUpload
          onSelect={(url) => {
            setModal('');
            importImage(url, 'vault');
          }}
          onClose={() => setModal('')}
        />
      )}
      {modal === 'shop' && (
        <Shop
          onSelect={(url) => {
            setModal('');
            importImage(url, 'assets_shop');
          }}
          onClose={() => setModal('')}
        />
      )}
    </section>
  );
}
