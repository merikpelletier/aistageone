import { readFileSync, readdirSync } from 'node:fs';
import { extname } from 'node:path';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const failures = [];

const requireMarker = (label, content, marker) => {
  if (!content.includes(marker)) failures.push(`${label}: missing ${marker}`);
};

const forbidMarker = (label, content, marker) => {
  if (content.toLowerCase().includes(marker.toLowerCase())) failures.push(`${label}: forbidden ${marker}`);
};

// Protect the recovered Blender bridge and its Studio entry from accidental removal.
const blenderStudio = read('src/components/studio/BlenderBridgeWorkspace.jsx');
const blenderRuntime = read('public/blender-bridge/runtime.py');
const studioBlender = read('src/pages/Studio.jsx');
for (const marker of ["BlenderBridgeWorkspace", "blender_bridge", "label: 'Blender Bridge'"]) {
  requireMarker('Blender Studio navigation', studioBlender, marker);
}
for (const marker of ["http://127.0.0.1:18765", "'/v1/health'", "'/v1/command'", "Connect to Blender"]) {
  requireMarker('Blender bridge workspace', blenderStudio, marker);
}
for (const marker of ["PORT = 18765", "class AISTAGE_PT_bridge", "def _process_queue()", "def _authorized(self):", "'https://aistage.one'", "'https://leplateau.ai'"]) {
  requireMarker('Blender local runtime', blenderRuntime, marker);
}

const dubbingUi = read('src/components/studio/DubbingStudio.jsx');
const studio = read('src/pages/Studio.jsx');
const dubbingServer = read('supabase/functions/mixAudioVideo/index.ts');

for (const marker of ["supabase.functions.invoke('generateDubbing'", 'audio_url: audioUrl', 'video_url: videoUrl', 'mediaType="video"', '<video src={finalUrl}']) {
  requireMarker('Dubbing UI', dubbingUi, marker);
}
for (const marker of ['background_music_url', 'instrumentalUrl', 'mediaType="audio"']) {
  forbidMarker('Dubbing UI', dubbingUi, marker);
}
requireMarker('Studio Dubbing output', studio, "setProducedMedia({ url: file_url, type: 'video' })");
for (const marker of ["const { audio_url, video_url }", 'audio_file: audio_url', 'video_file: video_url', "toolId: 'dubbing'", '/stream/copy']) {
  requireMarker('Dubbing server', dubbingServer, marker);
}

const versionPattern = /MODEL_VERSION\s*=\s*'([^']+)'/;
const migratedVersion = dubbingServer.match(versionPattern)?.[1];
if (!migratedVersion) {
  failures.push('Dubbing server: Replicate MODEL_VERSION is missing');
}

const replicateGenerate = read('supabase/functions/replicateGenerate/index.ts');
for (const marker of [
  "startModelPrediction('kwaivgi/kling-lip-sync'",
  'video_url: photo_url',
  'audio_file: audio_url',
  "startModelPrediction('kwaivgi/kling-v2.6'",
  "startModelPrediction('bytedance/seedream-4.5'",
  "startModelPrediction('google/nano-banana-2'",
]) requireMarker('Replicate tools', replicateGenerate, marker);

const generateVideo = read('supabase/functions/generateVideo/index.ts');
for (const marker of [
  'model_key = null',
  'model_input = null',
  'const genericModelInput = model_input',
  'const effectiveVideoInput = engine === \'video\'',
  'const dynamicQuote = await quoteAiService(',
  'model_key || null',
  'const prediction = await startControlledPrediction(effectiveVideoInput)',
]) requireMarker('Shoot dynamic video routing', generateVideo, marker);
for (const marker of ["replicate.run('kwaivgi/kling-v3-omni-video'"]) forbidMarker('Shoot dynamic video routing', generateVideo, marker);
requireMarker('Studio Shoot label', studio, "{ key: 'ai_video', label: 'Shoot'");
forbidMarker('Video Reference', generateVideo, 'wan-video/');
const guardPosition = generateVideo.indexOf('Video Reference is temporarily unavailable');
const billingPosition = generateVideo.indexOf('creditCharge = await reserveCredits');
if (guardPosition < 0 || billingPosition < 0 || guardPosition > billingPosition) {
  failures.push('Video Reference: safety guard must run before credit reservation');
}

