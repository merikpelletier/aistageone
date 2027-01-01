import ScenoramaMix from './ScenoramaMix.jsx';
import ScenoramaSoundPanel from './ScenoramaSoundPanel.jsx';
import {resolveMix} from './scenoramaMix.js';
import ShotComposition from './ShotComposition.jsx';
import {acceptHD,acceptComposition} from './scenoramaHD.js';
import ScenoramaFrame from './ScenoramaFrame.jsx';
import ScenoramaPlates from './ScenoramaPlates.jsx';
import { frameBox, MAX_ZOOM } from './scenoramaFrame.js';
import { assignLineShot, wordsOf } from './scenoramaLineShots.js';
import ScenoramaScript from './ScenoramaScript.jsx';
import ScenoramaTiming, { useTakePreview } from './ScenoramaTiming.jsx';
import { performanceTrack, relativeCut, orderedLines } from './scenoramaSync.js';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, ArrowLeft, Play, Pause, Save, Trash2, ChevronLeft, ChevronRight, Copy, Scissors } from 'lucide-react';
import { newProduction } from './scenoramaProduction.js';
import {
  segmentEdits,
  saveMontage,
  framing,
  pose,
  layers,
  track,
  atTime,
  addShot,
  splitAt,
  moveCut,
} from './scenoramaMontageModel.js';

const button =
  'inline-flex min-h-9 shrink-0 items-center justify-center gap-2 border border-white/20 px-3 py-1.5 text-sm font-bold hover:border-[#23c7be] disabled:opacity-40 aria-pressed:border-[#23c7be] aria-pressed:bg-[#144341]';
const field = 'min-w-0 border border-white/20 bg-[#191e23] px-2 py-2 text-sm text-white';
const accent = button + ' bg-[#23c7be] text-black';
const pct = (n) => n * 100 + '%';
const timeText = (n) => n.toFixed(2) + ' s';
// Register only the reused images still present when the montage is saved.
// The media and original shots stay untouched, even across acts.
function linkReusedImages(project, edits, reused) {
  if (!reused.size) return project;
  const settings = project.production_settings;
  const lib = settings.scenorama;
  const scenes = lib.scenes.map(scene => {
    let next = scene;
    for (const edit of edits) {
      const id = edit.source_id;
      if (edit.scene_id !== scene.id || !reused.has(id)) continue;
      const key = lib.plates.some(p => p.id === id) ? 'plate_ids' : 'master_ids';
      if (!next[key].includes(id)) next = { ...next, [key]: [...next[key], id] };
    }
    return next;
  });
  return { ...project, production_settings: { ...settings, scenorama: { ...lib, scenes } } };
}

