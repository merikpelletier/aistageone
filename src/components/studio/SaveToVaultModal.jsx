import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useAssetPublicationTaxonomy, catalogLabel } from '@/hooks/useAssetPublicationTaxonomy';
import { base44, supabase } from '@/api/base44Client';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { getPlatformLanguage } from '@/lib/translationDictionary';
import { completeAssetDescriptions, translateAssetDescription, otherAssetLanguage } from '@/lib/assetDescriptions';
import { X, Folder, FolderPlus, Check, ExternalLink, Loader2, Volume2 } from 'lucide-react';

const FOLDER_COLORS = [
  { key: 'blue', dot: 'bg-blue-500', ring: 'ring-blue-500' },
  { key: 'red', dot: 'bg-red-500', ring: 'ring-red-500' },
  { key: 'orange', dot: 'bg-orange-500', ring: 'ring-orange-500' },
  { key: 'yellow', dot: 'bg-yellow-400', ring: 'ring-yellow-400' },
  { key: 'green', dot: 'bg-green-500', ring: 'ring-green-500' },
  { key: 'purple', dot: 'bg-purple-500', ring: 'ring-purple-500' },
  { key: 'pink', dot: 'bg-pink-500', ring: 'ring-pink-500' },
];

export default function SaveToVaultModal({ userEmail, imageUrl, mediaType = 'image', suggestedName, assetCategory = 'reference', initialSubcategoryId = '', onSaved, onClose }) {
  const t = useStudioTranslation();
  const [publish, setPublish] = useState(false);
  const taxonomy=useAssetPublicationTaxonomy(publish);
  const options=(taxonomy.data?.categories||[]).flatMap(c=>{const price=taxonomy.data?.prices.find(p=>p.category_id===c.id&&p.credits>0);return price?[{...c,credits:price.credits}]:[];});
  const [category, setCategory] = useState('');
  const subcategories=taxonomy.data?.subcategories||[];
  const [subcategory, setSubcategory] = useState('');
  const [creatorName, setCreatorName] = useState('');
  const [tags, setTags] = useState('');
  const [listingLanguage, setListingLanguage] = useState(() => getPlatformLanguage());
  const [previewChoices, setPreviewChoices] = useState([]);
  const [previewIds, setPreviewIds] = useState([]);
  const availableSubcategories = subcategories.filter(item => item.category_id === category);
  const [description, setDescription] = useState('');
  const [translatedDescription, setTranslatedDescription] = useState('');
  const [translationPrice, setTranslationPrice] = useState(null);
  useEffect(() => { if (!publish) return; let active=true; supabase.from('tool_pricing').select('token_cost').eq('tool_id','ai_text').eq('is_active',true).order('updated_date',{ascending:false}).limit(1).maybeSingle().then(({data,error})=>{if(active) setTranslationPrice(!error && data && Number.isFinite(Number(data.token_cost)) ? Number(data.token_cost) : null);}); return ()=>{active=false;}; },[publish]);
  const [rights, setRights] = useState(false);
  const [publishError, setPublishError] = useState('');
  const [savedAsset, setSavedAsset] = useState(null);
  const [submitted, setSubmitted] = useState(false);
  const [publicationStatus, setPublicationStatus] = useState('');
  const loadingOptions=taxonomy.isLoading;
  const taxonomyError=taxonomy.isError;
  useEffect(()=>{if(!publish||!taxonomy.isSuccess)return;const match=options.find(o=>o.id===category);if(!match){const preferred=options.find(o=>o.key===assetCategory);setCategory(preferred?.id||'');setSubcategory(subcategories.some(item=>item.id===initialSubcategoryId&&item.category_id===preferred?.id)?initialSubcategoryId:'');}else if(subcategory&&!availableSubcategories.some(item=>item.id===subcategory)){setSubcategory('');}},[publish,taxonomy.data,category,subcategory,assetCategory,initialSubcategoryId]);
  const selectedPrice = options.find(o => o.id === category);
  const language = getPlatformLanguage();
  useEffect(() => {
    if (!publish) return;
    let active = true;
    supabase.auth.getUser().then(async auth => {
      if (!active) return;
      if (auth.error || !auth.data?.user) throw new Error('categories');
      const uid = auth.data.user.id;
      const [profile, previews] = await Promise.all([
        supabase.from('member_profile').select('display_name').eq('auth_user_id',uid).limit(1).maybeSingle(),
        supabase.from('vault_asset').select('id,name,url').eq('created_by_id',uid).eq('media_type','image').eq('is_sample',false).order('created_date',{ascending:false}).limit(100)
      ]);
      if (!active) return;
      if (profile.data?.display_name) setCreatorName(current => current || profile.data.display_name);
      if (!previews.error) setPreviewChoices((previews.data || []).filter(item => item.url !== imageUrl));
    }).catch(() => { if(active) setPublishError(t('shop.publisherror','Unable to submit. Check your seller access and asset eligibility.')); });
    return () => { active = false; };
  }, [publish]);
  const [folders, setFolders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedFolderId, setSelectedFolderId] = useState(null); // null = Unfiled
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState('blue');
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const defaultName = mediaType === 'video' ? 'My video' : mediaType === 'audio' ? 'My audio' : 'My image';
  const [name, setName] = useState(suggestedName || defaultName);

  const loadFolders = async () => {
    const f = await base44.entities.VaultFolder.filter({ user_email: userEmail }, 'order', null).catch(() => []);
    setFolders(f);
    setLoading(false);
  };

  useEffect(() => { if (userEmail) loadFolders(); else setLoading(false); }, [userEmail]);

  const handleCreateFolder = async () => {
    if (!newName.trim()) return;
    setCreating(true);
    const created = await base44.entities.VaultFolder.create({
      user_email: userEmail,
      name: newName.trim(),
      color: newColor,
      order: folders.length,
    }).catch(() => null);
    setCreating(false);
    if (created) {
      setFolders(prev => [...prev, created]);
      setSelectedFolderId(created.id);
      setNewName('');
      setShowCreate(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    const saved = savedAsset || await base44.entities.VaultAsset.create({
      user_email: userEmail,
      name: name.trim() || defaultName,
      url: imageUrl,
      media_type: mediaType,
      asset_category: assetCategory,
      folder_id: selectedFolderId || null,
    }).catch(() => null);
    if (!saved) {
      setSaving(false);
      if (publish) setPublishError(t('shop.publisherror','Unable to submit. Check your seller access and asset eligibility.'));
      return;
    }
    if (!publish) {
      setSaving(false);
      onSaved(saved);
      return;
    }
    setSavedAsset(saved);
    setPublishError('');
    try {
      if (!translatedDescription.trim() && translationPrice === null) throw new Error('translation_price_unavailable');
      const bilingual = await completeAssetDescriptions({description, original_language:listingLanguage, ['description_'+otherAssetLanguage(listingLanguage)]:translatedDescription}, (...args)=>translateAssetDescription(supabase,...args));
      setTranslatedDescription(bilingual['description_'+otherAssetLanguage(listingLanguage)]);
      const { data, error } = await supabase.rpc('submit_vault_asset_to_shop_complete', {
        p_vault_id:saved.id, p_category_id:category, p_subcategory_id:subcategory || null,
        p_title:name.trim(), p_description:description.trim(), p_language:listingLanguage,
        p_rights:rights, p_expected_credits:selectedPrice?.credits,
        p_creator_name:creatorName.trim(), p_tags:[...new Set(tags.split(/[,\n]/).map(tag=>tag.trim()).filter(Boolean))],
        p_preview_ids:previewIds, p_description_fr:bilingual.description_fr, p_description_en:bilingual.description_en
      });
      if(error || !data?.ok) throw error || new Error('publication');
      setPublicationStatus(data.status);
      setSubmitted(true);
    } catch(error) {
      const messages={seller_access_required:t('shop.access','Active seller access is required.'),duplicate_asset:t('shop.duplicate','This image is already listed in Assets Shop.'),invalid_listing_details:t('shop.invaliddetails','Complete the required details. Use 1–30 keywords, up to 80 characters each.'),subcategory_required:t('shop.invalidsubcategory','Select a valid subcategory.'),invalid_subcategory:t('shop.invalidsubcategory','Select a valid subcategory.'),preview_asset_ineligible:t('shop.invalidpreview','One or more images are not eligible for sale.'),vault_asset_ineligible:t('shop.invalidpreview','One or more images are not eligible for sale.'),price_changed:t('shop.pricechanged','The price changed. Reopen the form to review the current price.')};
      setPublishError(messages[error?.message] || t('shop.publisherror','Unable to submit. Check your seller access and asset eligibility.'));
    } finally { setSaving(false); }
  };

  const folderButtonClass = (selected) => (
    `w-full min-h-[42px] flex items-center gap-3 px-3 py-2 border text-left transition-colors ${
      selected
        ? 'bg-[rgba(35,199,190,.08)] border-[var(--studio-accent)]'
        : 'bg-[rgba(255,255,255,.03)] border-[var(--studio-border)] hover:bg-[rgba(255,255,255,.06)] hover:border-[var(--studio-border-strong)]'
    }`
  );

  const modal = (
    <div className="fixed inset-0 z-[99999] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 text-[var(--studio-text)]">
      <div className="studio-panel w-full max-w-4xl max-h-[calc(100dvh-24px)] sm:max-h-[calc(100dvh-48px)] overflow-hidden flex flex-col shadow-[0_24px_80px_rgba(0,0,0,.55)]">
        {/* Header */}
        <div className="studio-tool-header flex-shrink-0">
          <div className="min-w-0">
            <div className="studio-tool-eyebrow mb-1">Vault</div>
            <h3 className="studio-tool-title uppercase tracking-[0.08em]">Save to Vault</h3>
          </div>
          <button onClick={onClose} className="studio-icon-button flex-shrink-0" aria-label="Close Save to Vault">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5">
          <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_320px] md:items-start">
            {/* Preview */}
            <section className="min-w-0 space-y-2">
              <p className="studio-tool-eyebrow">Preview</p>
              <div className="studio-panel-secondary relative overflow-hidden min-h-[220px] flex items-center justify-center bg-black/25">
                {mediaType === 'video' ? (
                  <video src={imageUrl} controls className="w-full max-h-[58vh] object-contain bg-black" />
                ) : mediaType === 'audio' ? (
                  <div className="w-full min-h-[260px] flex flex-col items-center justify-center gap-4 p-6 bg-black/20">
                    <div className="w-14 h-14 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-3)] flex items-center justify-center">
                      <Volume2 size={26} className="text-[var(--studio-accent)]" />
                    </div>
                    <audio src={imageUrl} controls className="w-full max-w-sm" />
                  </div>
                ) : (
                  <img src={imageUrl} alt="Generated result" className="w-full max-h-[58vh] object-contain bg-black" />
                )}
                <a
                  href={imageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="absolute top-3 right-3 studio-button studio-button-secondary !min-h-0 h-8 !px-3 text-[11px]"
                >
                  <ExternalLink size={13} /> Open full
                </a>
              </div>
            </section>

            {/* Details */}
            <section className="min-w-0 space-y-5">
              <div className="space-y-2">
                <label htmlFor="vault-asset-name" className="studio-tool-eyebrow block">Name</label>
                <input
                  id="vault-asset-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Name this file…"
                  className="studio-input w-full h-[var(--studio-control-height)] px-3 text-sm font-semibold placeholder:text-[var(--studio-text-faint)]"
                />
              </div>

              {mediaType === 'image' && (
                <div className="studio-panel-secondary p-3 space-y-3">
                  <label className="flex items-center gap-2 text-sm font-semibold">
                    <input type="checkbox" checked={publish} disabled={saving || submitted} onChange={e => {setPublish(e.target.checked);setPublishError('');}} />
                    {t('shop.publish','Publish to Assets Shop')}
                  </label>
                  {publish && !submitted && <>
                    <label className="block text-xs">{t('shop.category','Category')}</label>
                    <select style={{colorScheme:"dark",backgroundColor:"#15181c",color:"#f4f4f5"}} className="studio-input w-full p-2" value={category} disabled={loadingOptions || taxonomyError || saving} onChange={e=>{setCategory(e.target.value);setSubcategory('');}}>
                      <option style={{backgroundColor:"#15181c",color:"#f4f4f5"}} value="">{loadingOptions ? '…' : '—'}</option>
                      {options.map(o=><option style={{backgroundColor:"#15181c",color:"#f4f4f5"}} key={o.id} value={o.id}>{catalogLabel(o,language)} — {o.credits} {t('shop.credit','credits')}</option>)}
                    </select>
                    {availableSubcategories.length > 0 && <label className="block text-xs">{t('shop.subcategory','Subcategory')}
                      <select style={{colorScheme:"dark",backgroundColor:"#15181c",color:"#f4f4f5"}} className="studio-input mt-1 w-full p-2" value={subcategory} disabled={saving} onChange={e=>setSubcategory(e.target.value)}>
                        <option style={{backgroundColor:"#15181c",color:"#f4f4f5"}} value="">{t('shop.selectsubcategory','Choose a subcategory')}</option>
                        {availableSubcategories.map(item=><option style={{backgroundColor:"#15181c",color:"#f4f4f5"}} key={item.id} value={item.id}>{catalogLabel(item,language)}</option>)}
                      </select></label>}
                    <label className="block text-xs">{t('shop.creatorname','Public creator name')}<input className="studio-input mt-1 w-full p-2" value={creatorName} maxLength={200} disabled={saving} onChange={e=>setCreatorName(e.target.value)} /></label>
                    <label className="block text-xs">{t('shop.original_language','Original language')}<select style={{colorScheme:"dark",backgroundColor:"#15181c",color:"#f4f4f5"}} className="studio-input mt-1 w-full p-2" value={listingLanguage} disabled={saving} onChange={e=>{setListingLanguage(e.target.value);setTranslatedDescription('');}}><option style={{backgroundColor:"#15181c",color:"#f4f4f5"}} value="fr">{t('French','French')}</option><option style={{backgroundColor:"#15181c",color:"#f4f4f5"}} value="en">{t('English','English')}</option></select></label>
                    <label className="block text-xs">{t('shop.description','Description')}</label>
                    <textarea className="studio-input w-full p-2" value={description} maxLength={10000} disabled={saving} onChange={e=>{setDescription(e.target.value);setTranslatedDescription('');}} />
                    <label className="block text-xs">{t('shop.description_'+otherAssetLanguage(listingLanguage), otherAssetLanguage(listingLanguage)==='fr'?'Description française':'English description')}</label>
                    <textarea className="studio-input w-full p-2" value={translatedDescription} maxLength={10000} disabled={saving} onChange={e=>setTranslatedDescription(e.target.value)} />
                    <p className="text-xs opacity-75">{t('shop.translation_note','Missing translations are generated when publishing. You can also enter both versions manually.')} {!translatedDescription.trim() && (translationPrice===null?'':`${translationPrice} ${t('shop.credit','credits')}`)}</p>
                    <label className="block text-xs">{t('shop.tags','Keywords (comma separated)')}<textarea className="studio-input mt-1 w-full p-2" rows={2} value={tags} maxLength={1200} disabled={saving} onChange={e=>setTags(e.target.value)}/></label>
                    <div className="text-xs">{t('shop.standardprice','Fixed category price')}: <strong>{selectedPrice ? selectedPrice.credits+' '+t('shop.credit','credits') : '—'}</strong></div>
                    <div className="space-y-2 text-xs"><p>{t('shop.additionalpreviews','Additional previews from Vault (optional, up to 8)')}</p>
                      <div className="grid max-h-48 grid-cols-3 gap-2 overflow-y-auto">{previewChoices.map(item=><button key={item.id} type="button" disabled={saving || (!previewIds.includes(item.id) && previewIds.length>=8)} aria-pressed={previewIds.includes(item.id)} title={item.name} className={'relative aspect-square overflow-hidden rounded border '+(previewIds.includes(item.id)?'border-cyan-300 ring-1 ring-cyan-300':'border-white/15')} onClick={()=>setPreviewIds(current=>current.includes(item.id)?current.filter(id=>id!==item.id):[...current,item.id])}><img src={item.url} alt={item.name || ''} className="h-full w-full object-contain"/>{previewIds.includes(item.id)&&<Check className="absolute right-1 top-1 bg-black text-cyan-300" size={16}/>}</button>)}</div>
                    </div>
                    <label className="flex items-start gap-2 text-xs">
                      <input type="checkbox" checked={rights} disabled={saving} onChange={e=>setRights(e.target.checked)} />
                      {t('shop.rights','I hold the rights required to sell this asset.')}
                    </label>
                  </>}
                  {publish && taxonomyError && <p role="alert" className="text-red-400 text-sm">{t('shop.publisherror','Unable to submit. Check your seller access and asset eligibility.')}</p>}
                  {publishError && <p role="alert" className="text-red-400 text-sm">{publishError}</p>}
                  {submitted && <p role="status" className="text-sm text-[var(--studio-accent)]">{publicationStatus==='published' ? t('shop.published','Published in Assets Shop. Your Vault asset is preserved.') : t('shop.alreadyreview','This listing already exists and was not republished.')}</p>}
                </div>
              )}
              {/* Folder picker */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <p className="studio-tool-eyebrow">Save to folder</p>
                  {!loading && (
                    <button
                      onClick={() => setShowCreate(s => !s)}
                      className="text-[11px] font-bold text-[var(--studio-accent)] hover:text-[var(--studio-accent-hover)] transition-colors"
                    >
                      {showCreate ? 'Cancel' : '+ New folder'}
                    </button>
                  )}
                </div>

                {loading ? (
                  <div className="studio-panel-secondary h-[84px] flex items-center justify-center">
                    <Loader2 size={18} className="animate-spin text-[var(--studio-accent)]" />
                  </div>
                ) : (
                  <div className="studio-panel-secondary overflow-hidden">
                    <div className="max-h-[220px] overflow-y-auto p-2 space-y-1.5">
                      <button
                        onClick={() => setSelectedFolderId(null)}
                        className={folderButtonClass(selectedFolderId === null)}
                      >
                        <Folder size={16} className={selectedFolderId === null ? 'text-[var(--studio-accent)]' : 'text-[var(--studio-text-muted)]'} />
                        <span className="text-sm font-semibold flex-1 truncate">Unfiled</span>
                        {selectedFolderId === null && <Check size={16} className="text-[var(--studio-accent)]" />}
                      </button>

                      {folders.map(f => {
                        const color = FOLDER_COLORS.find(c => c.key === f.color) || FOLDER_COLORS[0];
                        const selected = selectedFolderId === f.id;
                        return (
                          <button
                            key={f.id}
                            onClick={() => setSelectedFolderId(f.id)}
                            className={folderButtonClass(selected)}
                          >
                            <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${color.dot}`} />
                            <span className="text-sm font-semibold flex-1 truncate">{f.name}</span>
                            {selected && <Check size={16} className="text-[var(--studio-accent)]" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {showCreate && (
                  <div className="studio-panel-secondary p-3 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-bold text-[var(--studio-text-muted)]">
                      <FolderPlus size={15} className="text-[var(--studio-accent)]" />
                      Create new folder
                    </div>
                    <input
                      value={newName}
                      onChange={e => setNewName(e.target.value)}
                      placeholder="Folder name…"
                      className="studio-input w-full h-[var(--studio-control-height)] px-3 text-sm placeholder:text-[var(--studio-text-faint)]"
                    />
                    <div className="flex flex-wrap gap-2" aria-label="Folder color">
                      {FOLDER_COLORS.map(c => (
                        <button
                          key={c.key}
                          onClick={() => setNewColor(c.key)}
                          className={`w-7 h-7 rounded-full ${c.dot} ${newColor === c.key ? `ring-2 ring-offset-2 ring-offset-[var(--studio-surface-2)] ${c.ring}` : 'opacity-70 hover:opacity-100'}`}
                          aria-label={`${c.key} folder color`}
                        />
                      ))}
                    </div>
                    <button
                      onClick={handleCreateFolder}
                      disabled={!newName.trim() || creating}
                      className="studio-button studio-button-secondary w-full"
                    >
                      {creating ? <Loader2 size={14} className="animate-spin" /> : <FolderPlus size={14} />}
                      {creating ? 'Creating…' : 'Create folder'}
                    </button>
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>

        {/* Footer */}
        <div className="flex-shrink-0 border-t border-[var(--studio-border)] bg-[var(--studio-surface)] px-4 sm:px-5 py-3 flex items-center justify-end">
          <button
            onClick={submitted ? () => onSaved(savedAsset) : handleSave}
            disabled={saving || (publish && !submitted && (!selectedPrice || !rights || !name.trim() || name.length > 200 || !creatorName.trim() || !description.trim() || (!translatedDescription.trim() && translationPrice===null) || !tags.trim() || (availableSubcategories.length > 0 && !subcategory) || loadingOptions))}
            className="studio-button studio-button-primary w-full sm:w-auto sm:min-w-[180px]"
          >
            {saving ? <Loader2 size={17} className="animate-spin" /> : <Check size={17} />}
            {saving ? 'Saving…' : submitted ? t('shop.done','Done') : publish ? t('shop.publishnow','Publish now') : 'Save to Vault'}
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
