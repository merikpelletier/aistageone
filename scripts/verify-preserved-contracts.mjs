import { readFileSync } from 'node:fs';

const homepagePath = new URL('../src/pages/Index.jsx', import.meta.url);
const homepage = readFileSync(homepagePath, 'utf8');

const requiredHomepageMarkers = [
  ['desktop 9:16 masonry', 'function DesktopMasonry'],
  ['9:16 media ratio', 'aspect-[9/16]'],
  ['real-content priority', 'data-real-tile'],
  ['administrable filler tiles', 'home-filler'],
  ['HomeFiller data source', 'HomeFiller'],
  ['mobile layout preservation', 'lg:hidden'],
  ['desktop-only masonry', 'hidden lg:block'],
];

const missing = requiredHomepageMarkers
  .filter(([, marker]) => !homepage.includes(marker))
  .map(([label]) => label);

if (missing.length > 0) {
  console.error('Build blocked: the validated AISTAGE.ONE homepage contract is missing:');
  for (const label of missing) console.error(`- ${label}`);
  console.error('Restore the validated homepage or document and approve a replacement before deploying.');
  process.exit(1);
}

console.log('Preserved-contract check passed: validated homepage is present.');

const marketing = readFileSync(new URL('../src/components/admin/AdminMarketing.jsx', import.meta.url), 'utf8');
const admin = readFileSync(new URL('../src/pages/Admin.jsx', import.meta.url), 'utf8');
const marketingSchema = readFileSync(new URL('../supabase/migrations/20261127170122_admin_marketing_campaigns.sql', import.meta.url), 'utf8');
const marketingContracts = [
  [admin, "user?.role === 'admin'"],
  [admin, '<AdminMarketing />'],
  [marketing, "user?.role === 'admin'"],
  [marketing, "from('marketing_campaigns')"],
  [marketing, 'fetchTranslationDictionary'],
  [marketing, "ends_on>=form.starts_on"],
  [marketingSchema, 'enable row level security'],
  [marketingSchema, 'revoke all on public.marketing_campaigns from public, anon, authenticated'],
  [marketingSchema, 'using ((select public.is_admin()))'],
  [marketingSchema, 'with check ((select public.is_admin()))'],
];
for (const [source, marker] of marketingContracts) {
  if (!source.includes(marker)) throw new Error('Marketing contract missing: ' + marker);
}
console.log('Admin Marketing contract check passed.');

const marketingLibrary = readFileSync(new URL('../src/components/admin/AdminMarketingLibrary.jsx', import.meta.url), 'utf8');
const marketingLibrarySchema = readFileSync(new URL('../supabase/migrations/20261127173643_admin_marketing_library.sql', import.meta.url), 'utf8');
for (const [source, marker] of [
  [admin, 'section="speakers"'], [admin, 'section="media"'],
  [marketingLibrary, "user?.role==='admin'"],
  [marketingLibrary, "readRows('marketing_spokespersons')"],
  [marketingLibrary, "readRows('marketing_media')"],
  [marketingLibrary, "from('vault_asset')"],
  [marketingLibrary, "from('marketing-private').upload"],
  [marketingLibrary, 'fetchTranslationDictionary'],
  [marketingLibrarySchema, 'alter table public.marketing_spokespersons enable row level security'],
  [marketingLibrarySchema, 'alter table public.marketing_media enable row level security'],
  [marketingLibrarySchema, "bucket_id='marketing-private' and (select public.is_admin())"],
]) if (!source.includes(marker)) throw new Error('Marketing library contract missing: ' + marker);
console.log('Marketing library contract check passed.');

if (/file\.size\s*(?:[<>]=?)\s*\d/.test(marketingLibrary)) throw new Error('Marketing uploads must not have an artificial file size cap');
const marketingUnlimited = readFileSync(new URL('../supabase/migrations/20261127174034_remove_marketing_upload_size_limit.sql', import.meta.url), 'utf8');
if (!marketingUnlimited.includes("file_size_limit = null where id = 'marketing-private'")) throw new Error('Marketing bucket must inherit infrastructure limits');

const centralUpload = readFileSync(new URL('../src/api/base44Client.js', import.meta.url), 'utf8');
for (const [source, marker] of [
  [marketingLibrary, "if(form.media_type==='video')"],
  [marketingLibrary, 'base44.integrations.Core.UploadFile({file,saveToVault:true})'],
  [marketingLibrary, 'payload.vault_asset_id=asset.vault_asset_id'],
  [marketingLibrary, "url.origin+'/'+id+'/iframe'"],
  [centralUpload, 'uploadVideoToCloudflareStream(file, { dossierId })'],
]) if (!source.includes(marker)) throw new Error('Marketing Stream contract missing: ' + marker);
console.log('Marketing Stream routing contract check passed.');