function ShotImagePicker({ project, sid, edits, sources, target, L, close, apply }) {
  const dialog = useRef(null);
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  const groups = [];
  const saved = project.production_settings.scenorama.edits;
  project.chapters.forEach((act, a) => act.segments.forEach((part, s) => {
    const shots = (part.id === sid ? edits : saved.filter(e => e.segment_id === part.id))
      .map((shot, i) => ({ shot, number: i + 1, image: sources.get(shot.source_id) }))
      .filter(({ shot, image }) => shot.id !== target.id && image?.image_url);
    if (shots.length) groups.push({ id: part.id, act: a + 1, segment: s + 1, shots });
  }));
  return (
    <dialog ref={dialog} onCancel={close} aria-labelledby="reuse-title"
      className="m-auto max-h-[85dvh] w-[min(92vw,880px)] overflow-y-auto border border-white/20 bg-[#111418] p-0 text-white backdrop:bg-black/75">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-white/15 bg-[#111418] px-4 py-2">
        <strong id="reuse-title">{L('reuseImage','Réutiliser une image','Reuse an image')}</strong>
        <button type="button" className={button} onClick={close} aria-label={L('closeTool','Fermer','Close')}><X size={16}/></button>
      </div>
      {!groups.length && <p className="p-4">{L('emptyReuse','Aucun autre plan avec une image dans ce projet.','No other shot with an image in this project.')}</p>}
      {groups.map(group => (
        <section key={group.id} className="px-4 py-3">
          <h3 className="mb-2 text-sm font-bold text-teal-200">
            {L('reuseAct','Acte','Act')} {group.act} · {L('reuseSegment','Segment','Segment')} {group.segment}
          </h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {group.shots.map(({shot, number, image}) => {
              const { x, y, zoom } = pose(shot, 0);
              const position = x + '% ' + y + '%';
              return <button type="button" key={shot.id} onClick={() => apply(shot)}
                className="min-w-0 border border-white/15 bg-black/30 text-left hover:border-teal-300 focus-visible:outline-teal-300">
                <span className="block aspect-video overflow-hidden">
                  <img src={image.image_url} alt="" loading="lazy" className="h-full w-full object-cover"
                    style={{ objectPosition: position, transformOrigin: position, transform: 'scale('+zoom+')' }}
                    onError={event => { event.currentTarget.closest('button').disabled = true; }}/>
                </span>
                <span className="block truncate p-1.5 text-xs">{L('reuseShot','Plan','Shot')} {number}{image.title ? ' · '+image.title : ''}</span>
              </button>;
            })}
          </div>
        </section>
      ))}
    </dialog>
  );
}

function Mask({ clips, time, sources, empty, error, solo, review }) {
  const current=clips[atTime(clips,time)];
  const comparing=review?.candidate;
  const isolated=(comparing || review?.expression) && current ? [{clip:current,alpha:1,progress:(time-current.start)/current.duration}] : null;
  const last = clips.at(-1);
  return (
    <div
      ref={review?.setMask} data-webtoon-fixed-mask="true"
      className="relative isolate mx-auto aspect-video w-full max-w-[min(135vh,100%)] overflow-hidden bg-black shadow-2xl"
    >
      {!last && (
        <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white/70">
          {empty}
        </div>
      )}
      {(isolated ?? (solo && last
        ? [{ clip: clips[atTime(clips, time)], alpha: 1, progress: solo === 'end' ? 1 : 0 }]
        : layers(clips, time))
      ).map(({ clip, alpha, progress }) => {
        const { zoom, x, y } = pose(clip.edit, progress);
        const src = sources.get(clip.edit.source_id);
        const proposal=comparing && review.after;
        const url=proposal ? comparing.url : src?.image_url;
        return (
          <img
            key={clip.edit.id + (proposal ? url : "")}
            data-edit={clip.edit.id}
            alt={src?.title || ''}
            draggable={false}
            onLoad={proposal ? review.loaded : undefined}
            onError={proposal ? review.failed : error}
            src={url}
            className="absolute inset-0 h-full w-full object-cover"
            style={{
              opacity: alpha,
              objectPosition: x + '% ' + y + '%',
              transformOrigin: x + '% ' + y + '%',
              transform: 'scale(' + zoom + ')',
            }}
          />
        );
      })}
      {!comparing && !solo && last?.edit.fade_out && (
        <div
          className="absolute inset-0 bg-black"
          style={{
            opacity: Math.max(
              0,
              Math.min(1, 1 - (last.end - time) / Math.min(last.duration, last.edit.fade ?? 0.5)),
            ),
          }}
        />
      )}
    </div>
  );
}
function Seconds({ value, onChange, className }) {
  const [input, setInput] = useState(String(value));
  useEffect(() => {
    setInput(String(value));
  }, [value]);
  return (
    <input
      type="number"
      min=".05"
      max="86400"
      step=".01"
      className={className}
      value={input}
      onChange={(e) => {
        setInput(e.target.value);
        const n = Number(e.target.value);
        if (n >= 0.05 && n <= 86400) onChange(n);
      }}
      onBlur={() => setInput(String(value))}
    />
  );
}
function same(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  return Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => same(a[k], b[k]));
}
export default function ScenoramaMontage({ user, ownerId, project, chapter, segment, onClose, onSave, saving, t, prepareInput, masterEditor, editorRef, tool, proposals, setProposals, library, write, imageTool, shotTools, closeTool }) {
  const L = (key, fr, en) => t('scenorama.montage.' + key, { fr, en });
  const lib = project.production_settings?.scenorama ?? newProduction();
  const [actId, setAct] = useState(chapter.id),
    [sid, setSegment] = useState(segment.id);
  const act = project.chapters.find((c) => c.id === actId);
  const segmentSource = act.segments.find((s) => s.id === sid);
  const [measured, setMeasured] = useState(null);
  const part = useMemo(() => {
    const lines = orderedLines(segmentSource);
    if (!measured || measured.segment !== sid || segmentSource.audio_sequence?.length || lines.length !== 1)
      return segmentSource;
    return {
      ...segmentSource,
      text_boxes: segmentSource.text_boxes.map((line) =>
        line.id === lines[0].id ? { ...line, audio_duration: measured.length } : line,
      ),
    };
  }, [measured, sid, segmentSource]);
  const scenes = lib.scenes.filter((s) => s.chapter_id === actId);
  const defaultScene = (id) => lib.scenes.find((s) => s.segment_ids.includes(id))?.id;
  const [bank, choose] = useState(()=>segmentEdits(lib,sid)[0]?.scene_id??defaultScene(sid)),
    scene = scenes.find((s) => s.id === bank) ?? scenes[0];
  const workingScene=editorRef && scene ? {...scene,segment_ids:[sid],script_number:undefined} : scene;
  const [edits, setEdits] = useState(() => segmentEdits(lib, sid)),
    [dirty, change] = useState(false);
  const [pickingImage, setPickingImage] = useState(false);
  const reused = useRef(new Set());
  const [tab,setTab]=useState('image');
  const [pendingMix,setMix]=useState(null);
  const soundtrack=pendingMix??lib.soundtrack;
  const [time, seek] = useState(0),
    [playing, play] = useState(false),
    [notice, say] = useState('');
  const [solo, setSolo] = useState(null);
  const [mode, setMode] = useState(editorRef && orderedLines(segment).length?'select':'append'),
    [edge, setEdge] = useState('start'),
    [audioLength, setLength] = useState(0);
  const timeline = useRef();
  const audio = useRef(),
    raf = useRef(),
    lock = useRef(false),
    run = useRef(0);
  const [trials, storeTrials] = useState(() => new Map());
  const takes = useMemo(() => trials.get(sid) ?? new Map(), [trials, sid]);
  const result = useMemo(() => performanceTrack(edits, part, takes), [edits, part, takes]);
  const { clips, cues } = result;
  const sources = useMemo(() => new Map([...lib.masters, ...lib.plates].map((s) => [s.id, s])), [lib]);
  const labels = useMemo(
    () =>
      new Map([
        ...lib.masters.map((m, i) => [m.id, 'M' + (i + 1)]),
        ...lib.plates.map((p, i) => [p.id, 'P' + (i + 1)]),
      ]),
    [lib],
  );
  const available = scene
    ? [...scene.master_ids, ...scene.plate_ids].map((id) => sources.get(id)).filter(Boolean)
    : [];
  const [editingScene, editScene] = useState(false);
  const [draft, setDraft] = useState(null);
  const [ratio, loaded] = useState(0);
  const [creating, busy] = useState(false);
  const [pending, setPending] = useState(false);
  const image = useRef(null);
  const [stage,setStage]=useState(null);
  const [mask,setMask]=useState(null);
  const [reviewBar,setReviewBar]=useState(null);
  const [before,setBefore]=useState(null);
  const [imageState,setImageState]=useState(null);
  const [marking,mark]=useState(false);
  useEffect(()=>{if(!imageTool) mark(false)},[imageTool]);
  const master = available.find(s => s.id === scene.active_master_id) ??
    available.find(s => scene.master_ids.includes(s.id));
  const source = draft?.source;
  const canDiscard = () => !creating && (!pending || window.confirm(
    L('discardPlate','Abandonner la variante non enregistrée ?', 'Discard unsaved variation?')));
  function cancel() {
    if (!canDiscard()) return false;
    setPending(false);
    if (draft?.reusedImage) reused.current.delete(draft.reusedImage);
    setDraft(null);
    return true;
  }
  function frameSource(asset, selection = draft, point) {
    stop();
    if (source?.id !== asset.id) loaded(0);
    setPending(false);
    setDraft({...selection, composing:false, choosingAngle:false, source:asset, point:point ?? framing({x:asset.position_x,y:asset.position_y})});
    say('');
  }
  function direct({line}, range) {
    if (!master || saving || !canDiscard()) return;
    closeTool?.();
    const words = wordsOf(line.text);
    const [first,last] = range ?? [0,words.length];
    const linked = edits.filter(e => e.timing.line_id === line.id &&
      e.timing.from < last/words.length && e.timing.to > first/words.length);
    const previous = linked[0];
    const priorScene=scenes.find(s=>s.id===previous?.scene_id);
    if(priorScene)choose(priorScene.id);
    const asset = (priorScene && sources.get(previous.source_id)) || master;
    frameSource(asset, {line,first,last,shot:previous?.shot_type,direction:previous?.expression_direction, count:linked.length,
      text:line.text.slice(words[first].start,words[last-1].end)},
      asset.id === previous?.source_id ? framing(previous.camera.start) : undefined);
  }
  async function useHD(view) {
    if(!draft || (!pending && !draft.composing) || lock.current) return false;
    if(draft.count>1 && !window.confirm(L('replaceRange','Remplacer les plans de ce passage ?', 'Replace shots in this passage?')))return false;
    const apply=draft.composing ? acceptComposition : acceptHD;
    const result=apply({project,scene,segment:part,edits,draft,view});
    const pos=track(result.updated,part,takes).find(c=>c.edit.id===result.id)?.start;
    if(pos==null || !await save(result.updated,result.next,result.plate)) return false;
    setEdits(result.updated);
    setDraft(null);
    setPending(false);
    seek(pos);
    return true;
  }
  async function validate() {
    if (!draft || draft.composing || draft.choosingAngle || pending || creating || lock.current) return;
    try {
      const {line,first,last,point,count} = draft;
      const details = {shot_type:draft.shot,expression_direction:draft.direction};
      const still=e=>e.movement==='static'||same(framing(e.camera.start),framing(e.camera.end,framing(e.camera.start)));
      if(draft.editId){
        const next=edits.map(e=>e.id!==draft.editId?e:{...e,source_id:source.id,scene_id:scene.id,
          ...details,camera:{...e.camera,start:point,end:draft.newAngle || still(e)?{...point}:e.camera.end}});
        if(await save(next)){ setEdits(next); setDraft(null); seek(clip.start); }
        return;
      }
      if (count > 1 && !window.confirm(L('replaceRange','Remplacer les plans de ce passage ?', 'Replace shots in this passage?'))) return;
      const usingImage = draft.reusedImage === source.id;
      let destination = workingScene;
      if (usingImage) {
        const key = source.master_id ? 'plate_ids' : 'master_ids';
        destination = {...workingScene, [key]: [...workingScene[key], source.id]};
      }
      const {next,id} = assignLineShot({edits,segment:part,line,scene:destination,source,master,first,last});
      const target = next.find(e=>e.id===id);
      const existing = edits.find(e=>e.timing.line_id===line.id && e.timing.from===target.timing.from &&
        e.timing.to===target.timing.to && (usingImage || e.source_id===source.id) && e.scene_id===scene.id);
      if (existing && !draft.newAngle) {
        Object.assign(target,existing,{source_id:source.id});
        if (!same(point,framing(existing.camera.start))) {
          target.camera = {...existing.camera,start:point};
          if (still(existing)) target.camera.end={...point};
        }
      } else target.camera = {start:point,end:{...point}};
      Object.assign(target,details);
      const pos = track(next,part,takes).find(c=>c.edit.id===target.id)?.start ?? 0;
      if (await save(next)) {
        setEdits(next);
        setDraft(null);
        seek(pos);
      }
    } catch {
      say(L('invalidShot','Association impossible. Vérifie le segment et les plans existants.', 'Unable to assign. Check segment and existing shots.'));
    }
  }
  const index = atTime(clips, time),
    clip = clips[index],
    edit = clip?.edit;
  const visualEnd = clips.at(-1)?.end ?? 0;
  const lines = useMemo(() => orderedLines(part), [part]);
  const original =
    (!part.audio_stale && part.narration_url) ||
    (lines.length === 1 && !lines[0].audio_stale ? lines[0].audio_url : null);
  const preview = useTakePreview(part, result, takes, original);
  const voice = preview.url;
  const timed = !!lines.length;
  const duration = Math.max(result.duration, voice ? audioLength : 0);
  const mix=useMemo(()=>resolveMix(lib,act,sid,{...result,duration},soundtrack),[lib,act,sid,result,duration,soundtrack]);
  const setTake = (id, take) => {
    stop();
    setLength(0);
    say('');
    const next = new Map(takes);
    if (take) next.set(id, take);
    else next.delete(id);
    storeTrials(new Map(trials).set(sid, next));
    const calculated = performanceTrack(edits, part, next);
    seek(calculated.cues.find((c) => c.box_id === id)?.start ?? 0);
  };
  const stop = () => {
    setSolo(null);
    run.current++;
    cancelAnimationFrame(raf.current);
    audio.current?.pause();
    play(false);
  };
  useEffect(
    () => () => {
      run.current++;
      cancelAnimationFrame(raf.current);
    },
    [],
  );
  useEffect(() => {
    const el = timeline.current;
    if (!el || !duration || !playing) return;
    const x = (time / duration) * el.scrollWidth;
    if (x > el.scrollLeft + el.clientWidth - 4 || x < el.scrollLeft) el.scrollLeft = Math.max(0, x - 30);
  }, [playing, time, duration]);
  function go(target) {
    if (draft && !cancel()) return;
    stop();
    seek(Math.max(0, Math.min(duration, target)));
  }
  function leave() {
    stop();
    return (
      canDiscard() && (!dirty || window.confirm(L('discard', 'Quitter sans enregistrer le montage ?', 'Discard unsaved edits?')))
    );
  }
  function select(a, s, sceneId) {
    if (!leave()) return;
    setEdge('start');
    setDraft(null);
    setPending(false);
    setMix(null);
    reused.current.clear();
    setTab('image');
    setAct(a.id);
    setSegment(s.id);
    choose(sceneId ?? defaultScene(s.id));
    setEdits(segmentEdits(lib, s.id));
    change(false);
    seek(0);
    setLength(0);
    setMode('append');
    say('');
  }
  const audioError = L(
    'audioError',
    'Piste audio inaccessible. Vérifiez la voix du segment.',
    'Audio unavailable. Check the segment voice.',
  );
  async function start() {
    if (playing) return stop();
    setSolo(null);
    const id = ++run.current;
    const el = audio.current,
      from = time >= duration ? 0 : time;
    seek(from);
    play(true);
    say('');
    let sync = !!el && (!Number.isFinite(el.duration) || from < el.duration);
    if (sync) {
      try {
        el.currentTime = from;
        await el.play();
      } catch {
        if (run.current === id) {
          stop();
          say(audioError);
        }
        return;
      }
    }
    if (run.current !== id) return;
    let zero = performance.now() - from * 1000;
    function tick(now) {
      if (run.current !== id) return;
      if (sync && el.ended) {
        zero = now - el.currentTime * 1000;
        sync = false;
      }
      const pos = sync ? el.currentTime : (now - zero) / 1000;
      const end = Math.max(duration, Number.isFinite(el?.duration) ? el.duration : 0);
      seek(Math.min(pos, end));
      if (pos >= end - 0.001) {
        stop();
        seek(end);
        return;
      }
      raf.current = requestAnimationFrame(tick);
    }
    raf.current = requestAnimationFrame(tick);
  }
  function update(next, pos = time) {
    stop();
    change(true);
    say('');
    setEdits(next);
    seek(Math.min(pos, track(next, part, takes).at(-1)?.end ?? 0));
  }
  function patch(fields, pos) {
    update(
      edits.map((e, i) => (i === index ? { ...e, ...fields } : e)),
      pos,
    );
  }
  function insert(source) {
    setEdge('start');
    const incoming = addShot(scene, sid, source);
    if (!clip || mode === 'append') return update([...edits, incoming], visualEnd);
    if (mode === 'split' && edit.timing.line_id) {
      const t = edit.timing,
        cue = cues.find((c) => c.box_id === t.line_id);
      if (!cue) return;
      const ratio = (time - cue.start) / cue.duration;
      if (ratio <= t.from || ratio >= t.to)
        return say(L('insideLine', 'Placez le curseur dans le plan.', 'Move the playhead inside the shot.'));
      const next = edits.slice();
      next.splice(
        index,
        1,
        { ...edit, timing: { ...t, to: ratio } },
        { ...incoming, timing: { line_id: t.line_id, from: ratio, to: t.to } },
      );
      return update(next, track(next, part, takes)[index + 1].start);
    }
    if (mode === 'replace') return patch({ source_id: source.id, scene_id: scene.id });
    const next = splitAt(clips, time, incoming);
    if (!next)
      return say(
        L(
          'inside',
          'Placez le curseur à l’intérieur du plan, à 0,05 s des bords.',
          'Move the playhead inside a shot, at least 0.05 s from either edge.',
        ),
      );
    update(next, time >= visualEnd ? visualEnd : Math.round(time * 10000) / 10000);
  }
  function shift(delta) {
    const next = edits.slice();
    next.splice(index, 1);
    next.splice(index + delta, 0, edit);
    update(next, track(next, part, takes)[index + delta].start);
  }
  function duplicate() {
    const next = edits.slice();
    next.splice(index + 1, 0, { ...structuredClone(edit), id: crypto.randomUUID() });
    update(next, clip.end);
  }
  function changeCut(n, v) {
    if (clips[n].edit.timing.line_id) {
      const cue = cues.find((c) => c.box_id === clips[n].edit.timing.line_id);
      if (!cue) return;
      const next = relativeCut(edits, n + 1, (v - cue.start) / cue.duration);
      if (next) update(next, track(next, part, takes)[n + 1].start);
      return;
    }
    const next = moveCut(clips, n, v);
    if (next) update(next, track(next, part, takes)[n].end);
  }
  async function save(current = edits, prepared, plate) {
    if (lock.current) return;
    stop();
    lock.current = true;
    try {
      const audioOnly=!!pendingMix && !prepared && same(segmentEdits(lib,sid),current);
      let next = audioOnly ? project : prepared || saveMontage(linkReusedImages(project,current,reused.current), actId, sid, current);
      if(pendingMix){
        const settings=next.production_settings;
        next={...next,production_settings:{...settings,scenorama:{...settings.scenorama,soundtrack:pendingMix}}};
      }
      const saved = (await onSave(next, { silent: true, expectedRevision:project.updated_date, audioOnly }))?.production_settings?.scenorama;
      if(plate && !saved?.plates.some(p=>p.id===plate.id && p.image_url===plate.image_url && (!plate.composition || same(p.composition,plate.composition)))) throw new Error();
      if (!saved || !same(segmentEdits(saved, sid), JSON.parse(JSON.stringify(current)))) throw new Error();
      if(pendingMix && !same(saved.soundtrack,pendingMix))throw new Error();
      reused.current.clear();
      setMix(null);
      change(false);
      say(L('saved', 'Montage enregistré', 'Edit saved'));
      return true;
    } catch {
      say(
        L(
          'failed',
          'Sauvegarde non confirmée. Vos réglages restent ouverts.',
          'Save unconfirmed. Your changes are still open.',
        ),
      );
    } finally {
      lock.current = false;
    }
  }
  const startPose = edit && framing(edit.camera.start),
    endPose = edit && framing(edit.camera.end, startPose);
  function camera(which, point, style) {
    const cam = { start: startPose, end: endPose, [which]: point };
    if (style === 'static') cam.end = cam.start;
    patch(
      { camera: cam, movement: style },
      which === 'start' ? clip.start : Math.max(clip.start, clip.end - 0.00001),
    );
    setSolo(which);
  }
  function preset(movement) {
    const a = { ...startPose },
      b = { ...endPose };
    if (movement === 'zoom-in' || movement === 'gentle')
      b.zoom = Math.min(MAX_ZOOM, a.zoom + (movement === 'gentle' ? 0.08 : 0.5));
    if (movement === 'zoom-out') {
      a.zoom = Math.max(1.5, a.zoom);
      b.zoom = Math.max(1, a.zoom - 0.5);
    }
    patch({ movement, camera: { start: a, end: movement === 'static' ? a : b } }, clip.start);
  }
  const slide = (name, value, min, max, step, fn) => (
    <label className="grid grid-cols-[5.5rem_minmax(0,1fr)_3.3rem] items-center gap-2 text-xs">
      <span>{name}</span>
      <input
        type="range"
        aria-label={name}
        className="w-full min-w-0 accent-[#23c7be]"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => fn(+e.target.value)}
      />
      <span className="text-right tabular-nums">{Number(value.toFixed(2))}</span>
    </label>
  );
  const cut = L('cut', 'Coupe franche', 'Cut'),
    endLabel = L('end', 'Fin', 'End'),
    begin = L('start', 'Début', 'Start');
  async function commit(next,copy){
    const saved=await onSave(next,{silent:true});
    const lib=saved?.production_settings?.scenorama;
    if(!lib?.edits.some(e=>e.id===edit.id && e.source_id===copy.id) ||
      ![...lib.masters,...lib.plates].some(s=>s.id===copy.id && s.image_url===copy.image_url))
      throw Error(L('notSaved','Enregistrement non confirmé.','Save not confirmed.'));
    setEdits(segmentEdits(lib,sid));
    choose(edit.scene_id);
    say(L('savedShot','Plan enregistré','Shot saved'));
  }
  React.useImperativeHandle(editorRef,()=>({
    choosePassage(line,first,last){
      if(!master || saving || draft || dirty || !lines.some(b=>b.id===line.id && b.text===line.text))return false;
      direct({line},[first,last]);
      return true;
    },
    frameCurrent(){
    if(!edit){
      if(!master) {editScene(true);return true;}
      else say(L('firstText','Sélectionne un passage du scénario à cadrer.','Select a script passage to frame.'));
      return;
    }
    choose(edit.scene_id);
    const line=lines.find(l=>l.id===edit.timing.line_id);
    const words=line?wordsOf(line.text):[];
    const text=line ? words.slice(Math.round(edit.timing.from*words.length),Math.round(edit.timing.to*words.length)).map(w=>w.word).join(' ') : shotName(edit.source_id);
    frameSource(sources.get(edit.source_id),{editId:edit.id,line,text,shot:edit.shot_type,direction:edit.expression_direction},framing(edit.camera.start));return true;
  },saveChanges(){
    if(!dirty || draft || editingScene || creating || saving)return false;
    save();return true;
  },previewTrack(){
    stop();
    if(draft?.composing)return null;
    if(draft){
      const point=framing(draft.point);
      const seconds=clip?.duration || 3;
      return {sid,duration:seconds,clips:[{start:0,end:seconds,duration:seconds,url:source.image_url,
        edit:{transition:'cut',timing:{to:1},camera:{start:point,end:point}}}],draft:true};
    }
    return clips.length ? {sid,duration,url:voice,mix,clips:clips.map(c=>({...c,url:sources.get(c.edit.source_id)?.image_url}))} : null;
  },blocked(tool){
    if (editingScene) {window.alert(L('finishScene','Ferme l’image de scène avec Retour.','Close the scene image with Back.'));return true}
    if (creating || saving || lock.current) return true;
    if (marking && !window.confirm(L('leaveMarks','Quitter le repérage sans enregistrer ?','Leave without saving the marks?'))) return true;
    if (!draft?.composing && (tool==='panel' || tool==='shots')) {stop();return false;}
    if (draft || dirty) {
      const message=draft ? L('finishDraft','Valide ou annule le plan en cours.','Confirm or cancel the current shot.') :
        L('saveChanges','Enregistre les changements du montage.','Save your edit changes.');
      say(message);
      window.alert(message);
      return true;
    }
    stop();
    return false;
  }}));
  if (editingScene) return <div data-scenorama-montage="">{masterEditor(act,part,()=>{
    choose(defaultScene(sid));
    setEdits(segmentEdits(lib,sid));
    change(false);
    seek(0);
    editScene(false);
  })}</div>;
  const photo=source ?? sources.get(edit?.source_id);
  const adjusting=(tool==='adjust'||tool==='expressions') && edit && !draft && !dirty;
  const proposalId=adjusting && JSON.stringify([tool,project.id,sid,edit.id,edit.source_id]);
  const candidate=adjusting && proposals?.get(proposalId);
  const review=adjusting ? {
    mask,setMask,expression:tool==='expressions',point:pose(edit,(time-clip.start)/clip.duration),
    candidate, bar:reviewBar, after:before!==candidate,
    showAfter:after=>setBefore(after?null:candidate),
    ready:imageState && imageState.candidate===candidate && imageState.ok,
    broken:imageState && imageState.candidate===candidate && !imageState.ok,
    loaded:()=>setImageState({candidate,ok:true}),
    failed:()=>setImageState({candidate,ok:false}),
    update:next=>{
      setBefore(null);
      setImageState(null);
      setProposals(old=>{
        const values=new Map(old);
        if(next)values.set(proposalId,next);
        else values.delete(proposalId);
        return values;
      });
    }
  } : null;
  const workImage=imageTool && !draft && photo?.image_url;
  function variant(){
    if(draft){closeTool();return}
    editorRef.current.frameCurrent();
    closeTool();
  }
  const scriptOpen=tool==='script' && !draft;
  const side=!!(draft || shotTools || tool==='shots' || !editorRef);
  const shotName = (id) => editorRef ? sources.get(id)?.title : labels.get(id) + ' · ' + sources.get(id)?.title;
  return (
    <section data-scenorama-montage="" className="mx-auto max-w-[1900px] bg-[#0d1013] p-3 text-white">
      <ScenoramaMix mix={mix} time={time} playing={playing} onError={()=>say(L('trackUnavailable','Une piste sonore est inaccessible.','An audio track is unavailable.'))}/>
      {voice && (
        <audio
          key={sid + voice}
          ref={audio}
          src={voice}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const length = Number.isFinite(e.target.duration) ? e.target.duration : 0;
            setLength(length);
            if (length && voice === original && lines.length === 1 && !part.audio_sequence?.length)
              setMeasured({ segment: sid, length });
          }}
          onError={() => {
            stop();
            say(audioError);
          }}
        />
      )}
      <fieldset className="min-w-0" disabled={saving || creating}>
        <div className="flex flex-wrap items-center gap-2 border-b border-white/15 pb-2">
          {editorRef ? <strong className="text-sm text-teal-200">16:9</strong> : <>
          <button className={button} type="button" onClick={() => leave() && onClose()}>
            <ArrowLeft size={16} />
            {L('back', 'Retour', 'Back')}
          </button>
          <strong className="text-sm tracking-widest text-[#23c7be]">{L('title','Réalisation','Directing')}{dirty ? ' *' : ''}</strong>
          <select
            aria-label={L('act', 'Acte', 'Act')}
            value={actId}
            className={field}
            onChange={(e) => {
              const a = project.chapters.find((v) => v.id === e.target.value);
              select(a, a.segments[0]);
            }}
          >
            {project.chapters.map((a) => (
              <option key={a.id} value={a.id}>
                {L('act', 'Acte', 'Act')} {a.number}
              </option>
            ))}
          </select>
          <select
            aria-label="Segment"
            value={sid}
            className={field}
            onChange={(e) =>
              select(
                act,
                act.segments.find((s) => s.id === e.target.value),
              )
            }
          >
            {act.segments.map((s) => (
              <option value={s.id} key={s.id}>
                Segment {s.number} · {segmentEdits(lib, s.id).length}
              </option>
            ))}
          </select>
          </>}
          {draft && !pending && <>
            {master && !imageTool && <button type="button" className={button} aria-pressed={!!draft.composing}
              onClick={()=>{stop();setDraft({...draft,composing:!draft.composing,choosingAngle:false})}}>
              {draft.composing?L('backToFrame','Retour au cadrage','Back to framing'):L('compose','Composer un plan','Compose a shot')}
            </button>}
            {!draft.composing && <button type="button" className={accent} disabled={ratio<=0 || pending || creating || draft.choosingAngle} onClick={validate}>
              {L('saveFrameOnly','Garder le cadrage · 0 crédit','Keep framing · 0 credits')}
            </button>}
            <button type="button" className={button} onClick={cancel}>{L('cancel','Annuler','Cancel')}</button>
          </>}
          {!draft && !marking && masterEditor && scenes.length>0 && <button className={button} type="button"
            onClick={()=>{if(leave()){setPending(false);setDraft(null);editScene(true)}}}>
            {L('sceneImage','Image de scène','Scene image')}
          </button>}
          {editorRef && <strong className="text-sm text-teal-200">{edits.length} {edits.length===1?L('oneShot','plan','shot'):L('shots','plans','shots')}</strong>}
          {(!editorRef || dirty) && <button className={accent + ' ml-auto'} type="button" disabled={!dirty || !!draft} onClick={()=>save()}>
            <Save size={16} />
            {L('saveEdit', 'Enregistrer le montage', 'Save edit')}
          </button>}
        </div>
        <div role="status" className="text-xs text-teal-100 py-1">
          {preview.error
            ? L(
                'mixError',
                'Impossible de préparer la piste locale. Vérifiez les sources ou revenez à l’original.',
                'Unable to prepare the local mix. Check sources or restore original.',
              )
            : preview.busy
              ? L('mixWait', 'Préparation de la prise…', 'Preparing take…')
              : notice}
          {preview.simulated && ' · ' + L('silent', 'Simulation muette', 'Silent preview')}
        </div>
        <ScenoramaScript expanded={editorRef ? scriptOpen : undefined} onToggle={closeTool} write={write}
          montage={{sid, edits, direct, lineId:draft?.line?.id ?? edit?.timing.line_id, apply: (next, id) => {
          const start = track(next, part, takes).find(c => c.edit.id === id)?.start;
          update(next, start ?? 0);
        }}} act={act} scene={editorRef ? workingScene : scene?.segment_ids.includes(sid) || bank ? scene : null} segment={part} project={project} t={t}>
        {!scenes.length && !clip ? (
          <div className="py-16 text-center">
            <p className="mb-4">
              {L(
                'empty',
                'Crée une image de scène pour commencer.',
                'Create a scene image to get started.',
              )}
            </p>
            <button type="button" className={accent} onClick={() => leave() && editScene(true)}>
              {L('newScene','Créer une scène','Create scene')}
            </button>
          </div>
        ) : (
          <>
            <div className={side ? "grid min-w-0 gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(250px,30%)]" : "min-w-0"}>
              <div className="min-w-0">
                {workImage ? <div ref={setStage} data-shot-stage="" className="relative flex min-w-0 justify-center bg-black">
                  {!marking && <img src={workImage} className="block max-h-[58dvh] max-w-full" alt={photo.title}/>}
                </div> : draft ? <>
                  <p className="mb-2 line-clamp-2 text-sm text-teal-100" title={draft.text}>« {draft.text} »</p>
                  <div ref={setStage} data-variant-stage="" />
                  <div hidden={pending || draft.composing}>
                  <ScenoramaFrame key={source.id} {...{source,image,ratio,loaded,L}} point={draft.point}
                    disabled={pending || creating || saving || draft.choosingAngle} change={point=>setDraft({...draft,point,shot:point.zoom===draft.point.zoom?draft.shot:undefined})}/>
                  </div>
                </> : <>
                {!clip && master ? <div data-webtoon-fixed-mask="true" className="mx-auto aspect-video max-w-[min(135vh,100%)] overflow-hidden bg-black">
                  <img className="h-full w-full object-cover" alt={master.title} src={master.image_url}
                    style={{objectPosition:(master.position_x??50)+'% '+(master.position_y??50)+'%'}}/>
                </div> : <Mask
                  review={review} solo={solo}
                  clips={clips}
                  time={time}
                  sources={sources}
                  empty={L(
                    'pick',
                    'Choisissez un MASTER ou une PLATE dans la banque.',
                    'Select a MASTER or PLATE from the bank.',
                  )}
                  error={() => say(L('missing', 'Image inaccessible', 'Image unavailable'))}
                />}
                <div ref={setReviewBar} />
                {!candidate && <div className="my-2 flex items-center gap-2">
                  <button
                    type="button"
                    className={accent}
                    disabled={!clip || preview.busy || preview.error}
                    onClick={start}
                    aria-label={playing ? 'Pause' : L('play', 'Lecture', 'Play')}
                  >
                    {playing ? <Pause size={17} /> : <Play size={17} />}
                  </button>
                  <input
                    type="range"
                    aria-label={L('cursor', 'Curseur', 'Playhead')}
                    min={0}
                    max={duration}
                    step=".01"
                    value={time}
                    onChange={(e) => go(+e.target.value)}
                    className="min-w-0 flex-1 accent-[#23c7be]"
                  />
                  <span className="text-xs tabular-nums">
                    {timeText(time)} / {timeText(duration)}
                  </span>
                </div>}
                </>}
                <div hidden={draft?.composing || (!!editorRef && (!side || imageTool || adjusting))}>
                <div className="mb-2 flex flex-wrap gap-1">
                  {draft && <>
                    <button type="button" className={button} disabled={saving || creating || lock.current}
                      onClick={() => { stop(); setPickingImage(true); }}>
                      {L('reuseImage','Réutiliser une image','Reuse an image')}
                    </button>
                    {pickingImage && <ShotImagePicker {...{project,sid,edits,sources,L}}
                      target={{id:draft.editId}} close={() => setPickingImage(false)}
                      apply={shot => {
                        if (saving || lock.current || !canDiscard()) return;
                        const asset = sources.get(shot.source_id);
                        if (!asset?.image_url) return;
                        setPickingImage(false);
                        if (draft.reusedImage) reused.current.delete(draft.reusedImage);
                        reused.current.add(asset.id);
                        frameSource(asset, {...draft, reusedImage:asset.id, newAngle:false}, pose(shot,0));
                      }}/>}
                  </>}
                  <select
                    aria-label={L('scene', 'Scène', 'Scene')}
                    value={scene?.id}
                    className={field + ' flex-1 basis-48'}
                    onChange={(e) => {if(cancel()) choose(e.target.value)}}
                  >
                    {scenes.map((s) => (
                      <option value={s.id} key={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                  {!draft && <details className="text-xs text-teal-200"><summary className="cursor-pointer py-2">{L('manual','Insertion manuelle','Manual insertion')}</summary><select
                    className={field}
                    aria-label={L('insert', 'Insertion', 'Insertion')}
                    value={mode}
                    onChange={(e) => setMode(e.target.value)}
                  >
                    {editorRef && lines.length>0 && <option value="select">{L('fromText','Choisir dans le texte','Select in script')}</option>}
                    <option value="append">{L('append', 'Ajouter à la fin', 'Append')}</option>
                    <option value="split">{L('split', 'Couper au curseur', 'Cut at playhead')}</option>
                    <option value="replace">{L('replace', 'Remplacer le plan', 'Replace shot')}</option>
                  </select></details>}
                </div>
                {!draft && clips.length>0 && <div data-shot-strip="" className="flex gap-2 overflow-x-auto pb-2">
                  {clips.map(({edit:e,start},i)=>{
                    const point=framing(e.camera.start);
                    return <button key={e.id} type="button" aria-pressed={index===i} onClick={()=>go(start)}
                      className="w-28 shrink-0 border border-white/20 text-xs aria-pressed:border-[#23c7be]">
                      <span className="block aspect-video overflow-hidden">
                        <img src={sources.get(e.source_id)?.image_url} alt="" className="h-full w-full object-cover"
                          style={{objectPosition:point.x+'% '+point.y+'%',transformOrigin:point.x+'% '+point.y+'%',transform:'scale('+point.zoom+')'}}/>
                      </span>
                      {L('shotLabel','Plan','Shot')} {i+1} · {timeText(start)}
                    </button>
                  })}
                </div>}
                <details key={draft?'draft':mode} open={!draft && mode!=='select'}>
                <summary className="cursor-pointer text-xs text-teal-200">{L('sourceImages','Images sources','Source images')}</summary>
                <div className="flex gap-2 overflow-x-auto pb-2">
                  {available.map((s) => (
                    <button
                      type="button"
                      key={s.id}
                      className="w-28 shrink-0 border border-white/20 text-left hover:border-[#23c7be]"
                      title={shotName(s.id)}
                      aria-pressed={source?.id===s.id}
                      style={source?.id===s.id ? {borderColor:'#23c7be'} : undefined}
                      onClick={() => {if(!draft && mode==='select') say(L('selectText','Sélectionne le passage dans Texte, puis choisis son image.','Select a passage in Text, then choose its image.')); else if(!draft) insert(s); else if(source.id!==s.id && canDiscard()) frameSource(s)}}
                    >
                      <img className="aspect-video w-full object-cover" src={s.image_url} loading="lazy" alt="" />
                      <span className="block truncate p-1 text-xs">{shotName(s.id)}</span>
                    </button>
                  ))}
                </div>
                </details>
              </div>
              </div>
              <aside hidden={!side} className="min-w-0 space-y-3 bg-[#161b20] p-3 text-sm lg:max-h-[62vh] lg:overflow-y-auto">
                {tool==='shots' && !draft && <button type="button" className={button} onClick={closeTool}>{L('closeTool','Fermer','Close')}</button>}
                {draft?.composing ? <ShotComposition key={source.id} {...{project,scene,master,source,stage,ownerId,button,field,L,t,busy}}
                  speaker={draft.line?.speaker_id} accept={useHD}/> : shotTools && (!draft || imageTool) && (imageTool || !dirty) ? <>
                  <div className="flex justify-end">
                    <button type="button" className="rounded p-1 text-white/70 hover:bg-white/10 hover:text-white"
                      aria-label={L('closeTool','Fermer','Close')} onClick={()=>{if(!marking || window.confirm(L('leaveMarks','Quitter le repérage sans enregistrer ?','Leave without saving the marks?'))) closeTool()}}>
                      <X size={16}/>
                    </button>
                  </div>
                  {shotTools({edit,source:photo,index:Math.max(0,index),commit,review,stage,marking,toggle:mark,variant,readOnly:!!draft||dirty})}
                </> : null}
                {draft ? <div hidden={imageTool} className="space-y-3">
                  {source.framed_from && !pending && sources.has(source.framed_from) &&
                    <button type="button" className={button} onClick={()=>frameSource(sources.get(source.framed_from),draft,source.framed_point)}>
                      {L('originalFrame','Reprendre le cadrage d’origine','Reopen original framing')}
                    </button>}
                  {library && !pending && <button type="button" className={button}
                    onClick={()=>{if(window.confirm(L('openBank','Quitter le cadrage en cours pour ouvrir les variantes ?','Leave current framing to open variations?'))){cancel();library()}}}>
                    {L('bank','Voir les variantes','Browse variations')}
                  </button>}
                  {ratio>0 && scene.master_ids.includes(source.master_id ?? source.id) ?
                    <ScenoramaPlates key={JSON.stringify([source.id,draft.line?.id,draft.first,draft.last])}
                      {...{project,t,onSave,saving,prepareInput}} chapter={act} segment={part}
                      inline={{scene,stage,ownerId,acceptHD:useHD,choosingAngle:draft.choosingAngle,shot:draft.shot,direction:draft.direction,
                        frame:fields=>setDraft(prev=>({...prev,...fields})),
                        master:sources.get(source.master_id ?? source.id),source,image,crop:frameBox(ratio,draft.point),busy,pending:setPending,usePlate:plate=>frameSource(plate,plate.set_view ? {
                          ...draft,shot:plate.shot,direction:{ids:plate.character_ids,text:''},newAngle:true
                        } : draft)}}/>
                    : <p>{source.title}</p>}
                </div> : shotTools && (imageTool || !dirty) ? null : <>
                {!editorRef && scene && !scene.segment_ids.includes(sid) && scene.segment_ids.length>0 &&
                  <button className={button} type="button" onClick={()=>{
                    const linked=act.segments.find(s=>scene.segment_ids.includes(s.id));
                    if(linked) select(act,linked,scene.id);
                  }}>{L('linkedSegment','Ouvrir le segment de cette scène','Open linked segment')}</button>}
                {!edit && <p className="text-teal-100">{L('beginShot','Dans Texte, clique sur la narration ou une réplique pour cadrer ton premier plan.', 'Open Text and click narration or dialogue to frame your first shot.')}</p>}
                {edit && <p className="truncate font-bold text-teal-200">{index + 1} · {shotName(edit.source_id)}</p>}
                <div className="grid grid-cols-3 gap-1">
                  {[['image',L('imageTab','Image','Image')],['sound',L('soundTab','Son','Sound')],['music',L('musicTab','Musique','Music')]].map(([key,label])=>
                    <button type="button" key={key} aria-pressed={tab===key} className={'min-w-0 border border-white/20 py-2 text-xs font-bold '+(tab===key?'bg-[#23c7be] text-black':'hover:border-teal-300')} onClick={()=>setTab(key)}>{label}</button>)}
                </div>
                {tab!=='image'?<ScenoramaSoundPanel key={tab} kind={tab} items={soundtrack??[]} edits={lib.edits} {...{act,sid,clip,user,L,stop,go,time,duration,cues}}
                  change={items=>{stop();say('');change(true);setMix(items)}}/>:edit && (
                  <>
                    <button type="button" className={button+' w-full'} disabled={saving || creating}
                      onClick={() => { stop(); setPickingImage(true); }}>
                      {L('reuseImage','Réutiliser une image','Reuse an image')}
                    </button>
                    {pickingImage && <ShotImagePicker {...{project,sid,edits,sources,L}} target={edit}
                      close={() => setPickingImage(false)}
                      apply={shot => {
                        if (saving || lock.current) return;
                        reused.current.add(shot.source_id);
                        setPickingImage(false);
                        setEdge('start');
                        const start = pose(shot, 0);
                        const fixed = edit.movement === 'static' || same(startPose, endPose);
                        patch({ source_id: shot.source_id,
                          ...(fixed ? { camera: { ...edit.camera, start, end: { ...start } } } : {})
                        }, clip.start);
                        setSolo('start');
                      }}/>}
                    <div className="flex gap-1">
                      {[
                        [ChevronLeft, L('left', 'Reculer', 'Move left'), () => shift(-1), !index],
                        [ChevronRight, L('right', 'Avancer', 'Move right'), () => shift(1), !clips[index + 1]],
                        [Copy, L('copy', 'Dupliquer', 'Duplicate'), duplicate, false],
                        [
                          Trash2,
                          L('remove', 'Retirer du montage', 'Remove from edit'),
                          () =>
                            update(
                              edits.filter((e) => e.id !== edit.id),
                              clip.start,
                            ),
                          false,
                        ],
                      ].map(([Icon, name, fn, disabled]) => (
                        <button
                          type="button"
                          key={name}
                          title={name}
                          aria-label={name}
                          className={button}
                          onClick={fn}
                          disabled={
                            disabled ||
                            (Icon!==Trash2 && !!edit.timing.line_id) ||
                            (Icon === ChevronLeft && !!clips[index - 1]?.edit.timing.line_id) ||
                            (Icon === ChevronRight && !!clips[index + 1]?.edit.timing.line_id)
                          }
                        >
                          <Icon size={16} />
                        </button>
                      ))}
                    </div>
                    {edit.timing.seconds && (
                      <label className="flex items-center justify-between">
                        {L('duration', 'Durée (s)', 'Duration (s)')}
                        <Seconds
                          key={edit.id}
                          className={field + ' w-24'}
                          value={edit.timing.seconds}
                          onChange={(seconds) => patch({ timing: { seconds } }, clip.start)}
                        />
                      </label>
                    )}
                    <select
                      aria-label="Transition"
                      className={field + ' w-full'}
                      value={edit.transition}
                      onChange={(e) => patch({ transition: e.target.value }, clip.start)}
                    >
                      <option value="cut">{cut}</option>
                      <option value="dissolve" disabled={!index}>
                        {L('blend', 'Fondu enchaîné', 'Dissolve')}
                      </option>
                      <option value="black">{L('black', 'Fondu au noir', 'Fade through black')}</option>
                    </select>
                    {index === clips.length - 1 && (
                      <label className="flex gap-2">
                        <input
                          type="checkbox"
                          checked={!!edit.fade_out}
                          onChange={(e) => patch({ fade_out: e.target.checked })}
                        />
                        {L('out', 'Noir final', 'Fade out')}
                      </label>
                    )}
                    {(edit.transition !== 'cut' || edit.fade_out) &&
                      slide(
                        L('fade', 'Fondu (s)', 'Fade (s)'),
                        Math.min(edit.fade ?? 0.5, clip.duration),
                        0.05,
                        Math.min(10, clip.duration),
                        0.05,
                        (fade) => patch({ fade }),
                      )}
                    <div className="flex gap-1 border-t border-white/15 pt-3">
                      {['start', 'end'].map((k) => (
                        <button
                          type="button"
                          key={k}
                          className={button + ' flex-1'}
                          aria-pressed={edge === k}
                          onClick={() => {
                            setEdge(k);
                            go(k === 'start' ? clip.start : clip.end - 0.00001);
                            setSolo(k);
                          }}
                        >
                          {k === 'start' ? begin : endLabel}
                        </button>
                      ))}
                    </div>
                    <select
                      className={field + ' w-full'}
                      aria-label={L('move', 'Mouvement', 'Movement')}
                      value={edit.movement ?? 'custom'}
                      onChange={(e) => preset(e.target.value)}
                    >
                      {['static', 'gentle', 'zoom-in', 'zoom-out', 'custom'].map((key, i) => (
                        <option key={key} value={key}>
                          {
                            [
                              L('fixed', 'Fixe', 'Static'),
                              L('gentle', 'Zoom doux', 'Gentle zoom'),
                              L('in', 'Zoom avant', 'Zoom in'),
                              L('away', 'Zoom arrière', 'Zoom out'),
                              L('custom', 'Personnalisé', 'Custom'),
                            ][i]
                          }
                        </option>
                      ))}
                    </select>
                    {['zoom', 'x', 'y'].map((key) => (
                      <React.Fragment key={key}>
                        {slide(
                          key === 'zoom' ? 'Zoom' : key.toUpperCase(),
                          (edge === 'start' ? startPose : endPose)[key],
                          key === 'zoom' ? 1 : 0,
                          key === 'zoom' ? MAX_ZOOM : 100,
                          key === 'zoom' ? 0.01 : 1,
                          (v) =>
                            camera(
                              edge,
                              { ...(edge === 'start' ? startPose : endPose), [key]: v },
                              edge === 'start' && edit.movement === 'static' ? 'static' : 'custom',
                            ),
                        )}
                      </React.Fragment>
                    ))}
                    {index > 0 && clips[index - 1].edit.timing.seconds && edit.timing.seconds && (
                      <div className="border-t border-white/15 pt-3">
                        {slide(
                          L('boundary', 'Coupe (s)', 'Cut (s)'),
                          clip.start,
                          clips[index - 1].start + 0.05,
                          clip.end - 0.05,
                          0.01,
                          (v) => changeCut(index - 1, v),
                        )}
                      </div>
                    )}
                  </>
                )}
              </>}
              </aside>
              <div ref={timeline} hidden={draft?.composing || (!!editorRef && (!side || imageTool || adjusting))} className="min-w-0 lg:col-span-2 overflow-x-auto border-t border-white/10 pt-2">
                <div style={{ minWidth: Math.min(60000, Math.max(320, clips.length * 90, duration * 40)) }}>
                  <div className="relative flex h-14 bg-black/50">
                    {clips.map(({ edit: e, duration: d, start }, i) => (
                      <button
                        key={e.id}
                        type="button"
                        aria-pressed={index === i}
                        onClick={() => go(start)}
                        title={shotName(e.source_id)}
                        className="flex min-w-0 shrink-0 items-center gap-1 overflow-hidden border border-white/20 bg-[#263139] text-xs aria-pressed:border-[#23c7be] aria-pressed:bg-[#144341]"
                        style={{ position: 'absolute', left: pct(start / duration), width: pct(d / duration) }}
                      >
                        <span className="aspect-video max-h-full w-1/3 overflow-hidden">
                          <img className="h-full w-full object-cover" src={sources.get(e.source_id)?.image_url} alt=""
                            style={{objectPosition:framing(e.camera.start).x+'% '+framing(e.camera.start).y+'%',
                              transformOrigin:framing(e.camera.start).x+'% '+framing(e.camera.start).y+'%',
                              transform:'scale('+framing(e.camera.start).zoom+')'}}/>
                        </span>
                        <span className="truncate">
                          {L('shotLabel','Plan','Shot')} {i+1}
                          <br />
                          {timeText(d)}
                        </span>
                      </button>
                    ))}
                    {clips.slice(1).map(
                      (c, i) =>
                        ((c.edit.timing.seconds && clips[i].edit.timing.seconds) ||
                          (c.edit.timing.line_id && c.edit.timing.line_id === clips[i].edit.timing.line_id && clips[i].edit.timing.to === c.edit.timing.from)) && (
                          <div
                            key={c.edit.id}
                            data-cut={i}
                            className="absolute top-0 z-10 flex h-full w-4 -translate-x-1/2 cursor-ew-resize touch-none items-center justify-center bg-black/60 text-teal-200"
                            style={{ left: pct(c.start / duration) }}
                            onPointerDown={(e) => {
                              e.currentTarget.setPointerCapture(e.pointerId);
                              go(c.start);
                            }}
                            onPointerMove={(e) => {
                              if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                              const r = e.currentTarget.parentNode.getBoundingClientRect();
                              changeCut(i, Math.round((100 * (e.clientX - r.left) * duration) / r.width) / 100);
                            }}
                          >
                            <Scissors size={14} />
                          </div>
                        ),
                    )}
                  </div>
                  <div className="relative mt-1 flex h-10 items-center bg-[#202832] text-xs">
                    {lines.length ? (
                      lines.map((b) => {
                        const cue = cues.find((c) => c.box_id === b.id);
                        const text =
                          (project.characters.find((c) => c.id === b.speaker_id)?.name ??
                            L('narration', 'Narration', 'Narration')) +
                          ' · ' +
                          b.text;
                        return (
                          <button
                            key={b.id}
                            type="button"
                            disabled={!cue}
                            title={text}
                            onClick={() => cue && go(cue.start)}
                            style={
                              timed && cue && duration
                                ? {
                                    position: 'absolute',
                                    left: pct(cue.start / duration),
                                    width: pct((cue.end - cue.start) / duration),
                                  }
                                : { flex: 1 }
                            }
                            className="h-full min-w-0 truncate border-r border-black bg-[#37344e] px-2 text-left"
                          >
                            {text}
                          </button>
                        );
                      })
                    ) : (
                      <span className="truncate px-2">
                        {part.narration_text || L('lines', 'Narrations et dialogues', 'Narration and dialogue')}
                      </span>
                    )}
                    <div
                      className="pointer-events-none absolute bottom-0 z-20 h-[100px] w-px bg-white"
                      style={{ left: pct(time / (duration || 1)) }}
                    />
                  </div>
                </div>
              </div>
            </div>
            <div hidden={!!editorRef && tool!=='shots'}><ScenoramaTiming
              key={sid}
              L={L}
              clips={clips}
              index={index}
              lines={lines}
              part={part}
              result={result}
              takes={takes}
              setTake={setTake}
              update={update}
              stop={stop}
              characters={project.characters}
              lang={
                /^fr/i.test(
                  part.narrator_language ||
                    project.production_settings?.narrator_language ||
                    L('locale', 'fr', 'en'),
                )
                  ? 'fr-CA'
                  : 'en-US'
              }
            /></div>
            {!adjusting && !imageTool && lines.length > 0 && !voice && !preview.simulated && !preview.busy && !preview.error && (
              <p className="mt-2 text-xs text-white/70">
                {L(
                  'mix',
                  'Assemblez les voix dans Audio pour écouter le segment.',
                  'Mix voices in Audio to listen to the segment.',
                )}
              </p>
            )}
          </>
        )}
        </ScenoramaScript>
      </fieldset>
    </section>
  );
}
