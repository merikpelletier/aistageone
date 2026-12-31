import {scriptSelection,narrationOnly} from './scenoramaSceneImport.js';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, PenLine, Save } from 'lucide-react';

const button = 'inline-flex min-h-10 items-center justify-center gap-2 border border-white/20 px-3 py-2 text-sm font-bold hover:border-[#23c7be] focus-visible:outline-[#23c7be] disabled:opacity-50';
const accent = button + ' bg-[#23c7be] text-black hover:bg-[#58dbd4]';

function fromPlans(chapter, cast, dialogue) {
  const names = new Map(cast.map(role => [role.id, role.name]));
  return chapter.segments.flatMap(segment => {
    const boxes = segment.text_boxes || [];
    const order = line => Number(line.order) || boxes.indexOf(line) + 1;
    const lines = boxes.filter(line => line.text?.trim()).sort((a, b) => order(a) - order(b));
    if (!lines.length) return segment.narration_text?.trim() ? ['NARRATION\n' + segment.narration_text] : [];
    return lines.map(line => {
      const speaker = line.type === 'dialogue' ? names.get(line.speaker_id) || dialogue : 'NARRATION';
      return speaker.toUpperCase() + '\n' + line.text;
    });
  }).join('\n\n');
}

function Reading({ text, cast, dialogue }) {
  const speakers = new Set(['NARRATION', dialogue.toUpperCase(), ...cast.map(role => role.name.toUpperCase())]);
  return <article className="whitespace-pre-wrap break-words">
    {text.split(/\n{2,}/).map((block, index) => {
      const [cue, ...lines] = block.split('\n');
      if (speakers.has(cue.trim().toUpperCase()) && lines.length) return <div key={index} className="mx-auto mb-6 max-w-[40ch]">
        <p className="text-center font-bold">{cue}</p>
        {lines.map((line, i) => <p key={i} className={line.trim().startsWith('(') ? 'text-center italic' : ''}>{line}</p>)}
      </div>;
      return <p key={index} className={/^(INT|EXT)\./i.test(cue) ? 'mb-6 font-bold uppercase' : 'mb-6'}>{block}</p>;
    })}
  </article>;
}