const speech = read('supabase/functions/_shared/replicateAi.ts');
requireMarker('Speech', speech, "SPEECH_MODEL = 'elevenlabs/v3'");
const speechEndpoint = read('supabase/functions/generateSpeech/index.ts');
for (const marker of [
  "modelKey = String(body.model_key || 'elevenlabs/v3')",
  ".eq('kind', 'speech')",
  'propsVoices(model)',
  'buildTtsInput(model',
  'runReplicateModel(model.model_key, input)',
  'model_key: model.model_key',
  'credit_cost: 0',
]) requireMarker('Speech endpoint', speechEndpoint, marker);
for (const marker of [
  "ELEVENLABS_VOICES.has(voice)",
  "PREVIEW_CACHE_DIRECTORY = 'voice-previews/elevenlabs-v3-v1'",
  'base44.asServiceRole.integrations.Core.GenerateSpeech',
]) forbidMarker('Speech endpoint legacy lock', speechEndpoint, marker);
const base44Client = read('src/api/base44Client.js');
requireMarker('Speech client bridge', base44Client, "GenerateSpeech: (payload) => invokeCoreFunction('generateSpeech', payload)");
forbidMarker('Speech client bridge', base44Client, "GenerateSpeech: (payload) => invokeCoreFunction('generate-speech', payload)");
const voicePreview = read('src/components/studio/VoicePreviewButton.jsx');
for (const marker of ["base44.functions.invoke('generateSpeech'", 'voice: voiceId', 'model_key: modelKey', 'language_code: language', 'preview: true']) {
  requireMarker('Voice preview', voicePreview, marker);
}

const pagesConfig = read('src/pages.config.js');
for (const marker of ["import PitchDecks from './pages/PitchDecks'", '"PitchDeckEditor": PitchDeckEditor', '"PitchDeckDetail": PitchDeckDetail']) {
  requireMarker('Pitch Deck routes', pagesConfig, marker);
}
const app = read('src/App.jsx');
requireMarker('Pitch Deck public route', app, '<Route path="/PitchDeckShare"');
const pitchWorkspace = read('src/components/studio/LabWorkspace.jsx');
for (const marker of ["id: 'pitch_deck'", "navigate('/PitchDecks')"]) requireMarker('Pitch Deck workspace', pitchWorkspace, marker);
for (const marker of ["id: 'olo_shop'", "label: 'Assets Shop'", "navigate('/Catalog')"]) requireMarker('OLO Shop workspace', pitchWorkspace, marker);
const catalogPage = read('src/pages/Catalog.jsx');
for (const marker of ["from '@/api/supabaseClient'", ".from('catalog_asset')", ".eq('status', 'published')", "from('asset_category')", "from('asset_subcategory')"]) requireMarker('OLO Shop catalog', catalogPage, marker);
forbidMarker('OLO Shop catalog', catalogPage, 'base44');
const catalogCard = read('src/components/catalog/AssetCard.jsx');
requireMarker('OLO Shop asset card', catalogCard, "to={`/AssetDetail?id=${encodeURIComponent(asset.id)}`}");
const assetDetailPage = read('src/pages/AssetDetail.jsx');
for (const marker of ["from '@/api/supabaseClient'", ".from('catalog_asset')", ".eq('id', assetId)"]) requireMarker('OLO Shop asset detail', assetDetailPage, marker);
forbidMarker('OLO Shop asset detail', assetDetailPage, 'base44');
const pitchReader = read('src/hooks/usePitchVoiceReader.js');
for (const marker of ['section.narration_audio_url']) requireMarker('Pitch Deck reader', pitchReader, marker);
for (const marker of ['speechSynthesis', 'generate-pitch-speech', "'honey'", "generatePitchSpeech"]) forbidMarker('Pitch Deck reader', pitchReader, marker);
const pitchEditor = read('src/pages/PitchDeckEditor.jsx');
for (const marker of ["supabase.functions.invoke('generateSpeech'", 'voice: narrationVoice', 'narration_audio_url: audioUrl']) requireMarker('Pitch Deck editor narration generation', pitchEditor, marker);