for (const source of [marketing, marketingLibrary]) {
  for (const tag of source.matchAll(/<select\b[^>]*>/g)) {
    if (!tag[0].includes('colorScheme:"dark"')) throw new Error('Marketing select requires dark native menu contrast');
  }
  for (const tag of source.matchAll(/<option\b[^>]*>/g)) {
    if (!tag[0].includes('color:"#fff",backgroundColor:"#171717"')) throw new Error('Marketing option requires readable contrast');
  }
}

const analytics = readFileSync(new URL('../src/components/admin/AdminAnalytics.jsx', import.meta.url), 'utf8');
const analyticsSchema = readFileSync(new URL('../supabase/migrations/20261127175516_admin_analytics_snapshot.sql', import.meta.url), 'utf8');
for (const [source, marker] of [
  [analytics, "queryKey:['admin-analytics-snapshot',range]"],
  [analytics, "supabase.rpc('admin_analytics_snapshot',{p_range:range})"],
  [analytics, "Traffic data unavailable"],
  [analyticsSchema, "if not public.is_admin()"],
  [analyticsSchema, "revoke all on function public.admin_analytics_snapshot(text) from public,anon"],
  [analyticsSchema, "aistage_publication_date between s and e"],
]) if (!source.includes(marker)) throw new Error('Analytics contract missing: ' + marker);
console.log('Live Analytics contract check passed.');

const trafficSchema=readFileSync(new URL('../supabase/migrations/20261127175900_analytics_navigation_and_conversion.sql',import.meta.url),'utf8');
const navigationTracker=readFileSync(new URL('../src/lib/NavigationTracker.jsx',import.meta.url),'utf8');
const landing=readFileSync(new URL('../src/pages/PrelaunchLanding.jsx',import.meta.url),'utf8');
for(const [source,marker] of [
 [trafficSchema,'on conflict(id) do nothing'],
 [trafficSchema,'alter table public.analytics_navigation_event enable row level security'],
 [trafficSchema,'if not public.is_admin()'],
 [trafficSchema,'revoke all on public.analytics_navigation_event from public,anon,authenticated'],
 [navigationTracker,'navigator.globalPrivacyControl'],
 [navigationTracker,"recordNavigationEvent('page_view',location.pathname)"],
 [landing,"recordNavigationEvent('waitlist_success')"],
 [landing,"recordNavigationEvent('team_success')"],
 [analytics,"supabase.rpc('admin_traffic_snapshot',{p_range:range})"],
]) if(!source.includes(marker)) throw new Error('Traffic analytics contract missing: '+marker);
console.log('Traffic analytics contract check passed.');

const analyticsMenu = analytics.match(/<div className="([^"]+)" data-analytics-section-menu>/);
if (!analyticsMenu || !analyticsMenu[1].split(' ').includes('flex-wrap') || analyticsMenu[1].includes('overflow-x-auto')) throw new Error('Analytics tabs must wrap instead of clipping horizontally');
if (!analytics.includes("['ai','AI Usage']") || !analytics.includes("['commerce','Shop / 3D']")) throw new Error('Analytics final tabs must remain accessible');

const aiAnalyticsSchema=readFileSync(new URL('../supabase/migrations/20261127180952_analytics_ai_provider_observations.sql',import.meta.url),'utf8');
for(const [source,marker] of [[analytics,"supabase.rpc('admin_ai_analytics_snapshot',{p_range:range})"],[analytics,"ai?.recorded_cost_cad"],[analytics,"ai?.succeeded"],[aiAnalyticsSchema,"from public.ai_model_call"],[aiAnalyticsSchema,"select sum(cost_cad)"],[aiAnalyticsSchema,"if not public.is_admin()"]])if(!source.includes(marker))throw new Error('AI analytics source contract missing: '+marker);
console.log('AI analytics source contract check passed.');

const reconcileSource=readFileSync(new URL('../supabase/functions/analytics-replicate-reconcile/index.ts',import.meta.url),'utf8');
for(const [source,marker] of [[analytics,"supabase.functions.invoke('analytics-replicate-reconcile'"],[reconcileSource,"data.user?.app_metadata?.role!=='admin'"],[reconcileSource,"method:'GET'"],[reconcileSource,"analytics_ai_prediction_observation"],[reconcileSource,"analytics_pending_predictions"]])if(!source.includes(marker))throw new Error('AI reconciliation contract missing: '+marker);

