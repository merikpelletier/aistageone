import VoicePicker from '@/components/studio/VoicePicker.jsx';
import React, { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Volume2, X, Loader2, Type, CheckCircle2, Sliders, Sparkles, RotateCcw, Pencil } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import ProductionContextInfo from '@/components/ProductionContextInfo';
import SaveToVaultModal from '@/components/studio/SaveToVaultModal';
import { useAiPriceQuote } from '@/hooks/useAiPriceQuote';
import { useAiModelOptions } from '@/hooks/useAiModelOptions';
import { useStudioTranslation } from '@/lib/useStudioTranslation';

const BASE_EMOTIONS = [
  { id: 'excited', label: 'Excited', icon: '🤩' },
  { id: 'whispers', label: 'Whispers', icon: '🤫' },
  { id: 'sighs', label: 'Sighs', icon: '😮‍💨' },
  { id: 'laughs', label: 'Laughs', icon: '😂' },
  { id: 'sad', label: 'Sad', icon: '😢' },
  { id: 'angry', label: 'Angry', icon: '😠' },
];

const ELEVEN_TAGS = { excited: '[excited]', whispers: '[whispers]', sighs: '[sighs]', laughs: '[laughs]', sad: '[sad]', angry: '[angry]' };
const INWORLD_TAGS = { excited: '[say excitedly]', whispers: '[whisper in a hushed style]', sighs: '[sigh]', laughs: '[laugh]', sad: '[say sadly with deliberate pauses in a low voice]', angry: '[say angrily with forceful emphasis]' };

function readTextToSpeechDraft(key) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || 'null');
    return saved?.version === 1 ? saved : null;
  } catch {
    return null;
  }
}

function readPageSpeechResult(key, sourceText, text) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key + ':result') || 'null');
    return saved?.sourceText === sourceText && saved?.text === text && typeof saved?.url === 'string' ? saved.url : null;
  } catch { return null; }
}

function savePageSpeechResult(key, sourceText, text, url) {
  try {
    if (url) sessionStorage.setItem(key + ':result', JSON.stringify({ sourceText, text, url }));
    else sessionStorage.removeItem(key + ':result');
  } catch { /* Session storage may be unavailable. */ }
}

