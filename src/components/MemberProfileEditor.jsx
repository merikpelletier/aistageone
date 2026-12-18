import React, { useState, useEffect } from 'react';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { getPlatformLanguage } from '@/lib/translationDictionary';
import { otherLanguage, profileDraft, profileFields, translateProfile } from '@/lib/memberProfileTranslations';
import { base44, supabase } from '@/api/base44Client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { X, Plus, Trash2 } from 'lucide-react';
import { motion } from 'framer-motion';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

const MEMBER_TYPES = [
  ['creator', 'Creator'],
  ['author', 'Author / Writer'],
  ['producer', 'Producer'],
  ['brand', 'Brand'],
  ['talent', 'Talent / Performer'],
  ['media', 'Media'],
  ['sponsor', 'Sponsor'],
  ['merchant', 'Merchant'],
  ['social', 'Social member'],
];

const INTEREST_OPTIONS = [
  ['film', 'Film'],
  ['series', 'Series'],
  ['writing', 'Writing'],
  ['directing', 'Directing'],
  ['producing', 'Producing'],
  ['acting', 'Acting'],
  ['music', 'Music'],
  ['fashion', 'Fashion'],
  ['photography', 'Photography'],
  ['animation', 'Animation'],
  ['3d', '3D'],
  ['ai', 'AI'],
  ['vfx', 'VFX'],
  ['games', 'Games'],
  ['advertising', 'Advertising'],
  ['brands', 'Brands'],
  ['design', 'Design'],
  ['documentary', 'Documentary'],
  ['comedy', 'Comedy'],
  ['horror', 'Horror'],
  ['romance', 'Romance'],
  ['action', 'Action'],
  ['education', 'Education'],
];