const analyticsCostSchema=readFileSync(new URL('../supabase/migrations/20261127182155_analytics_partial_provider_costs.sql',import.meta.url),'utf8');
for(const [source,marker] of [[analytics,"supabase.rpc('admin_ai_cost_estimates',{p_range:range})"],[analytics,"data-analytics-cost-report"],[analytics,"cost?.estimated_usd"],[analytics,"min-w-0 max-w-full w-full"],[analyticsCostSchema,"if not public.is_admin()"],[analyticsCostSchema,"sum(estimated_usd)"]])if(!source.includes(marker))throw new Error('Analytics cost contract missing: '+marker);

for(const marker of ['data-analytics-model-ledger','overflow-x-auto','table-fixed','r.calls,r.succeeded,r.failed,r.unresolved,r.canceled,cost?.priced_calls','usd(cost?.estimated_usd)'])if(!analytics.includes(marker))throw new Error('Compact AI ledger contract missing: '+marker);

const marketingSocial=readFileSync(new URL('../src/components/admin/AdminMarketingSocialAccounts.jsx',import.meta.url),'utf8');
const marketingSocialSchema=readFileSync(new URL('../supabase/migrations/20261127194753_marketing_social_secure_config.sql',import.meta.url),'utf8');
for(const [source,marker] of [[marketingSocial,"marketing_social_save_config"],[marketingSocial,"marketing_social_list_config"],[marketingSocial,'type="password"'],[marketingSocialSchema,'vault.create_secret'],[marketingSocialSchema,'if not public.is_admin()'],[marketingSocialSchema,'revoke all on public.marketing_social_config']])if(!source.includes(marker))throw new Error('Marketing social security contract missing: '+marker);

const socialOAuth=readFileSync(new URL('../supabase/functions/marketing-social-oauth/index.ts',import.meta.url),'utf8');
for(const [source,marker] of [[marketingSocial,"marketing-social-oauth"],[marketingSocial,"e.source!==popup.current"],[socialOAuth,"auth.user?.app_metadata?.role!=='admin'"],[socialOAuth,"code_challenge_method='S256'"],[socialOAuth,".eq('admin_id',auth.user.id)"],[socialOAuth,"marketing_oauth_store"],[socialOAuth,"marketing_oauth_delete"]])if(!source.includes(marker))throw new Error('Marketing OAuth contract missing: '+marker);

const publishingStudio=readFileSync(new URL('../src/components/admin/AdminMarketingPublishingStudio.jsx',import.meta.url),'utf8');
const publishingSchema=readFileSync(new URL('../supabase/migrations/20261127215951_marketing_publishing_drafts.sql',import.meta.url),'utf8');
for(const [source,marker] of [[publishingStudio,'data-marketing-publishing-studio'],[publishingStudio,"url.searchParams.set('utm_source'"],[publishingStudio,'a.authorized&&!a.archived'],[publishingSchema,'enable row level security'],[publishingSchema,'public.is_admin()'],[publishingSchema,'invalid_media']])if(!source.includes(marker))throw new Error('Publishing Studio contract missing: '+marker);

const publishingCalendar=readFileSync(new URL('../src/components/admin/AdminMarketingPublishingCalendar.jsx',import.meta.url),'utf8');
const calendarSchema=readFileSync(new URL('../supabase/migrations/20261127220347_marketing_publication_calendar.sql',import.meta.url),'utf8');
for(const [source,marker] of [[publishingCalendar,'data-marketing-publishing-calendar'],[publishingCalendar,'Approve publication'],[publishingCalendar,".eq('updated_at',row.updated_at)"],[calendarSchema,'new.approved_at=null;new.approved_by=null'],[calendarSchema,'auth.uid()'],[publishingStudio,'planned_at,approved_at,approved_by']])if(!source.includes(marker))throw new Error('Publishing Calendar contract missing: '+marker);

const marketingDirector=readFileSync(new URL('../src/components/admin/AdminMarketingDirector.jsx',import.meta.url),'utf8');
const directorSchema=readFileSync(new URL('../supabase/migrations/20261127221431_marketing_director_atomic_plan.sql',import.meta.url),'utf8');
for(const [source,marker] of [[marketingDirector,"base44.functions.invoke('invoke-llm'"],[marketingDirector,".eq('public_promo_confirmed',true)"],[marketingDirector,".eq('authorized',true)"],[directorSchema,"public.is_admin()"],[directorSchema,"0,'draft'"],[directorSchema,"marketing_publication_drafts"]])if(!source.includes(marker))throw new Error('Marketing director contract missing: '+marker);