export default function TextToSpeech({ onComplete, onClose, productionMethod = null, block = null, character = null, episodePageId, blockId, user, embedded = false, inline = false, draftKey: draftKeyProp = null, initialText = '', initialLanguageCode = 'en', pageScopedDraft = false }) {
  const t = useStudioTranslation();
  const draftKey = draftKeyProp || `studio-tts-draft:${user?.id || user?.email || 'guest'}`;
  const [initialDraft] = useState(() => readTextToSpeechDraft(draftKey));
  const showContext = productionMethod && block;
  const textAreaRef = useRef(null);
  const [voice, setVoice] = useState(() => initialDraft?.voice || character?.voice_id || 'Rachel');
  const [text, setText] = useState(() => pageScopedDraft
    ? (initialDraft?.sourceText === initialText ? initialDraft?.text ?? initialText : initialText)
    : initialDraft?.text ?? initialText ?? '');
  const [stability, setStability] = useState(() => Number.isFinite(initialDraft?.stability) ? initialDraft.stability : 0.5);
  const [style, setStyle] = useState(() => Number.isFinite(initialDraft?.style) ? initialDraft.style : 0);
  const [speed, setSpeed] = useState(() => Number.isFinite(initialDraft?.speed) ? initialDraft.speed : 1);
  const [languageCode, setLanguageCode] = useState(() => initialDraft?.languageCode || initialLanguageCode || 'en');
  const [isGenerating, setIsGenerating] = useState(false);
  const [result, setResult] = useState(() => pageScopedDraft ? readPageSpeechResult(draftKey, initialText, text) : null);
  const [showAdvanced, setShowAdvanced] = useState(() => Boolean(initialDraft?.showAdvanced));
  const [showSaveVault, setShowSaveVault] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [selectedModel, setSelectedModel] = useState(() => initialDraft?.selectedModel || null);

  React.useEffect(() => {
    if (character?.voice_id && !initialDraft?.voice) setVoice(character.voice_id);
  }, [character?.voice_id, initialDraft?.voice]);

  React.useEffect(() => {
    try {
      sessionStorage.setItem(draftKey, JSON.stringify({
        version: 1,
        ...(pageScopedDraft ? { sourceText: initialText } : {}),
        voice,
        text,
        stability,
        style,
        speed,
        languageCode,
        selectedModel,
        showAdvanced,
      }));
    } catch {
      // Keep the TTS usable if this browser blocks session storage.
    }
  }, [draftKey, voice, text, stability, style, speed, languageCode, selectedModel, showAdvanced, pageScopedDraft, initialText]);

  const pricingInput = { text, voice, voice_id: character?.voice_id || undefined, speed, stability, similarity_boost: 0.75, style, language_code: languageCode };
  const { options: modelOptions, loading: modelsLoading } = useAiModelOptions({ service: 'generateSpeech', kind: 'speech', input: pricingInput });
  const effectiveModel = selectedModel || modelOptions.find(m => m.recommended)?.model_key || modelOptions[0]?.model_key || null;
  const activeModel = modelOptions.find(m => m.model_key === effectiveModel) || null;
  const activeModelName = activeModel?.name || effectiveModel || t('Unknown', 'Unknown');
  const isInworld = effectiveModel === 'inworld/realtime-tts-2';
  const maxCharacters = isInworld ? 2000 : 5000;
  const emotionTags = isInworld ? INWORLD_TAGS : ELEVEN_TAGS;
  const { quote: priceQuote, loading: priceLoading } = useAiPriceQuote({ service: 'generateSpeech', kind: 'speech', input: pricingInput, modelKey: effectiveModel });

  const insertEmotionTag = (tag) => {
    if (!tag) return;
    const textarea = textAreaRef.current;
    const position = textarea?.selectionStart ?? text.length;
    const needsLeadingSpace = position > 0 && !/\s/.test(text[position - 1]);
    const insertion = `${needsLeadingSpace ? ' ' : ''}${tag} `;
    const nextText = `${text.slice(0, position)}${insertion}${text.slice(position)}`;
    if (nextText.length > maxCharacters) {
      toast.error(t('{model} supports a maximum of {count} characters.', '{model} supports a maximum of {count} characters.').replace('{model}', activeModelName).replace('{count}', maxCharacters.toLocaleString()));
      return;
    }
    setText(nextText);
    const nextPosition = position + insertion.length;
    requestAnimationFrame(() => {
      textarea?.focus();
      textarea?.setSelectionRange(nextPosition, nextPosition);
    });
  };

  const handleGenerate = async () => {
    if (!text.trim() || !effectiveModel || !voice) return;
    if (text.length > maxCharacters) {
      toast.error(`${activeModelName} supports a maximum of ${maxCharacters.toLocaleString()} characters.`);
      return;
    }
    setIsGenerating(true);
    try {
      const response = await base44.functions.invoke('generateSpeech', {
        text,
        voice,
        voice_id: character?.voice_id && voice === character.voice_id ? character.voice_id : undefined,
        stability,
        similarity_boost: 0.75,
        style,
        speed,
        language_code: languageCode,
        model_key: effectiveModel,
      });
      if (response.data?.file_url) {
        if (pageScopedDraft) savePageSpeechResult(draftKey, initialText, text, response.data.file_url);
        setResult(response.data.file_url);
      }
      else throw new Error(response.data?.error || t('No audio returned', 'No audio returned'));
    } catch (error) {
      const msg = error.response?.data?.message || error.response?.data?.error || error?.message;
      toast.error(msg?.includes('Insufficient tokens') ? t('Not enough tokens. Please buy more.', 'Not enough tokens. Please buy more.') : (msg || t('Failed to generate speech', 'Failed to generate speech')));
    } finally {
      setIsGenerating(false);
    }
  };

  const clearResult = () => {
    if (pageScopedDraft) savePageSpeechResult(draftKey, initialText, text, null);
    setResult(null);
  };
  const handleEditAgain = () => { clearResult(); requestAnimationFrame(() => textAreaRef.current?.focus()); };
  const handleStartOver = () => { clearResult(); setText(''); setStability(0.5); setStyle(0); setSpeed(1); requestAnimationFrame(() => textAreaRef.current?.focus()); };
  const handleUseAudio = () => { if (!result) return; if (!user?.email) { if (pageScopedDraft) savePageSpeechResult(draftKey, initialText, text, null); return onComplete(result); } setShowSaveVault(true); };

  const handleVaultSaved = async () => {
    setShowSaveVault(false);
    if (episodePageId && blockId && user?.email) {
      setIsSaving(true);
      try {
        const timelines = await base44.entities.UserTimeline.filter({ episode_page_id: episodePageId, user_email: user.email });
        const timeline = timelines[0];
        const override = { block_id: blockId, user_media_url: result, status: 'uploaded', notes: 'audio' };
        if (!timeline) await base44.entities.UserTimeline.create({ episode_page_id: episodePageId, user_email: user.email, block_overrides: [override] });
        else {
          const others = (timeline.block_overrides || []).filter(b => b.block_id !== blockId);
          await base44.entities.UserTimeline.update(timeline.id, { block_overrides: [...others, override] });
        }
        toast.success(t('Audio saved to your Vault & episode!', 'Audio saved to your Vault & episode!'));
      } catch (err) {
        console.error('Error attaching audio to episode:', err);
        toast.error(t('Saved to Vault, but failed to attach to episode', 'Saved to Vault, but failed to attach to episode'));
      } finally { setIsSaving(false); }
    }
    if (pageScopedDraft) savePageSpeechResult(draftKey, initialText, text, null);
    onComplete(result);
  };

  const shell = inline ? 'relative w-full' : `fixed z-[100] ${embedded ? 'top-14 right-0 bottom-[64px] left-0 lg:bottom-0 lg:left-[var(--studio-toolbar-width)] overflow-y-auto bg-[#202328]' : 'inset-0 flex items-center justify-center bg-black/80 p-4'}`;
  const panel = inline ? 'w-full bg-[#202328] p-4 text-white md:p-5' : embedded ? 'min-h-full w-full overflow-y-auto bg-[#202328] p-5 pb-28 text-white md:p-8 lg:pb-32' : 'max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-[4px] border border-white/10 bg-[#202328] p-6 text-white';

  return <div className={shell}>
    <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.98 }} className={panel}>
      <div className="mx-auto max-w-5xl">
        <header className="mb-5 flex items-center justify-between border-b border-white/10 bg-[#17191d] px-4 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-[3px] border border-[#23c7be]/30 bg-[#23c7be]/10 text-[#23c7be]"><Sparkles size={19} /></div>
            <div><p className="text-[10px] font-black uppercase tracking-[.2em] text-[#23c7be]">{t('Sound & Voice', 'Sound & Voice')}</p><h3 className="text-xl font-black">{t('Text to Speech', 'Text to Speech')}</h3><p className="text-xs text-white/45">{t('Voices, languages and performance controls follow the selected AI model.', 'Voices, languages and performance controls follow the selected AI model.')}</p></div>
          </div>
          {onClose && (!embedded || inline) && <button onClick={onClose} className="rounded-[3px] border border-white/10 bg-white/[.04] p-2 hover:bg-white/10"><X size={20} /></button>}
        </header>

        {showContext && <ProductionContextInfo productionMethod={productionMethod} block={block} character={character} referenceMedia={[]} />}

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-4">
            <section className="rounded-[4px] border border-white/10 bg-[#17191d] p-4 text-white">
              <VoicePicker value={voice} onChange={setVoice} language={languageCode} onLanguageChange={setLanguageCode} disabled={isGenerating} model={activeModel} customVoiceId={character?.voice_id || ''} />
            </section>

            <section className="rounded-[4px] border border-white/10 bg-[#17191d] p-4">
              <div className="mb-1 flex items-center gap-2 text-[10px] font-black uppercase tracking-[.12em] text-white/45"><Sparkles size={14} className="text-[#23c7be]" /> {t('Emotion', 'Emotion')}</div>
              <p className="mb-3 text-[10px] text-white/35">{t('Place the cursor in your text, then click an emotion. The correct instruction format for {model} is inserted automatically.', 'Place the cursor in your text, then click an emotion. The correct instruction format for {model} is inserted automatically.').replace('{model}', activeModelName)}</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                {BASE_EMOTIONS.map(e => <button key={e.id} onMouseDown={event => event.preventDefault()} onClick={() => insertEmotionTag(emotionTags[e.id])} className="rounded-[3px] border border-white/10 bg-white/[.03] p-3 text-center text-white/65 transition hover:border-[#23c7be]/40 hover:bg-[#23c7be]/12 hover:text-[#8ee9e4]"><div className="mb-1 text-xl">{e.icon}</div><div className="text-xs font-bold">{t(e.label, e.label)}</div></button>)}
              </div>
            </section>

            <section className="rounded-[4px] border border-white/10 bg-[#17191d] p-4">
              <div className="mb-3 flex items-center justify-between"><div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[.12em] text-white/45"><Type size={14} className="text-[#23c7be]" /> {t('Enter Text', 'Enter Text')}</div><span className={`text-[10px] ${text.length > maxCharacters ? 'text-red-400' : 'text-white/30'}`}>{text.length}/{maxCharacters}</span></div>
              <textarea ref={textAreaRef} value={text} onChange={e => setText(e.target.value)} placeholder={t('Type or paste your text here...', 'Type or paste your text here...')} className="min-h-[160px] w-full resize-none rounded-[3px] border border-white/15 bg-black/25 p-4 text-sm text-white outline-none placeholder:text-white/25 focus:border-[#23c7be]" maxLength={maxCharacters} />
            </section>

            <section className="rounded-[4px] border border-white/10 bg-[#17191d] p-4">
              <button onClick={() => setShowAdvanced(!showAdvanced)} className="flex w-full items-center justify-between text-left text-sm font-black text-white"><span className="flex items-center gap-2"><Sliders size={16} className="text-[#23c7be]" /> {t('Advanced Settings', 'Advanced Settings')}</span><span className="text-xs text-white/40">{showAdvanced ? t('Hide', 'Hide') : t('Show', 'Show')}</span></button>
              {showAdvanced && <div className="mt-4 space-y-4 border-t border-white/10 pt-4">
                {!isInworld && <div><div className="mb-2 flex justify-between text-xs"><span className="font-bold text-white/70">{t('Stability', 'Stability')}</span><span className="text-[#8ee9e4]">{Math.round(stability * 100)}%</span></div><input type="range" min="0" max="1" step="0.1" value={stability} onChange={e => setStability(parseFloat(e.target.value))} className="w-full accent-[#23c7be]" /><p className="mt-1 text-[10px] text-white/35">{t('Higher = more consistent, lower = more expressive', 'Higher = more consistent, lower = more expressive')}</p></div>}
                <div><div className="mb-2 flex justify-between text-xs"><span className="font-bold text-white/70">{isInworld ? t('Expressiveness', 'Expressiveness') : t('Style Exaggeration', 'Style Exaggeration')}</span><span className="text-[#8ee9e4]">{Math.round(style * 100)}%</span></div><input type="range" min="0" max="1" step="0.1" value={style} onChange={e => setStyle(parseFloat(e.target.value))} className="w-full accent-[#23c7be]" /><p className="mt-1 text-[10px] text-white/35">{isInworld ? t('Controls generation temperature and variation', 'Controls generation temperature and variation') : t('Higher = more dramatic delivery', 'Higher = more dramatic delivery')}</p></div>
                <div><div className="mb-2 flex justify-between text-xs"><span className="font-bold text-white/70">{t('Speed', 'Speed')}</span><span className="text-[#8ee9e4]">{speed}x</span></div><input type="range" min="0.7" max={isInworld ? '1.5' : '1.2'} step="0.1" value={speed} onChange={e => setSpeed(parseFloat(e.target.value))} className="w-full accent-[#23c7be]" /></div>
              </div>}
            </section>

            {result && <section className="rounded-[4px] border border-white/10 bg-[#17191d] p-4"><div className="mb-3 flex items-center gap-2"><CheckCircle2 size={18} className="text-[#23c7be]" /><div><p className="text-sm font-black">{t('Speech Generated', 'Speech Generated')}</p><p className="text-xs text-white/40">{t('Voice', 'Voice')}: {voice} · {t('Model', 'Model')}: {activeModelName}</p></div></div><audio src={result} controls className="w-full" /><div className="mt-3 grid gap-2 sm:grid-cols-3"><button onClick={handleGenerate} disabled={isGenerating || !text.trim()} className="flex items-center justify-center gap-2 rounded-[3px] border border-[#23c7be]/35 bg-[#23c7be]/10 px-3 py-2.5 text-xs font-black text-[#8ee9e4] hover:bg-[#23c7be]/15 disabled:opacity-40">{isGenerating ? <Loader2 size={15} className="animate-spin" /> : <RotateCcw size={15} />} {t('Regenerate', 'Regenerate')}</button><button onClick={handleEditAgain} className="flex items-center justify-center gap-2 rounded-[3px] border border-white/10 bg-white/[.04] px-3 py-2.5 text-xs font-black text-white/75 hover:bg-white/[.08]"><Pencil size={15} /> {t('Edit & Try Again', 'Edit & Try Again')}</button><button onClick={handleStartOver} className="flex items-center justify-center gap-2 rounded-[3px] border border-white/10 bg-white/[.04] px-3 py-2.5 text-xs font-black text-white/60 hover:bg-white/[.08]"><RotateCcw size={15} /> {t('Start Over', 'Start Over')}</button></div></section>}
          </div>

          <aside className="space-y-4">
            <section className="rounded-[4px] border border-white/10 bg-[#17191d] p-4"><p className="mb-2 text-[10px] font-black uppercase tracking-[.12em] text-white/45">{t('AI Model', 'AI Model')}</p><select value={effectiveModel || ''} onChange={e => { setSelectedModel(e.target.value || null); clearResult(); }} disabled={modelsLoading || modelOptions.length === 0} className="w-full rounded-[3px] border border-white/15 bg-black/25 px-3 py-3 text-sm font-bold text-white outline-none focus:border-[#23c7be] disabled:opacity-50">{modelsLoading && <option value="">{t('Loading models…', 'Loading models…')}</option>}{!modelsLoading && modelOptions.length === 0 && <option value="">{t('No model available', 'No model available')}</option>}{modelOptions.map(m => <option key={m.model_key} value={m.model_key}>{m.name || m.model_key}{m.recommended ? ` — ${t('Recommended', 'Recommended')}` : ''}{m.credits ? ` — ${m.credits} credits` : ''}</option>)}</select></section>
            <section className="rounded-[4px] border border-white/10 bg-[#17191d] p-4"><div className="mb-3 flex items-center justify-between text-xs"><span className="text-white/40">{t('AI cost', 'AI cost')}</span><span className="font-black text-[#8ee9e4]">{text.trim() ? (priceLoading ? t('Calculating…', 'Calculating…') : priceQuote?.credits ? `${priceQuote.credits} ${t('credits', 'credits')}` : t('Unable to calculate', 'Unable to calculate')) : t('Enter text first', 'Enter text first')}</span></div>{!result ? <button onClick={handleGenerate} disabled={isGenerating || !text.trim() || !effectiveModel || !voice} className="flex w-full items-center justify-center gap-2 rounded-[3px] bg-[#23c7be] py-3.5 text-sm font-black text-[#071211] hover:bg-[#35d8cf] disabled:bg-white/[.05] disabled:text-white/30">{isGenerating ? <><Loader2 size={18} className="animate-spin" /> {t('Generating…', 'Generating…')}</> : <><Volume2 size={18} /> {t('Generate Speech', 'Generate Speech')}{text.trim() && !priceLoading && priceQuote?.credits ? ` · ${priceQuote.credits} ${t('credits', 'credits')}` : ''}</>}</button> : <button onClick={handleUseAudio} disabled={isSaving} className="flex w-full items-center justify-center gap-2 rounded-[3px] bg-[#23c7be] py-3.5 text-sm font-black text-[#071211] hover:bg-[#35d8cf] disabled:opacity-50">{isSaving ? <><Loader2 size={18} className="animate-spin" /> {t('Saving…', 'Saving…')}</> : <><CheckCircle2 size={18} /> {t('Use This Audio', 'Use This Audio')}</>}</button>}</section>
          </aside>
        </div>
      </div>
      {showSaveVault && <SaveToVaultModal userEmail={user?.email} imageUrl={result} mediaType="audio" onClose={() => setShowSaveVault(false)} onSaved={handleVaultSaved} />}
    </motion.div>
  </div>;
}