const authorStoryBlocks = read('src/components/studio/AuthorStoryBlocks.jsx');
// Define Your Story uses Vault and the validated Assets Shop selector, not the old OLO labels.
requireMarker('Story Blocks Author Vault selection', authorStoryBlocks, 'Select image from Vault');
for (const marker of ["from '@/api/supabaseClient'", ".from('catalog_asset')", ".from('asset_category')", "source: 'olo_shop'", 'Select image from Assets Shop', 'Search Assets Shop', 'All categories', 'All creators', 'Clear filters']) requireMarker('Story Blocks Author shop selection', authorStoryBlocks, marker);
for (const marker of ['Select image from OLO Shop', 'Search OLO Shop']) forbidMarker('Story Blocks Author legacy picker', authorStoryBlocks, marker);
for (const marker of ['platformCharacters', 'platformSets', "source: 'aistage'"]) forbidMarker('Story Blocks Author pack isolation', authorStoryBlocks, marker);
const authorProduction = read('src/components/studio/AuthorProductionWorkspace.jsx');
for (const marker of [
  'Voice for this segment',
  'Draft current segment',
  'Image ratio · entire chapter',
  'Story Block Preview',
  "base44.functions.invoke('publishAuthorStory'",
  'Visual format for this segment',
  'Generate missing panels',
  'assembleComicPage',
  'live-action cinematic production still',
  "AUTHOR'S INSTRUCTION FOR THIS FRAME",
  'IMMUTABLE LOCATION REFERENCE',
  'Never redesign, replace, extend, simplify, modernize or invent the location',
  "'visual instruction'",
  'Generate current segment',
  'Approve segment',
  'base44.integrations.Core.GenerateImage',
  "base44.functions.invoke('generateSpeech'",
  'narration_versions',
  'image_versions',
  'audio_versions',
]) requireMarker('Story Blocks Author guided production', authorProduction, marker);
forbidMarker('Story Blocks Author frame style', authorProduction, 'comic-book panels');
if (authorProduction.includes('COMIC PANEL ${')) failures.push('Story Blocks Author frame style: generation prompt must describe a cinematic frame, not a comic panel');
if (authorProduction.includes('const framePrompt = (panel, index) => `${segment.image_instruction}')) failures.push('Story Blocks Author frame direction: shared direction must not override the author prompt for an individual frame');
forbidMarker('Story Blocks Author image generator', authorProduction, "method: 'compose_scene'");
const storyImageEndpoint = read('supabase/functions/generate-image/index.ts');
forbidMarker('Story Blocks Author image endpoint', storyImageEndpoint, 'google/nano-banana-2');
for (const marker of ['quoteAiService(', "input, requestedModel, 'image'", 'models/${imageQuote.model_key}/predictions', 'explicitCost: imageQuote.credits', 'image_input: referenceImages', 'reference_image_urls', 'referenceUrls.map(toDataUri)']) {
  requireMarker('Story Blocks Author image endpoint', storyImageEndpoint, marker);
}
const authorModel = read('src/components/studio/authorStoryModel.js');
requireMarker('Story Blocks Author exact chapter size', authorModel, "Array.from({ length: 9 }");