export default function ScenoramaWriting({ project, setProject, chapter, onChapter, onClose, saving, onSave, t }) {
  const label = (key, fr, en) => t('scenorama.writing.' + key, { fr, en });
  const [target,setTarget]=useState('');
  const [reading, setReading] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [feedback, setFeedback] = useState('');
  const input = useRef(null);
  const pending = useRef(false);
  const positions = useRef(new Map());
  function rememberPosition() {
    const el = input.current;
    if (el) positions.current.set(chapter.id, [el.selectionStart, el.selectionEnd, el.scrollTop]);
  }
  useEffect(() => {
    const position = positions.current.get(chapter.id);
    if (!input.current || !position) return;
    input.current.setSelectionRange(position[0], position[1]);
    input.current.scrollTop = position[2];
  }, [chapter.id, reading]);
  const cast = project.characters.filter(role => role.name?.trim());
  const text = chapter.source_excerpt || '';
  const refreshKey = JSON.stringify(['scenorama-writing', project.id, project.updated_date, chapter.id]);
  const dialogue = label('dialogue', 'Dialogue', 'Dialogue');
  const existing = !text && fromPlans(chapter, cast, dialogue);
  const wordCount = text.match(/\S+/g)?.length || 0;

  useEffect(() => {
    if (!dirty) return;
    const warn = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function change(fields) {
    setProject(current => ({ ...current, chapters: current.chapters.map(item =>
      item.id === chapter.id ? { ...item, ...fields } : item) }));
    setDirty(true);
    setFeedback('');
  }

  async function save(close = false) {
    if (pending.current || saving) return;
    pending.current = true;
    try {
      const saved = await onSave(project, { silent: true });
      if (!saved) throw new Error();
      setDirty(false);
      setFeedback(label('saved', 'Enregistré', 'Saved'));
      if (close) onClose();
    } catch {
      setFeedback(label('failed', 'Échec de l’enregistrement. Réessayez.', 'Save failed. Please retry.'));
    } finally { pending.current = false; }
  }

  const emptySegments=chapter.segments.filter(s=>!s.text_boxes?.length && !s.narration_text?.trim() && !s.narration_url);
  const destination=emptySegments.find(s=>s.id===target)??emptySegments[0];
  async function sendSelection(){
    if(pending.current||saving||!destination)return;
    const el=input.current;
    const {lines,unknown}=scriptSelection(el.value,cast,el.selectionStart,el.selectionEnd);
    if(unknown.length)return setFeedback(label('unknownRole','Personnage à vérifier','Check character')+' · '+unknown.join(', '));
    if(!lines.length)return setFeedback(label('selectPassage','Sélectionne un passage du scénario.','Select a passage in the script.'));
    pending.current=true;
    const next={...project,chapters:project.chapters.map(a=>a.id!==chapter.id?a:{...a,segments:a.segments.map(s=>s.id!==destination.id?s:{
      ...s,text_boxes:lines,narration_text:narrationOnly(lines),status:'draft',audio_stale:true
    })})};
    try {
      const result=await onSave(next,{silent:true});
      if(!result?.chapters.find(a=>a.id===chapter.id)?.segments.find(s=>s.id===destination.id)?.text_boxes?.some(b=>b.id===lines[0].id))throw Error();
      setDirty(false);onClose(destination.id);
    }catch{setFeedback(label('failed','Échec de l’enregistrement. Réessayez.','Save failed. Please retry.'))}
    finally{pending.current=false}
  }

  // Use the browser's editing history so inserted cues can be undone like typed text.
  function insert(prefix, suffix = '', inline = false) {
    const el = input.current;
    if (!el || saving) return;
    const { selectionStart: start, selectionEnd: end } = el;
    const before = text.slice(0, start);
    const after = text.slice(end);
    const gap = inline || !before ? '' : '\n'.repeat(2 - (before.match(/\n{1,2}$/)?.[0].length || 0));
    const tail = !inline && after && !after.startsWith('\n') ? '\n\n' : '';
    const body = gap + prefix + text.slice(start, end);
    const value = body + suffix + tail;
    el.focus();
    if (!value) return;
    if (!document.execCommand?.('insertText', false, value)) {
      el.setRangeText(value, start, end, 'end');
      change({ source_excerpt: el.value });
    }
    el.setSelectionRange(start + body.length, start + body.length);
  }

  const paper = 'mx-auto w-full max-w-[84ch] bg-[#fffefa] px-4 py-6 font-mono text-[17px] leading-relaxed text-[#171b1f] shadow-sm sm:px-12 sm:py-10';
  return <section className="mx-auto w-full max-w-[1600px] bg-[#111519] text-white" data-scenorama-writing
    onKeyDown={event => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (!event.repeat) save();
      }
    }}>
    <div className="flex flex-wrap items-center gap-2 border-b border-white/15 p-3">
      <button type="button" className={button} disabled={saving} onClick={() => dirty ? save(true) : onClose()}>
        <ArrowLeft size={16} />{label('plans', 'Plans', 'Shots')}
      </button>
      <div className="min-w-[8rem] flex-1 px-2">
        <p className="text-xs font-bold uppercase tracking-widest text-[#23c7be]">{label('open', 'Écriture', 'Writing')}</p>
        <h2 className="truncate text-lg font-bold">{project.title}</h2>
      </div>
      <span role="status" className="text-sm text-white/80">{saving ? label('saving', 'Enregistrement…', 'Saving…') :
        feedback || (dirty && label('unsaved', 'Modifications non enregistrées', 'Unsaved changes'))}</span>
      <button type="button" className={button} onClick={() => { rememberPosition(); setReading(!reading); }}>
        {reading ? <PenLine size={16} /> : <BookOpen size={16} />}
        {reading ? label('edit', 'Écrire', 'Write') : label('read', 'Relire', 'Read')}
      </button>
      <button type="button" className={accent} disabled={saving} onClick={() => save()}>
        <Save size={16} />{label('save', 'Enregistrer', 'Save')}
      </button>
    </div>
    <div className="grid min-w-0 lg:grid-cols-[245px_minmax(0,1fr)]">
      <aside className="min-w-0 space-y-3 p-3 lg:max-h-[78dvh] lg:overflow-y-auto">
        <nav className="flex gap-1 overflow-x-auto lg:flex-col">
          {project.chapters.map(item => <button type="button" key={item.id} aria-pressed={chapter.id === item.id}
            disabled={saving} onClick={() => { rememberPosition(); onChapter(item.id); }}
            className={'flex min-h-10 shrink-0 items-center gap-3 px-3 py-2 text-left text-sm font-bold ' +
              (chapter.id === item.id ? 'bg-[#23c7be] text-black' : 'bg-white/5 hover:bg-white/10')}>
            <span>{String(item.number).padStart(2, '0')}</span>
            <span className="max-w-[20ch] truncate">{item.title === 'Chapter ' + item.number || !item.title ?
              label('chapter', 'Chapitre', 'Chapter') + ' ' + item.number : item.title}</span>
          </button>)}
        </nav>
        {!reading && destination && <div className="my-3 space-y-2 border-y border-white/20 py-3">
          <label className="block text-sm">{label('assign','Sélectionne le texte à ajouter au segment vide.','Select text to add to an empty segment.')}
            <select className="mt-1 w-full bg-black p-2" value={destination.id} onChange={e=>setTarget(e.target.value)}>
              {emptySegments.map(s=><option key={s.id} value={s.id}>Segment {s.number}</option>)}
            </select>
          </label>
          <button type="button" className={accent} disabled={saving} onClick={sendSelection}>{label('useSelection','Utiliser la sélection','Use selection')}</button>
        </div>}
        {!reading && cast.length > 0 && <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[#23c7be]">{label('cast', 'Dialogue · Distribution', 'Dialogue · Cast')}</p>
          <div className="flex gap-1 overflow-x-auto lg:flex-col">
            {cast.map(role => <button key={role.id} type="button" disabled={saving} className={button + ' shrink-0 !justify-start text-left'}
              onClick={() => insert(role.name.toUpperCase() + '\n')}>{role.name}</button>)}
          </div>
        </div>}
      </aside>
      <div className="min-w-0 bg-[#e3e7e8]">
        {!reading && <div className="flex flex-wrap gap-1 bg-[#232a30] p-2">
          {['INT.', 'EXT.'].map(cue => <button key={cue} type="button" disabled={saving} className={button} onClick={() => insert(cue + ' ')}>{cue}</button>)}
          <button type="button" className={button} disabled={saving} title={label('paragraph', 'Commencer un paragraphe d’action', 'Start an action paragraph')} onClick={() => insert('')}>{label('action', 'Action', 'Action')}</button>
          <button type="button" className={button} disabled={saving} onClick={() => insert('NARRATION\n')}>Narration</button>
          <button type="button" className={button} disabled={saving} onClick={() => insert('(', ')', true)}>{label('direction', 'Indication de jeu', 'Parenthetical')}</button>
          {existing && <button type="button" disabled={saving} className={button + ' text-[#66e4da]'} onClick={() => insert(existing)}>
            {label('copy', 'Reprendre les textes des plans', 'Copy lines from shots')}
          </button>}
        </div>}
        <div className="flex flex-wrap items-center gap-2 px-4 py-2 text-black">
          <input key={chapter.id} data-refresh-key={refreshKey + ':title'}
            className="w-44 min-w-0 flex-1 border-b border-black/20 bg-transparent p-1 text-lg font-bold"
            aria-label={label('title', 'Titre du chapitre', 'Chapter title')} value={chapter.title} readOnly={reading || saving}
            onChange={event => change({ title: event.target.value })} />
          <span className="text-sm font-semibold">{wordCount} {wordCount === 1 ? label('word', 'mot', 'word') : label('words', 'mots', 'words')}</span>
        </div>
        {reading ? <div key={chapter.id} className={paper + ' h-[65dvh] overflow-y-auto'}>
          <Reading cast={cast} dialogue={dialogue} text={text} />
        </div> : <textarea key={chapter.id} ref={input} className={paper + ' block h-[62dvh] min-h-80 resize-y outline-[#168983]'}
          data-refresh-key={refreshKey + ':script'}
          value={text} readOnly={saving} spellCheck aria-label={label('script', 'Scénario du chapitre', 'Chapter script')}
          placeholder={label('start', 'Écrivez librement ou choisissez un personnage pour commencer une réplique.', 'Write freely or select a character to start a line.')}
          onChange={event => change({ source_excerpt: event.target.value })} />}
      </div>
    </div>
  </section>;
}