const directorSchedule=readFileSync(new URL('../supabase/migrations/20261127223302_marketing_director_autonomous_schedule.sql',import.meta.url),'utf8');
if(marketingDirector.includes('setCount')||marketingDirector.includes('raw.posts.length>count')||directorSchedule.includes('between 1 and 7')||directorSchedule.includes("interval '32 days'"))throw new Error('Arbitrary director quota reintroduced');
for(const marker of ['starts_on,ends_on','public.is_admin()'])if(!directorSchedule.includes(marker))throw new Error('Autonomous schedule contract missing: '+marker);

const marketingProduction=readFileSync(new URL('../src/lib/marketingProduction.js',import.meta.url),'utf8');
const marketingRenderer=readFileSync(new URL('../src/lib/marketingVideoRenderer.js',import.meta.url),'utf8');
for(const [source,marker] of [[marketingDirector,'produceMarketingDraft(draft'],[publishingStudio,'produceMarketingDraft(row'],[marketingProduction,"base44.functions.invoke('generateSpeech'"],[marketingProduction,"action:'options'"],[marketingProduction,".eq('authorized',true)"],[marketingProduction,".eq('updated_at',draft.updated_at)"],[marketingRenderer,'new MediaRecorder'],[marketingRenderer,'song.loop=true'],[marketingRenderer,'voice?.pause()'],[marketingRenderer,'s.el.play()']])if(!source.includes(marker))throw new Error('Marketing production contract missing: '+marker);

// Spokesperson assets remain scoped, multi-file and accessible beyond one page.
for(const marker of ["speaker={editing||savedSpeaker}","r.spokesperson_id===speaker.id",'type="file" multiple',"files.every(f=>f.type.startsWith(form.media_type+'/'))",'.range(vaultPage*100,vaultPage*100+99)',"offset+=data.length","['voice','audio','Reference']"])if(!marketingLibrary.includes(marker))throw new Error('Spokesperson media contract missing: '+marker);

for(const marker of ['data-speaker-create-assets','speakerAssetGroups.map','for(const item of pendingAssets)','spokesperson_id:saved.id',"['voice','audio','French voice','fr']","['voice','audio','English voice','en']"])if(!marketingLibrary.includes(marker))throw new Error('Spokesperson creation import missing: '+marker);

const standardPricing=readFileSync(new URL('../supabase/migrations/20261128180000_standard_asset_pricing.sql',import.meta.url),'utf8');
const inventoryPricing=readFileSync(new URL('../src/components/admin/AdminOloInventory.jsx',import.meta.url),'utf8');
for(const marker of ['check (credits > 0)','is_free_reference','is_digital_download','is_product_placement','Free creation tools are reserved for administrators','public.is_admin()','asset_standard_price_guard'])if(!standardPricing.includes(marker))throw new Error('Standard asset pricing contract missing: '+marker);
for(const marker of ['data-standard-asset-pricing','admin_set_asset_standard_price','disabled={lockedPrice !== null}','fetchTranslationDictionary'])if(!inventoryPricing.includes(marker))throw new Error('Asset pricing interface contract missing: '+marker);
console.log('Standard asset pricing contract passed.');

const knowledgeLibrary=readFileSync(new URL('../src/components/admin/AdminKnowledgeBase.jsx',import.meta.url),'utf8');
for(const marker of ['data-knowledge-families','data-knowledge-categories','useStudioTranslation','KnowledgeEntry.listAll','KnowledgeEntry.create','KnowledgeEntry.update','KnowledgeEntry.delete','familyOf(e)','if (searching)','aria-pressed','filterCategory']) if(!knowledgeLibrary.includes(marker)) throw new Error('Knowledge library contract missing: '+marker);
console.log('Knowledge library navigation contract passed.');

for(const marker of ['data-knowledge-family-editor','family: familyOf(entry)','editing.family === id','family: id','defaultFamilyOf(entry.category)']) if(!knowledgeLibrary.includes(marker)) throw new Error('Independent knowledge family contract missing: '+marker);