const saveToVault = read('src/components/studio/SaveToVaultModal.jsx');
requireMarker('Vault save', saveToVault, 'media_type: mediaType');
const vaultSection = read('src/components/VaultSection.jsx');
const vaultDrawer = read('src/components/VaultDrawer.jsx');
requireMarker('Vault page', vaultSection, "asset.media_type === 'audio'");
requireMarker('Vault drawer', vaultDrawer, "asset.media_type === 'audio'");

const voiceCreator = read('src/components/studio/VoiceCreator.jsx');
for (const marker of [
  "supabase.functions.invoke('designCharacterVoice'",
  "standalone: true",
  "model_key: effectiveModel",
  "service: 'designCharacterVoice'",
  "kind: 'speech'",
  "Save to Vault",
]) requireMarker('Voice Creator UI', voiceCreator, marker);
const voiceCreatorServer = read('supabase/functions/designCharacterVoice/index.ts');
for (const marker of [
  "installModelControl('designCharacterVoice')",
  "quoteAiService(billing.service, 'designCharacterVoice'",
  'withCreditCharge(',
  "billing.service.storage.from('media').upload",
  "billing.service.from('vault_asset').insert",
  "provider: 'replicate'",
]) requireMarker('Voice Creator server', voiceCreatorServer, marker);


// Exercise the actual AI Pilot admin generation handler with a mocked Supabase
// boundary. Both languages must forward an authorized speech model, never text.
const pilotAdminSource = read('src/components/admin/AIPilotCharacters.jsx');
const pilotHandlerMatch = pilotAdminSource.match(/  const designCharacterVoice = (async \(\) => \{[\s\S]*?\n  \});\n\n  const saveDesignedVoice/);
if (!pilotHandlerMatch) throw new Error('AI Pilot admin voice generation handler missing');
const pilotHandlerFactory = new Function('scope', 'with (scope) { return (' + pilotHandlerMatch[1] + '); }');
const speechOption = { kind: 'speech', model_key: 'test/authorized-speech', recommended: true };
const textOption = { kind: 'text', model_key: 'test/text', recommended: true };
for (const scenario of [
  { language: 'en', options: [textOption, { kind: 'speech', model_key: 'test/other' }, speechOption], expected: speechOption.model_key },
  { language: 'fr', options: [speechOption, textOption], expected: speechOption.model_key },
  { language: 'en', options: [textOption], expected: null },
  { language: 'fr', options: [], expected: null },
  { language: 'en', options: [speechOption], error: new Error('Model lookup failed'), expected: null },
]) {
  const calls = [], alerts = [], busy = [], previews = [];
  const character = { id: 'test-character', voice_preview_text: 'English reference' };
  const handler = pilotHandlerFactory({
    draft: character, readOnly: false, voiceDesigning: false, french: scenario.language === 'fr',
    voiceLanguage: scenario.language, frenchReferenceText: 'French reference',
    setVoiceDesigning: value => busy.push(value), setVoicePreviews: value => previews.push(value),
    persistCharacter: async () => character, alert: message => alerts.push(message), t: (key, fallback) => fallback,
    supabase: { functions: { invoke: async (name, { body }) => {
      calls.push({ name, body });
      if (name === 'ai-price-quote') return { data: { options: scenario.options }, error: scenario.error };
      return { data: { preview: { audio_url: 'https://example.invalid/sample.wav' } } };
    } } },
  });
  await handler();
  const lookup = calls[0], generated = calls[1];
  if (lookup?.name !== 'ai-price-quote' || lookup.body.action !== 'options' || lookup.body.service !== 'designCharacterVoice' || lookup.body.kind !== 'speech') throw new Error('AI Pilot voice must resolve authorized speech models');
  if (scenario.expected) {
    if (calls.length !== 2 || generated?.name !== 'designCharacterVoice' || generated.body.model_key !== scenario.expected || generated.body.language !== scenario.language || generated.body.character_id !== character.id || generated.body.preview_text !== (scenario.language === 'fr' ? 'French reference' : 'English reference') || alerts.length || previews.at(-1)?.[0]?.audio_url !== 'https://example.invalid/sample.wav') throw new Error('AI Pilot voice generation contract failed: ' + scenario.language);
  } else if (calls.length !== 1 || !alerts.length) throw new Error('AI Pilot voice must stop when no authorized speech model is available');
  if (busy.join(',') !== 'true,false') throw new Error('AI Pilot voice busy state not released');
}
console.log('AI Pilot admin voice routing behavior passed.');

