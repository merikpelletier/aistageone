import React, { useMemo, useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp } from 'lucide-react';
import ScenoramaLineShots from "./ScenoramaLineShots.jsx";
import { sceneScript } from './scenoramaScript.js';

const styles = {
  heading: 'font-bold text-white border-b border-white/20 pb-1',
  direction: 'italic text-slate-300',
  narration: 'font-bold text-sky-200',
  speaker: 'font-bold text-teal-200',
  text: 'text-white',
};

export default function ScenoramaScript({ act, scene, segment, project, t, children, onSave, montage, expanded, onToggle, write }) {
  const label = (key, fr, en) => t('scenorama.scriptPanel.' + key, { fr, en });
  const [local, setLocal] = useState(false);
  const open = expanded ?? local;
  const [choice, setChoice] = useState({});
  const fallback = act.id === segment?.chapter_id || act.segments.some(s => s.id === segment?.id)
    ? segment?.id : undefined;
  const context = JSON.stringify([act.id, scene?.id, scene?.script_number, scene?.segment_ids, fallback]);
  const dialogue = label('dialogue', 'Dialogue', 'Dialogue');
  const script = useMemo(() => sceneScript(act, scene, fallback, project.characters, dialogue),
    [act, context, project.characters, dialogue]);
  const mode = choice.context === context ? choice.mode : 'current';
  const value = mode === 'full' ? script.full : mode === 'current' ? script.current :
    script.sections[Number(mode)]?.text || script.current;
  const currentLabel = script.mode === 'scene' ? label('scene', 'Scène en cours', 'Current scene') :
    script.mode === 'segments' ? label('linked', 'Texte des segments', 'Segment text') :
    label('act', 'Acte complet', 'Full act');
  return (
    <div className={open ? 'grid min-w-0 items-start gap-3 lg:grid-cols-[clamp(260px,22vw,390px)_minmax(0,1fr)]' : 'min-w-0'}>
      <aside hidden={expanded===false} data-scenorama-script="" className={open ? 'min-w-0 border border-white/15 bg-[#14181c] lg:sticky lg:top-2' : 'mb-2'}>
        <button type="button" aria-expanded={open} onClick={() => onToggle ? onToggle() : setLocal(v => !v)}
          className="flex w-full items-center gap-2 px-3 py-2 text-left font-bold text-teal-200 hover:bg-white/5">
          <BookOpen size={17} />{label('title', 'Scénario', 'Script')}
          {open ? <ChevronUp className="ml-auto" size={16} /> : <ChevronDown size={16} />}
        </button>
        {open && <>
          {write && <button type="button" onClick={write} className="mx-3 mb-2 border border-white/20 px-3 py-1 text-sm">{label('writing','Écriture','Writing')}</button>}
          <div className="px-3 pb-2">
            {scene?.title && <p className="mb-2 text-sm font-semibold text-white">{scene.title}</p>}
            {(script.current !== script.full || script.sections.length > 0) ?
              <select aria-label={label('show', 'Texte à afficher', 'Script selection')} value={mode}
                onChange={e => setChoice({ context, mode: e.target.value })}
                className="w-full border border-white/20 bg-[#0d1013] p-2 text-sm text-white">
                <option value="current">{currentLabel}</option>
                {script.sections.map((s, i) => <option key={i} value={i}>{s.text.split('\n')[0]}</option>)}
                {script.mode !== 'act' && <option value="full">{label('act', 'Acte complet', 'Full act')}</option>}
              </select> : <span className="text-xs text-slate-300">{currentLabel}</span>}
          </div>
          <div key={context + mode} tabIndex={0}
            className="max-h-[35vh] overflow-y-auto overscroll-contain border-t border-white/10 px-3 py-3 text-base leading-6 lg:max-h-[62vh]">
            {value ? <ScenoramaLineShots value={value} styles={styles} act={act} scene={scene}
                project={project} onSave={onSave} montage={montage} L={label} />
              : label('empty', 'Aucun texte dans cet acte.', 'No script in this act.')}
          </div>
        </>}
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