const universalAssistant=readFileSync(new URL('../src/components/studio/StudioAIAssistant.jsx',import.meta.url),'utf8');
const universalApp=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
const universalNav=readFileSync(new URL('../src/components/ConfigurableBottomNav.jsx',import.meta.url),'utf8');
const universalContext=readFileSync(new URL('../src/lib/AppContext.jsx',import.meta.url),'utf8');
const universalStudio=readFileSync(new URL('../src/pages/Studio.jsx',import.meta.url),'utf8');
for(const [source,marker] of [[universalAssistant,'assistantOpen: open'],[universalAssistant,'isAuthenticated'],[universalAssistant,'route_path'],[universalAssistant,"functions.invoke('studio-ai-assistant'"],[universalAssistant,'creator_journal_entry'],[universalApp,'<StudioAIAssistant />'],[universalNav,'data-platform-assistant-launcher'],[universalNav,'onClick={openAssistant}'],[universalContext,'openAssistant'],[universalStudio,'tool_key: toolKey']]) if(!source.includes(marker)) throw new Error('Universal assistant contract missing: '+marker);
if((universalApp.match(/<StudioAIAssistant\s*\/>/g)||[]).length!==1)throw new Error('Assistant must remain a single instance');
console.log('Universal assistant access and context contract passed.');

const actorBridge=readFileSync(new URL('../src/components/CharacterSheetEditor.jsx',import.meta.url),'utf8');
const costumeBridge=readFileSync(new URL('../src/components/CostumeWorkspace.jsx',import.meta.url),'utf8');
for(const [source,marker] of [[universalContext,'registerAssistantTool'],[universalContext,'target.snapshot.value !== expectedValue'],[universalContext,'target.snapshot.instance !== instance'],[universalAssistant,'data-assistant-transfer'],[universalAssistant,'confirmTransfer'],[actorBridge,"field: 'transformation_prompt'"],[actorBridge,'setPromptHistory(history => [...history, transformationPrompt])'],[costumeBridge,"field: 'costume_description'"],[costumeBridge,'preserve_base_views: true']]) if(!source.includes(marker)) throw new Error('Actor assistant bridge contract missing: '+marker);
console.log('Actor and Costume assistant bridge contract passed.');

const pageChapterEditor=readFileSync(new URL('../src/components/studio/AuthorProductionWorkspacePage.jsx',import.meta.url),'utf8');
for (const marker of ['data-scenorama-acts', 'setActiveChapterId(act.id)', 'FotoPlayAudioPanel boxes={boxes}', 'prepareScenoramaPublication(project, publication.chapter_ids)']) {
  if (!pageChapterEditor.includes(marker)) throw new Error('SCENORAMA editor missing ' + marker);
}
if (/addTextBoxesToFile|DialoguePointerPath|triangle_help|textMode=/.test(pageChapterEditor)) throw new Error('SCENORAMA must compose without balloons');
const chapterModelUrl=new URL('../src/components/studio/authorStoryModel.js',import.meta.url);
const chapterModel=await import(chapterModelUrl.href);
const createdChapter=chapterModel.newChapter(1,'manual',null);
if(createdChapter.number!==2 || createdChapter.segments.length!==9 || new Set(createdChapter.segments.map(s=>s.id)).size!==9 || createdChapter.segments.some(s=>s.status==='approved'))throw new Error('New chapter must have nine unique unapproved segments');
const acts = chapterModel.scenoramaActs();
if (acts.length !== 4 || acts.some((act,i) => act.number !== i+1 || act.segments.length !== 9) ||
    new Set(acts.flatMap(act => act.segments.map(segment => segment.id))).size !== 36) throw new Error('Expected four acts with 36 unique segments');
const firstAct = acts[0];
Object.assign(firstAct.segments[0], { text_boxes: [{text:'Hello', audio_url:'voice', pointer_path:[{x:5,y:6}]}], narration_url:'sound', webtoon:{cameraZoom:1.4}, comic_panels:[{image_url:'image'}] });
const originalAct = JSON.stringify(firstAct);
const expanded = chapterModel.scenoramaActs([firstAct]);
const legacy = [...acts, chapterModel.newChapter(4,'manual',null)];
const prepared = chapterModel.prepareScenoramaPublication({chapters:expanded}, [firstAct.id]);
const publishedSegment = prepared.chapters[0].segments[0];
if (expanded[0] !== firstAct || expanded.length !== 4 || chapterModel.scenoramaActs(legacy) !== legacy ||
    JSON.stringify(firstAct) !== originalAct || publishedSegment.webtoon.cameraZoom !== 1.4 ||
    publishedSegment.text_boxes[0].audio_url !== 'voice' || publishedSegment.narration_url !== 'sound' ||
    publishedSegment.comic_panels[0].image_url !== 'image' || prepared.chapters[1] !== expanded[1] ||
    prepared.chapters[0].segments.some(segment => segment.webtoon?.format !== 'scenorama')) throw new Error('SCENORAMA legacy data or publication regression');
console.log('SCENORAMA acts, legacy project and publication contracts passed.');