// Execute the actual new-pilot mutation against a mocked database boundary.
const pilotCreationSource = read('src/components/admin/AdminAIPilots.jsx');
const pilotSeedMatch = pilotCreationSource.match(/^const emptyPilot = (.*);$/m);
const pilotCreateMatch = pilotCreationSource.match(/  const createPilot = useMutation\(\{\n    mutationFn: (async \(\) => \{[\s\S]*?\n    \}),\n    onSuccess:/);
if (!pilotSeedMatch || !pilotCreateMatch) throw new Error('AI Pilot creation handler missing');
const createPilotSeed = new Function('return (' + pilotSeedMatch[1] + ');')();
const pilotCreationCalls = [];
const createPilotMutation = new Function('emptyPilot', 'supabase', 'return (' + pilotCreateMatch[1] + ');')(createPilotSeed, {
  from: table => ({ insert: payload => ({
    select: () => ({ single: async () => {
      pilotCreationCalls.push({ table, payload });
      if (table === 'ai_pilots' && payload.asset_subcategory_id !== null) return { error: new Error('Private pilot must have a null subcategory') };
      return { data: { id: table === 'ai_pilots' ? 'test-pilot' : 'test-version', ...payload } };
    } }),
  }) }),
});
const createdPilot = await createPilotMutation();
if (pilotCreationCalls.length !== 2 || pilotCreationCalls[0].table !== 'ai_pilots' || pilotCreationCalls[0].payload.distribution_mode !== 'private' || pilotCreationCalls[0].payload.asset_subcategory_id !== null || pilotCreationCalls[1].table !== 'ai_pilot_versions' || pilotCreationCalls[1].payload.ai_pilot_id !== createdPilot.pilot.id || pilotCreationCalls[1].payload.version_number !== 1 || createdPilot.version.id !== 'test-version') throw new Error('New AI Pilot creation behavior failed');
console.log('AI Pilot creation with nullable subcategory passed.');


const fotoPlayWorkspace = read('src/components/studio/AuthorProductionWorkspacePage.jsx');
for (const marker of [
  "mediaType=\"audio\"",
  "voice_sample_url",
  "voice_sample_text_fr",
  "voice_sample_url_fr",
  "model_key: 'qwen/qwen3-tts'",
  "voice_mode = 'voice_clone'",
  "reference_audio",
  "reference_text",
  "generateDialogueAudio",
  "AI Pilot voice connection is preserved",
]) requireMarker('FotoPlay character voice cloning', fotoPlayWorkspace, marker);
const speechCloneEndpoint = read('supabase/functions/generateSpeech/index.ts');
for (const marker of [
  "if (props.mode) input.mode = body.voice_mode",
  "if (props.reference_audio && body.reference_audio)",
  "if (props.reference_text && body.reference_text)",
  "if (body.character_id && !body.reference_audio)",
  "body.model_key = 'qwen/qwen3-tts'",
]) requireMarker('Qwen voice clone endpoint', speechCloneEndpoint, marker);
forbidMarker('Speech endpoint provider routing', speechCloneEndpoint, 'api.elevenlabs.io');

const modelControlRuntime = read('supabase/functions/_shared/modelControlRuntime.ts');
for (const marker of [
  "const requestedVersion = String(body.version || '')",
  "requestedVersion.startsWith(`${model.model_key}:`)",
  "const useVersionRoute = !useNamedRoute && Boolean(versionId)",
  "payload.version = versionId",
  "https://api.replicate.com/v1/predictions",
]) requireMarker('Replicate version-based model routing', modelControlRuntime, marker);

for (const marker of [
  "useState('Hello. It is a pleasure to meet you.",
  "voice_creator.reference_sample.fr",
  "voice_creator.reference_sample.en",
  "voice_creator.insert_suggested_text",
  "current === currentSuggestion ? nextSuggestion : current",
]) requireMarker('Voice Creator suggested reference dialogue', voiceCreator, marker);
const activeRoots = ['src', 'supabase/functions'];
const activeExtensions = new Set(['.js', '.jsx', '.ts', '.tsx', '.json']);
const forbiddenBase44Endpoints = ['base44.app', 'base44.com', 'api.base44', 'base44cdn'];
const visit = (directoryUrl) => {
  for (const entry of readdirSync(directoryUrl, { withFileTypes: true })) {
    const entryUrl = new URL(entry.isDirectory() ? `${entry.name}/` : entry.name, directoryUrl);
    if (entry.isDirectory()) visit(entryUrl);
    else if (activeExtensions.has(extname(entry.name))) {
      const content = readFileSync(entryUrl, 'utf8');
      for (const endpoint of forbiddenBase44Endpoints) forbidMarker(`Active source ${entryUrl.pathname}`, content, endpoint);
    }
  }
};
for (const directory of activeRoots) visit(new URL(`${directory}/`, root));

for (const slug of ["generateDubbing","designCharacterVoice","agent-conversations","checkStoryBlockPlan","generate-image","generate-speech","generateBlockVideos","generateCharacterSheet","generatePitchSpeech","generateSpeech","generateStoryBlock","generateVideo","invoke-llm","mixAudioVideo","proposeStoryArc","regenerateNarration","regenerateSegment","replicateGenerate","replicateWebhook","transcribe-audio"]) { requireMarker('Owner model control '+slug,read('supabase/functions/'+slug+'/index.ts'),"installModelControl('"+slug+"')"); }
const modelPolicy=read('supabase/functions/_shared/modelControlPolicy.ts');
requireMarker('Blocked model policy',modelPolicy,"BLOCKED_MODEL='bytedance/seedream-4.5'");
requireMarker('No automatic replacement',read('supabase/functions/_shared/modelControlRuntime.ts'),'if(context.failed)');
requireMarker('Chosen model validation',read('supabase/functions/_shared/modelControlRuntime.ts'),'validateChoice(choice,model)');
// Actor costume templates: shared slots and admin-only upload interface.
const costume = read('src/components/ActorCostumeTemplates.jsx');
for (const marker of ["key: 'male'", "key: 'female'", "key: 'neutral'", "from('actor_costume_templates')", "Core.UploadFile", "if (!admin", "useStudioTranslation", "disabled={!url"]) requireMarker('Actor costume templates', costume, marker);
const actorEditor = read('src/components/CharacterSheetEditor.jsx');
for (const marker of ["<CostumeWorkspace", "setSourceSheet(asset)", "DEFAULT_ACTOR_SHEET_PATH", "generateCharacterSheet", "SaveToVaultModal", "setCreationMode('actor')", "setCreationMode('costume')"]) requireMarker('Actor preserved workflow', actorEditor, marker);
forbidMarker('Actor independent mode', actorEditor, '<ActorCostumeTemplates');
const costumeWorkspace = read('src/components/CostumeWorkspace.jsx');
for (const marker of ["<ActorCostumeTemplates", "four full-body views", "replace_preset:true", "useAiModelOptions", "useAiPriceQuote", "model_key:effectiveModel", "assetCategory=\"costume\"", "SaveToVaultModal"]) requireMarker('Independent costume workflow', costumeWorkspace, marker);
requireMarker('Vault independent costume category', read('src/components/studio/SaveToVaultModal.jsx'), "asset_category: assetCategory");
requireMarker('Admin costume templates', read('src/pages/Admin.jsx'), '<ActorCostumeTemplates admin />');
const inventoryReview = read('src/components/admin/AdminOloInventory.jsx');
for (const marker of ["minmax(0,1.4fr)", "onClick={() => openEditor(asset)}", "Review asset", "Approve and publish", "status:'published'", "!editingAsset.rights_confirmed"]) requireMarker('Accessible asset review', inventoryReview, marker);
const publicationForm = read('src/components/studio/SaveToVaultModal.jsx');
for (const marker of ["submit_vault_asset_to_shop_complete", "p_subcategory_id:subcategory", "p_creator_name:creatorName", "p_tags:", "p_preview_ids:previewIds", "p_language:listingLanguage", "p_expected_credits:selectedPrice?.credits"]) requireMarker('Complete creator publication form', publicationForm, marker);
for (const marker of ["shop.publishnow","publicationStatus","duplicate_asset"]) requireMarker('Direct asset publication', publicationForm, marker);
for (const marker of ["asset_shop_report","sendReport"]) requireMarker('Asset reporting', read('src/pages/AssetDetail.jsx'), marker);
requireMarker('Admin report handling', inventoryReview, "resolveReport");
for(const marker of ["<AccessoryWorkspace","setCreationMode('accessory')","accessoryRefs"]) requireMarker('Independent accessory mode',actorEditor,marker);
for(const marker of ["actor_accessory_templates","selectedZone","Core.UploadFile","if (!admin"]) requireMarker('Accessory template slots',read('src/components/ActorAccessoryTemplates.jsx'),marker);
for(const marker of ["useAiModelOptions","useAiPriceQuote","replace_preset:true","assetCategory=\"accessories\"","<ActorAccessoryTemplates"]) requireMarker('Accessory generation and vault',read('src/components/AccessoryWorkspace.jsx'),marker);
requireMarker('Admin accessory templates',read('src/pages/Admin.jsx'),'<ActorAccessoryTemplates admin />');
const accessorySlotsSource = read('src/components/ActorAccessoryTemplates.jsx');
for (const marker of ["NEUTRAL_ONLY = new Set(['neck', 'arms', 'waist', 'legs'])", "accessorySlotsForZone(selectedZone)", "slots.map", "actor.accessory.feet.flat", "actor.accessory.feet.mid", "actor.accessory.feet.high"]) requireMarker('Zone-specific accessory slots', accessorySlotsSource, marker);
for(const marker of ["IMAGE 1 IS THE EXACT OUTPUT COMPOSITION", "Every source view must appear exactly once", "use empty matching background above and below", "Additional images are accessory design references only"]) requireMarker('Accessory layout preservation',read('src/components/AccessoryWorkspace.jsx'),marker);
const accessoryCanvasSource=read('src/lib/accessoryCanvas.mjs');
for(const marker of ["fitAccessoryCanvas","accessoryCropRect"]) requireMarker('Accessory canvas geometry',accessoryCanvasSource,marker);
for(const marker of ["prepareAccessoryBase(base.url,ratio)","reference_sheet_url:prepared.url","cropAccessoryResult(data.file_url,prepared.layout)","saveToVault:false"]) requireMarker('Accessory canvas pipeline',read('src/components/AccessoryWorkspace.jsx'),marker);
for(const marker of ["useAssetPublicationTaxonomy","initialSubcategoryId","colorScheme"]) requireMarker('Live publication taxonomy',publicationForm,marker);
for(const marker of ["useAssetPublicationTaxonomy","accessoryTypes.map","initialSubcategoryId={type}"]) requireMarker('Live accessory taxonomy',read('src/components/AccessoryWorkspace.jsx'),marker);
if (failures.length > 0) {
  console.error('Build blocked: Studio tool contracts failed:');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log('Studio tool contract check passed.');
