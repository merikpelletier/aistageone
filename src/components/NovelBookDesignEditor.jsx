import React from 'react';
import { THEMES, FONTS, resolveAppearance, appearanceStyle } from '@/lib/dossierAppearance';
import { useStudioTranslation } from '@/lib/useStudioTranslation';

const BOOK_THEMES = Object.entries(THEMES).filter(([key]) => key.startsWith('novel_'));
const fieldClass = 'w-full rounded border border-white/15 bg-[#181a1e] p-2 text-sm text-white';

export default function NovelBookDesignEditor({ value, onChange, title }) {
  const t = useStudioTranslation();
  const appearance = resolveAppearance(value) || resolveAppearance({ preset: 'novel_midnight' });
  const update = (key, nextValue) => onChange({ ...appearance, [key]: nextValue, preset: appearance.preset });

  return (
    <section className="mt-5 space-y-4 border-t border-white/10 pt-5">
      <div>
        <h3 className="text-[11px] font-bold uppercase tracking-[0.13em] text-teal-300">{t('Book design','Book design')}</h3>
        <p className="mt-1 text-xs text-white/45">{t('One consistent visual identity across the entire novel. Chapter pages keep this design.','One consistent visual identity across the entire novel. Chapter pages keep this design.')}</p>
      </div>

      <label className="block space-y-1 text-xs text-white/70">
        {t('Book style','Book style')}
        <select className={fieldClass} value={appearance.preset} onChange={e => onChange({ preset: e.target.value })}>
          {BOOK_THEMES.map(([key, theme]) => <option key={key} value={key}>{t(theme.label, theme.label)}</option>)}
        </select>
      </label>

      <div className="grid grid-cols-2 gap-3">
        {[
          ['background','Background'],
          ['text','Text'],
          ['accent','Accent'],
        ].map(([key,label]) => (
          <label key={key} className="flex items-center gap-2 text-xs text-white/70">
            <input type="color" className="h-9 w-10 cursor-pointer bg-transparent" value={appearance[key]} onChange={e => update(key,e.target.value)} />
            {t(label,label)}
          </label>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {[
          ['titleFont','Title font'],
          ['bodyFont','Reading font'],
        ].map(([key,label]) => (
          <label key={key} className="block space-y-1 text-xs text-white/70">
            {t(label,label)}
            <select className={fieldClass} value={appearance[key]} onChange={e => update(key,e.target.value)}>
              {Object.entries(FONTS).filter(([id]) => id !== 'rounded' && id !== 'mono').map(([id,font]) => <option key={id} value={id}>{t(font.label,font.label)}</option>)}
            </select>
          </label>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="block space-y-2 text-xs text-white/70">
          <span className="flex justify-between"><span>{t('Text size','Text size')}</span><strong>{appearance.readerFontSize}px</strong></span>
          <input type="range" min="15" max="28" step="1" value={appearance.readerFontSize} onChange={e => update('readerFontSize',Number(e.target.value))} className="w-full accent-teal-300" />
        </label>
        <label className="block space-y-2 text-xs text-white/70">
          <span className="flex justify-between"><span>{t('Reading column width','Reading column width')}</span><strong>{appearance.readerMaxWidth}px</strong></span>
          <input type="range" min="560" max="1100" step="20" value={appearance.readerMaxWidth} onChange={e => update('readerMaxWidth',Number(e.target.value))} className="w-full accent-teal-300" />
        </label>
        <label className="block space-y-2 text-xs text-white/70">
          <span className="flex justify-between"><span>{t('Line spacing','Line spacing')}</span><strong>{appearance.readerLineHeight.toFixed(2)}</strong></span>
          <input type="range" min="1.5" max="2.2" step="0.05" value={appearance.readerLineHeight} onChange={e => update('readerLineHeight',Number(e.target.value))} className="w-full accent-teal-300" />
        </label>
        <label className="block space-y-2 text-xs text-white/70">
          <span className="flex justify-between"><span>{t('Paragraph spacing','Paragraph spacing')}</span><strong>{appearance.paragraphSpacing.toFixed(2)}em</strong></span>
          <input type="range" min="0.6" max="2" step="0.1" value={appearance.paragraphSpacing} onChange={e => update('paragraphSpacing',Number(e.target.value))} className="w-full accent-teal-300" />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-4 border border-white/10 bg-black/25 p-3">
        <label className="flex items-center gap-2 text-xs text-white/75">
          <input type="checkbox" checked={appearance.dropCaps} onChange={e => update('dropCaps',e.target.checked)} />
          {t('Chapter opening drop cap','Chapter opening drop cap')}
        </label>
        <label className="flex items-center gap-2 text-xs text-white/75">
          {t('Scene separator','Scene separator')}
          <select className="rounded border border-white/15 bg-[#181a1e] p-1.5 text-xs text-white" value={appearance.sceneSeparator} onChange={e => update('sceneSeparator',e.target.value)}>
            <option value="ornament">{t('Ornament','Ornament')}</option>
            <option value="minimal">{t('Minimal rule','Minimal rule')}</option>
            <option value="none">{t('None','None')}</option>
          </select>
        </label>
      </div>

      <div>
        <p className="mb-2 text-xs text-white/70">{t('Live book preview','Live book preview')}</p>
        <div className="mx-auto max-w-full border border-white/10 px-5 py-6 sm:px-8" style={{...appearanceStyle(appearance),maxWidth:appearance.readerMaxWidth+64}}>
          <p className="mb-3 text-center text-[9px] uppercase tracking-[.3em]" style={{color:appearance.accent}}>{title || t('Your novel','Your novel')}</p>
          <h4 className="mb-5 text-center text-2xl" style={{fontFamily:FONTS[appearance.titleFont].family}}>{t('Chapter opening','Chapter opening')}</h4>
          <p className="text-sm" style={{fontFamily:FONTS[appearance.bodyFont].family,lineHeight:appearance.readerLineHeight,marginBottom:appearance.paragraphSpacing+'em'}}>
            {t('A novel should feel like one continuous book. Its typography, rhythm and page composition remain consistent as the reader moves from chapter to chapter.','A novel should feel like one continuous book. Its typography, rhythm and page composition remain consistent as the reader moves from chapter to chapter.')}
          </p>
          <div className="mt-5 flex items-center justify-center gap-3 text-xs" style={{color:appearance.accent}}><span>—</span><span>{appearance.sceneSeparator==='none'?'':appearance.sceneSeparator==='minimal'?'◆':'✦  ✦  ✦'}</span><span>—</span></div>
        </div>
      </div>
    </section>
  );
}