export default function MemberProfileEditor({ profile, user, onClose }) {
  const t = useStudioTranslation();
  const [formData, setFormData] = useState({
    display_name: profile?.display_name || '',
    member_type: profile?.member_type || 'creator',
    location_label: profile?.location_label || '',
    interests: Array.isArray(profile?.interests) ? profile.interests : [],
    links: profile?.links || [],
    avatar_url: profile?.avatar_url || '',
    images: profile?.images || [],
    custom_banner_url: profile?.custom_banner_url || '',
    custom_banner_link: profile?.custom_banner_link || '',
  });
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    base44.auth.me().then(u => { if (u?.role === 'admin') setIsAdmin(true); }).catch(() => {});
  }, []);

  // Older profiles have no language tag. Let the author identify their text
  // instead of guessing from the interface language.
  const [draft, setDraft] = useState(() => profileDraft(profile, getPlatformLanguage() === 'fr' ? 'fr' : 'en'));
  const [assigned, setAssigned] = useState(() => Boolean(profile?.profile_translations || !(profile?.title || profile?.bio)));
  const [active, setActive] = useState(() => {
    const alternate = otherLanguage(draft.source);
    const hasTranslation = draft[alternate].bio || draft[alternate].title;
    return hasTranslation && getPlatformLanguage() === alternate ? alternate : draft.source;
  });
  const [translating, setTranslating] = useState(false);
  const [translationError, setTranslationError] = useState(false);
  const target = otherLanguage(active);
  const current = draft[active];

  function assignLanguage(language) {
    setDraft({ source: language, [language]: current, [otherLanguage(language)]: draft[target] });
    setActive(language);
    setAssigned(true);
  }

  function editField(field, value) {
    setDraft(prev => ({ ...prev, [active]: { ...prev[active], [field]: value } }));
    setTranslationError(false);
  }

  async function translate() {
    if (translating) return;
    const wouldReplace = ['title', 'bio'].some(key => current[key].trim() && draft[target][key].trim());
    if (wouldReplace && !window.confirm(t('profile.replaceTranslation', {
      fr: 'Remplacer le texte déjà saisi dans l’autre langue par la nouvelle traduction ?',
      en: 'Replace the text already entered in the other language with this translation?',
    }))) return;
    setTranslating(true);
    setTranslationError(false);
    try {
      setDraft(await translateProfile(supabase, draft, active));
      setActive(target);
    } catch {
      setTranslationError(true);
    } finally {
      setTranslating(false);
    }
  }

  const [uploading, setUploading] = useState(false);
  const queryClient = useQueryClient();

  const saveMutation = useMutation({
    mutationFn: async (data) => {
      const payload = {
        ...data,
        ...(assigned || draft[target].title || draft[target].bio ? profileFields(draft) : current),
        location_label: String(data.location_label || '').trim(),
        interests: Array.isArray(data.interests) ? data.interests : [],
      };
      if (profile?.id) {
        return base44.entities.MemberProfile.update(profile.id, payload);
      }
      return base44.entities.MemberProfile.create({ user_email: user.email, ...payload });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['desktopMemberProfile'] });
      queryClient.invalidateQueries({ queryKey: ['memberProfile'] });
      queryClient.invalidateQueries({ queryKey: ['memberProfiles'] });
      onClose();
    },
  });

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const result = await base44.integrations.Core.UploadFile({ file });
      setFormData(prev => ({ ...prev, avatar_url: result.file_url }));
    } catch {
      alert(t('Error uploading avatar','Error uploading avatar'));
    } finally {
      setUploading(false);
    }
  };

  const handleImagesUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    if (formData.images.length + files.length > 6) {
      alert(t('Maximum 6 images','Maximum 6 images'));
      return;
    }
    setUploading(true);
    try {
      const uploadedUrls = await Promise.all(files.map(file => base44.integrations.Core.UploadFile({ file }).then(res => res.file_url)));
      setFormData(prev => ({ ...prev, images: [...prev.images, ...uploadedUrls] }));
    } catch {
      alert(t('Error uploading images','Error uploading images'));
    } finally {
      setUploading(false);
    }
  };

  const toggleInterest = (value) => {
    setFormData(prev => ({
      ...prev,
      interests: prev.interests.includes(value)
        ? prev.interests.filter(item => item !== value)
        : [...prev.interests, value],
    }));
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="bg-white rounded-2xl w-full max-w-md max-h-[85vh] flex flex-col overflow-hidden mb-24">
        <div className="border-b border-gray-200 bg-white p-3 flex gap-2 flex-shrink-0 rounded-t-2xl">
          <button onClick={onClose} className="flex-1 bg-gray-200 text-black py-3 rounded hover:bg-gray-300 transition-colors font-light text-sm">{t("Cancel", "Cancel")}</button>
          <button onClick={() => saveMutation.mutate(formData)} disabled={saveMutation.isPending || translating || uploading} className="flex-1 bg-red-600 text-white py-3 rounded hover:bg-red-700 transition-colors disabled:opacity-50 font-semibold text-sm">
            {saveMutation.isPending ? t('Saving...','Saving...') : t('SAVE','SAVE')}
          </button>
        </div>

        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 flex-shrink-0">
          <h2 className="text-black text-lg font-semibold">{t("Edit Profile", "Edit Profile")}</h2>
          <button onClick={onClose} className="text-gray-500 hover:text-black transition-colors"><X size={20} /></button>
        </div>

        {saveMutation.isError && <p role="alert" className="px-4 py-2 text-sm text-red-700">
          {t('profile.saveFailed', { fr: 'Enregistrement impossible. Vos textes restent dans l’éditeur.', en: 'Save failed. Your text is still in the editor.' })}
        </p>}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
          <div>
            <label className="text-black font-semibold text-sm block mb-2">{t("Display Name", "Display Name")}</label>
            <Input placeholder={t("Your display name", "Your display name")} value={formData.display_name} onChange={(e) => setFormData(prev => ({ ...prev, display_name: e.target.value }))} className="bg-gray-50 border-2 border-gray-300 text-black text-base py-3" />
          </div>

          <div>
            <label className="text-black font-semibold text-sm block mb-2">{t("What best describes you?", "What best describes you?")}</label>
            <select value={formData.member_type} onChange={e => setFormData(prev => ({ ...prev, member_type: e.target.value }))} className="w-full bg-gray-50 border-2 border-gray-300 text-black text-base py-3 px-3">
              {MEMBER_TYPES.map(([value, label]) => <option key={value} value={value}>{t(label,label)}</option>)}
            </select>
            {formData.member_type === 'merchant' && <p className="text-xs text-gray-500 mt-1">{t("Merchant profiles can display Gift Shop products and visual promotions.", "Merchant profiles can display Gift Shop products and visual promotions.")}</p>}
          </div>

          <div>
            <label className="text-black font-semibold text-sm block mb-2">{t("Where are you based?", "Where are you based?")}</label>
            <Input placeholder={t("City, region or country", "City, region or country")} value={formData.location_label} onChange={(e) => setFormData(prev => ({ ...prev, location_label: e.target.value }))} className="bg-gray-50 border-2 border-gray-300 text-black text-base py-3" />
            <p className="text-xs text-gray-500 mt-1">{t("Used to help members find collaborators by location.", "Used to help members find collaborators by location.")}</p>
          </div>

          <div>
            <label className="text-black font-semibold text-sm block mb-2">{t("What are you interested in?", "What are you interested in?")}</label>
            <p className="text-xs text-gray-500 mb-2">{t("Choose all that apply. These interests can be combined in the Members search.", "Choose all that apply. These interests can be combined in the Members search.")}</p>
            <div className="flex flex-wrap gap-2">
              {INTEREST_OPTIONS.map(([value, label]) => {
                const selected = formData.interests.includes(value);
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => toggleInterest(value)}
                    className={`border px-2.5 py-1.5 text-xs font-medium transition-colors ${selected ? 'border-black bg-black text-white' : 'border-gray-300 bg-white text-black hover:border-black'}`}
                  >
                    {t(label,label)}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="text-black font-semibold text-sm block mb-3">{t("Avatar", "Avatar")}</label>
            {formData.avatar_url && <img src={formData.avatar_url} alt="avatar" className="w-20 h-20 rounded-full mb-3 object-cover border-2 border-gray-300" />}
            <label className="flex items-center justify-center border-2 border-dashed border-gray-300 rounded-lg p-6 cursor-pointer hover:bg-gray-50 transition-colors">
              <input type="file" accept="image/*" onChange={handleAvatarUpload} disabled={uploading} className="hidden" />
              <span className="text-black">{uploading ? t('Uploading...','Uploading...') : t('+ Upload Avatar','+ Upload Avatar')}</span>
            </label>
          </div>

          <fieldset disabled={translating || saveMutation.isPending} className="min-w-0 space-y-3 text-black">
            <legend className="mb-2 text-sm font-semibold">
              {assigned
                ? t('profile.textLanguage', { fr: 'Version du profil', en: 'Profile language' })
                : t('profile.originalLanguage', { fr: 'Dans quelle langue est le texte actuel ?', en: 'What language is the current text in?' })}
            </legend>
            <div className="flex gap-1 rounded-lg bg-gray-100 p-1">
              {['fr', 'en'].map(lang => (
                <button key={lang} type="button" aria-pressed={assigned && active === lang}
                  onClick={() => { if (!assigned) assignLanguage(lang); else setActive(lang); setTranslationError(false); }}
                  className={`flex-1 rounded-md py-2 text-sm font-semibold ${assigned && active === lang ? 'bg-black text-white' : 'bg-white text-black'}`}>
                  {lang === 'fr' ? 'Français' : 'English'}
                </button>
              ))}
            </div>
            <label className="block text-sm font-semibold">
              {t("Title/Role", { fr: 'Titre / Rôle', en: 'Title / Role' })}
              <Input lang={assigned ? active : undefined} placeholder={t("e.g., Designer, Photographer", "e.g., Designer, Photographer")}
                value={current.title} onChange={e => editField('title', e.target.value)}
                className="mt-2 bg-gray-50 border-2 border-gray-300 text-black text-base py-3 font-normal" />
            </label>
            <label className="block text-sm font-semibold">
              {t("Bio", { fr: 'Biographie', en: 'Bio' })}
              <Textarea lang={assigned ? active : undefined} placeholder={t("Tell us about yourself...", "Tell us about yourself...")}
                value={current.bio} onChange={e => editField('bio', e.target.value)}
                className="mt-2 bg-gray-50 border-2 border-gray-300 text-black text-base py-3 font-normal" rows={5} />
            </label>
            {assigned && <>
              <button type="button" onClick={translate} disabled={!current.title.trim() && !current.bio.trim()}
                className="w-full rounded border border-gray-400 py-2 text-sm font-semibold disabled:opacity-50">
                {translating ? t('profile.translating', { fr: 'Traduction en cours…', en: 'Translating…' })
                  : target === 'fr' ? t('profile.intoFrench', { fr: 'Traduire en français', en: 'Translate into French' })
                  : t('profile.intoEnglish', { fr: 'Traduire en anglais', en: 'Translate into English' })}
              </button>
              {!profile?.profile_translations && (profile?.title || profile?.bio) && (
                <button type="button" className="text-xs underline" onClick={() => { setActive(draft.source); setAssigned(false); }}>
                  {t('profile.changeSource', { fr: 'Corriger la langue du texte initial', en: 'Correct the original language' })}
                </button>
              )}
              <p className="text-xs text-gray-600">{t('profile.reviewTranslation', {
                fr: 'Vous pouvez modifier les deux versions avant de les enregistrer ensemble.',
                en: 'You can edit both versions before saving them together.',
              })}</p>
              {translationError && <p role="alert" className="text-sm text-red-700">{t('profile.translationFailed', {
                fr: 'La traduction a échoué. Les deux versions sont intactes.',
                en: 'Translation failed. Both versions are unchanged.',
              })}</p>}
            </>}
          </fieldset>

          <div>
            <label className="text-black font-semibold text-sm block mb-3">{t('Gallery Images','Gallery Images')} ({formData.images.length}/6)</label>
            {formData.images.length > 0 && (
              <div className="grid grid-cols-3 gap-2 mb-3">
                {formData.images.map((img, idx) => (
                  <div key={idx} className="relative group">
                    <img src={img} alt={`img-${idx}`} className="w-full h-24 object-cover rounded border border-gray-300" />
                    <button type="button" onClick={() => setFormData(prev => ({ ...prev, images: prev.images.filter((_, i) => i !== idx) }))} className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity rounded"><Trash2 size={18} className="text-red-400" /></button>
                  </div>
                ))}
              </div>
            )}
            {formData.images.length < 6 && (
              <label className="flex items-center justify-center border-2 border-dashed border-gray-300 rounded-lg p-6 cursor-pointer hover:bg-gray-50 transition-colors">
                <input type="file" multiple accept="image/*" onChange={handleImagesUpload} disabled={uploading} className="hidden" />
                <span className="text-black">{uploading ? t('Uploading...','Uploading...') : t('Add Images','Add Images')}</span>
              </label>
            )}
          </div>

          {isAdmin && (
            <div className="border-2 border-red-200 rounded-lg p-3 bg-red-50">
              <label className="text-red-700 font-semibold text-sm block mb-2">{t("Admin — Custom Banner", "Admin — Custom Banner")}</label>
              {formData.custom_banner_url && <img src={formData.custom_banner_url} alt="banner preview" className="w-full h-16 object-cover rounded mb-2" />}
              <label className="flex items-center justify-center border-2 border-dashed border-red-300 rounded-lg p-3 cursor-pointer hover:bg-red-100 transition-colors mb-2">
                <input type="file" accept="image/*" onChange={async (e) => { const file = e.target.files?.[0]; if (!file) return; setUploading(true); const result = await base44.integrations.Core.UploadFile({ file }); setFormData(prev => ({ ...prev, custom_banner_url: result.file_url })); setUploading(false); }} disabled={uploading} className="hidden" />
                <span className="text-red-600 text-sm">{uploading ? 'Uploading...' : '+ Upload Banner Image'}</span>
              </label>
              <Input placeholder={t("Or paste banner image URL", "Or paste banner image URL")} value={formData.custom_banner_url} onChange={(e) => setFormData(prev => ({ ...prev, custom_banner_url: e.target.value }))} className="bg-white border border-red-300 text-black text-sm mb-2" />
              <Input placeholder={t("Banner click URL (optional)", "Banner click URL (optional)")} value={formData.custom_banner_link} onChange={(e) => setFormData(prev => ({ ...prev, custom_banner_link: e.target.value }))} className="bg-white border border-red-300 text-black text-sm" />
              {formData.custom_banner_url && <button type="button" onClick={() => setFormData(prev => ({ ...prev, custom_banner_url: '', custom_banner_link: '' }))} className="mt-2 text-xs text-red-500 hover:text-red-700">{t("Remove custom banner", "Remove custom banner")}</button>}
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-3">
              <label className="text-black font-semibold text-sm">{t("Links", "Links")}</label>
              <button type="button" onClick={() => setFormData(prev => ({ ...prev, links: [...prev.links, { url: '', label: '' }] }))} className="flex items-center gap-1 text-gray-600 hover:text-black text-xs transition-colors"><Plus size={14} />{t("Add Link", "Add Link")}</button>
            </div>
            <div className="space-y-2">
              {formData.links.map((link, idx) => (
                <div key={idx} className="flex gap-2">
                  <Input placeholder={t("Link label", "Link label")} value={link.label} onChange={(e) => setFormData(prev => ({ ...prev, links: prev.links.map((l, i) => i === idx ? { ...l, label: e.target.value } : l) }))} className="flex-1 bg-gray-50 border border-gray-300 text-black text-sm" />
                  <Input placeholder={t("URL", "URL")} value={link.url} onChange={(e) => setFormData(prev => ({ ...prev, links: prev.links.map((l, i) => i === idx ? { ...l, url: e.target.value } : l) }))} className="flex-1 bg-gray-50 border border-gray-300 text-black text-sm" />
                  <button type="button" onClick={() => setFormData(prev => ({ ...prev, links: prev.links.filter((_, i) => i !== idx) }))} className="text-red-600 hover:text-red-700 transition-colors"><Trash2 size={16} /></button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
