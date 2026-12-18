import React, { useState } from 'react';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { Megaphone, Plus, X, Calendar, Bell, ShoppingBag, Sparkles, Trash2, Power, Loader2 } from 'lucide-react';

const BANNER_COLORS = {
  yellow: { bg: 'bg-yellow-400', text: 'text-black', label: 'Yellow' },
  red: { bg: 'bg-red-500', text: 'text-white', label: 'Red' },
  blue: { bg: 'bg-blue-500', text: 'text-white', label: 'Blue' },
  green: { bg: 'bg-green-500', text: 'text-white', label: 'Green' },
  purple: { bg: 'bg-purple-500', text: 'text-white', label: 'Purple' },
  pink: { bg: 'bg-pink-500', text: 'text-white', label: 'Pink' },
};

const STATUS_CONFIG = {
  draft: { label: 'Draft', color: 'text-white/50', bg: 'bg-white/10', border: 'border-white/20' },
  active: { label: 'Active', color: 'text-green-400', bg: 'bg-green-400/15', border: 'border-green-400/30' },
  ended: { label: 'Ended', color: 'text-white/40', bg: 'bg-white/5', border: 'border-white/10' },
};

const EMPTY_FORM = {
  title: '', description: '', linked_story_id: '', start_date: '', end_date: '', subscription_fee: '',
  notify_new_episodes: true, notify_merch_releases: false, notify_upcoming_projects: false,
  banner_color: 'yellow', status: 'draft',
};

export default function CampaignManager({ userEmail }) {
  const t = useStudioTranslation();
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const { data: stories = [] } = useQuery({
    queryKey: ['campaignStories', userEmail],
    queryFn: async () => {
      const results = await base44.entities.TimelineStory.filter({ user_email: userEmail, is_published: true });
      return results.filter(s => s.dossier_id);
    },
    enabled: !!userEmail,
  });

  const { data: campaigns = [], isLoading } = useQuery({
    queryKey: ['memberCampaigns', userEmail],
    queryFn: async () => {
      const results = await base44.entities.Campaign.filter({ member_email: userEmail });
      return results.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
    },
    enabled: !!userEmail,
  });

  const saveMutation = useMutation({
    mutationFn: async (data) => {
      const story = stories.find(s => s.id === data.linked_story_id);
      const payload = {
        member_email: userEmail, title: data.title, description: data.description,
        linked_story_id: data.linked_story_id, linked_dossier_id: story?.dossier_id || '',
        start_date: data.start_date || null, end_date: data.end_date || null,
        subscription_fee: data.subscription_fee ? parseFloat(data.subscription_fee) : 0,
        notify_new_episodes: data.notify_new_episodes, notify_merch_releases: data.notify_merch_releases,
        notify_upcoming_projects: data.notify_upcoming_projects, banner_color: data.banner_color, status: data.status,
      };
      return editingId ? base44.entities.Campaign.update(editingId, payload) : base44.entities.Campaign.create(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['memberCampaigns', userEmail] });
      setShowForm(false); setEditingId(null); setForm(EMPTY_FORM);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id) => await base44.entities.Campaign.delete(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['memberCampaigns', userEmail] }),
  });

  const toggleStatus = async (campaign) => {
    const nextStatus = campaign.status === 'active' ? 'ended' : campaign.status === 'draft' ? 'active' : 'draft';
    await base44.entities.Campaign.update(campaign.id, { status: nextStatus });
    queryClient.invalidateQueries({ queryKey: ['memberCampaigns', userEmail] });
  };

  const handleEdit = (campaign) => {
    setEditingId(campaign.id);
    setForm({
      title: campaign.title || '', description: campaign.description || '', linked_story_id: campaign.linked_story_id || '',
      start_date: campaign.start_date || '', end_date: campaign.end_date || '', subscription_fee: campaign.subscription_fee?.toString() || '',
      notify_new_episodes: campaign.notify_new_episodes ?? true, notify_merch_releases: campaign.notify_merch_releases ?? false,
      notify_upcoming_projects: campaign.notify_upcoming_projects ?? false, banner_color: campaign.banner_color || 'yellow', status: campaign.status || 'draft',
    });
    setShowForm(true);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    saveMutation.mutate(form);
  };

  const toggle = (field) => setForm(f => ({ ...f, [field]: !f[field] }));

  return (
    <div className="bg-black border border-white/10 rounded-3xl p-6 space-y-5 shadow-2xl lg:rounded-[1vw] lg:p-[2%] lg:space-y-[1.5%]">
      <div className="flex items-center justify-between gap-3 lg:gap-[2%]">
        <div className="flex items-center gap-3 lg:gap-[2%]">
          <div className="w-10 h-10 bg-[var(--studio-accent)] rounded-xl flex items-center justify-center lg:w-[6%] lg:aspect-square lg:h-auto lg:rounded-[20%]">
            <Megaphone className="text-black w-1/2 h-1/2" />
          </div>
          <div>
            <p className="text-white text-xl font-bold uppercase tracking-wider lg:text-[1.15vw]">{t("Campaigns", "Campaigns")}</p>
            <p className="text-white/50 text-xs font-medium lg:text-[0.68vw]">{t("Create campaigns linked to your stories", "Create campaigns linked to your stories")}</p>
          </div>
        </div>
        {!showForm && (
          <button onClick={() => { setForm(EMPTY_FORM); setEditingId(null); setShowForm(true); }} className="w-9 h-9 bg-[var(--studio-accent)] text-black rounded-full flex items-center justify-center hover:bg-[var(--studio-accent-hover)] transition-colors lg:w-[5%] lg:aspect-square lg:h-auto">
            <Plus className="w-1/2 h-1/2" />
          </button>
        )}
      </div>

      <AnimatePresence>
        {showForm && (
          <motion.form initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} onSubmit={handleSubmit} className="space-y-4 bg-white/5 rounded-2xl p-5 border border-white/10 overflow-hidden lg:space-y-[2%] lg:rounded-[0.8vw] lg:p-[2%]">
            <div className="flex items-center justify-between">
              <p className="text-white font-bold text-sm uppercase tracking-wide lg:text-[0.76vw]">{editingId ? t('Edit Campaign','Edit Campaign') : t('New Campaign','New Campaign')}</p>
              <button type="button" onClick={() => { setShowForm(false); setEditingId(null); setForm(EMPTY_FORM); }}><X className="text-white/50 hover:text-white w-[1vw] h-[1vw]" /></button>
            </div>

            <div className="lg:grid lg:grid-cols-2 lg:gap-[2%]">
              <div>
                <label className="text-white/50 text-xs font-bold uppercase tracking-wide mb-1 block lg:text-[0.62vw]">{t("Campaign Title", "Campaign Title")}</label>
                <input type="text" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder={t("e.g. Season 1 Pass", "e.g. Season 1 Pass")} className="w-full bg-black/40 text-white text-sm rounded-xl px-4 py-2.5 border border-white/10 focus:border-teal-400/50 outline-none lg:text-[0.72vw] lg:px-[3%] lg:py-[2%] lg:rounded-[0.5vw]" required />
              </div>
              <div>
                <label className="text-white/50 text-xs font-bold uppercase tracking-wide mb-1 block lg:text-[0.62vw]">{t("Linked Story", "Linked Story")}</label>
                <select value={form.linked_story_id} onChange={e => setForm(f => ({ ...f, linked_story_id: e.target.value }))} className="w-full bg-black/40 text-white text-sm rounded-xl px-4 py-2.5 border border-white/10 focus:border-teal-400/50 outline-none lg:text-[0.72vw] lg:px-[3%] lg:py-[2%] lg:rounded-[0.5vw]">
                  <option value="">{t("Select a published story…", "Select a published story…")}</option>
                  {stories.map(s => <option key={s.id} value={s.id}>{s.production_name || s.episode_title || t('Untitled','Untitled')}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="text-white/50 text-xs font-bold uppercase tracking-wide mb-1 block lg:text-[0.62vw]">{t("Description", "Description")}</label>
              <textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder={t("What are subscribers getting?", "What are subscribers getting?")} rows={2} className="w-full bg-black/40 text-white text-sm rounded-xl px-4 py-2.5 border border-white/10 focus:border-teal-400/50 outline-none resize-none lg:text-[0.72vw] lg:px-[3%] lg:py-[2%] lg:rounded-[0.5vw]" />
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-[2%]">
              <div>
                <label className="text-white/50 text-xs font-bold uppercase tracking-wide mb-1 flex items-center gap-1 lg:text-[0.62vw]"><Calendar className="w-[0.7vw] h-[0.7vw]" /> Start</label>
                <input type="date" value={form.start_date} onChange={e => setForm(f => ({ ...f, start_date: e.target.value }))} className="w-full bg-black/40 text-white text-sm rounded-xl px-3 py-2.5 border border-white/10 focus:border-teal-400/50 outline-none lg:text-[0.72vw] lg:px-[3%] lg:py-[2%] lg:rounded-[0.5vw]" />
              </div>
              <div>
                <label className="text-white/50 text-xs font-bold uppercase tracking-wide mb-1 flex items-center gap-1 lg:text-[0.62vw]"><Calendar className="w-[0.7vw] h-[0.7vw]" /> End</label>
                <input type="date" value={form.end_date} onChange={e => setForm(f => ({ ...f, end_date: e.target.value }))} className="w-full bg-black/40 text-white text-sm rounded-xl px-3 py-2.5 border border-white/10 focus:border-teal-400/50 outline-none lg:text-[0.72vw] lg:px-[3%] lg:py-[2%] lg:rounded-[0.5vw]" />
              </div>
              <div className="col-span-2 lg:col-span-1">
                <label className="text-white/50 text-xs font-bold uppercase tracking-wide mb-1 block lg:text-[0.62vw]">{t("Subscription Fee ($)", "Subscription Fee ($)")}</label>
                <input type="number" min="0" step="0.01" value={form.subscription_fee} onChange={e => setForm(f => ({ ...f, subscription_fee: e.target.value }))} placeholder={t("0 for free", "0 for free")} className="w-full bg-black/40 text-white text-sm rounded-xl px-4 py-2.5 border border-white/10 focus:border-teal-400/50 outline-none lg:text-[0.72vw] lg:px-[3%] lg:py-[2%] lg:rounded-[0.5vw]" />
              </div>
            </div>

            <div>
              <p className="text-white/50 text-xs font-bold uppercase tracking-wide mb-2 lg:text-[0.62vw]">{t("Subscriber Notifications", "Subscriber Notifications")}</p>
              <div className="space-y-2 lg:grid lg:grid-cols-3 lg:gap-[1%] lg:space-y-0">
                {[
                  { key: 'notify_new_episodes', label: 'New Episode Published', icon: Bell },
                  { key: 'notify_merch_releases', label: 'Merchandise Releases', icon: ShoppingBag },
                  { key: 'notify_upcoming_projects', label: 'Upcoming Projects', icon: Sparkles },
                ].map(({ key, label, icon: Icon }) => (
                  <button key={key} type="button" onClick={() => toggle(key)} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border transition-colors lg:gap-[4%] lg:px-[4%] lg:py-[3%] lg:rounded-[0.5vw] ${form[key] ? 'bg-teal-400/15 border-teal-400/40' : 'bg-black/30 border-white/10'}`}>
                    <Icon className={`${form[key] ? 'text-[color:var(--studio-accent)]' : 'text-white/30'} w-[0.8vw] h-[0.8vw]`} />
                    <span className={`text-sm font-medium flex-1 text-left lg:text-[0.68vw] ${form[key] ? 'text-white' : 'text-white/40'}`}>{t(label,label)}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:grid lg:grid-cols-[2fr_1fr_1fr] lg:gap-[2%] lg:items-end">
              <div>
                <p className="text-white/50 text-xs font-bold uppercase tracking-wide mb-2 lg:text-[0.62vw]">{t("Banner Color", "Banner Color")}</p>
                <div className="flex gap-2 lg:gap-[2%]">
                  {Object.entries(BANNER_COLORS).map(([key, cfg]) => (
                    <button key={key} type="button" onClick={() => setForm(f => ({ ...f, banner_color: key }))} className={`w-8 h-8 rounded-lg lg:w-[8%] lg:aspect-square lg:h-auto lg:rounded-[15%] ${cfg.bg} ${form.banner_color === key ? 'ring-2 ring-white ring-offset-2 ring-offset-black' : ''}`} />
                  ))}
                </div>
              </div>
              <div>
                <label className="text-white/50 text-xs font-bold uppercase tracking-wide mb-1 block lg:text-[0.62vw]">{t("Status", "Status")}</label>
                <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value }))} className="w-full bg-black/40 text-white text-sm rounded-xl px-4 py-2.5 border border-white/10 focus:border-teal-400/50 outline-none lg:text-[0.72vw] lg:px-[3%] lg:py-[2%] lg:rounded-[0.5vw]"><option value="draft">{t("Draft (hidden)", "Draft (hidden)")}</option><option value="active">{t("Active (visible)", "Active (visible)")}</option><option value="ended">{t("Ended", "Ended")}</option></select>
              </div>
              <button type="submit" disabled={saveMutation.isPending || !form.title.trim()} className="w-full py-3 bg-[var(--studio-accent)] text-black rounded-xl font-bold text-sm uppercase tracking-wide hover:bg-[var(--studio-accent-hover)] disabled:opacity-50 transition-colors flex items-center justify-center gap-2 lg:py-[6%] lg:text-[0.7vw] lg:rounded-[0.5vw]">
                {saveMutation.isPending ? <Loader2 className="w-[0.8vw] h-[0.8vw] animate-spin" /> : <Megaphone className="w-[0.8vw] h-[0.8vw]" />}{editingId ? t('Save Changes','Save Changes') : t('Create Campaign','Create Campaign')}
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {isLoading ? (
        <div className="flex justify-center py-6 lg:py-[2%]"><Loader2 className="animate-spin text-white/30 w-[1vw] h-[1vw]" /></div>
      ) : campaigns.length === 0 && !showForm ? (
        <div className="flex items-center justify-between gap-4 border-t border-white/10 pt-4 lg:gap-[2%] lg:pt-[1.5%]">
          <p className="text-white/40 text-sm lg:text-[0.72vw]">{t("No campaigns yet. Create one to engage your audience.", "No campaigns yet. Create one to engage your audience.")}</p>
          <button onClick={() => { setForm(EMPTY_FORM); setEditingId(null); setShowForm(true); }} className="text-[color:var(--studio-accent)] text-sm font-bold lg:text-[0.72vw]">{t("Create campaign", "Create campaign")}</button>
        </div>
      ) : (
        <div className="space-y-2 lg:space-y-[1%]">
          {campaigns.map(c => {
            const statusCfg = STATUS_CONFIG[c.status] || STATUS_CONFIG.draft;
            const colorCfg = BANNER_COLORS[c.banner_color] || BANNER_COLORS.yellow;
            const story = stories.find(s => s.id === c.linked_story_id);
            return (
              <div key={c.id} className="bg-white/5 rounded-2xl p-4 border border-white/10 lg:rounded-[0.65vw] lg:p-[1.5%] lg:grid lg:grid-cols-[6%_1fr_auto] lg:items-center lg:gap-[2%]">
                <div className={`w-10 h-10 rounded-lg ${colorCfg.bg} flex items-center justify-center flex-shrink-0 lg:w-full lg:aspect-square lg:h-auto lg:rounded-[18%]`}><Megaphone className={`${colorCfg.text} w-2/5 h-2/5`} /></div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap lg:gap-[1.5%]">
                    <p className="text-white font-bold text-sm lg:text-[0.78vw]">{c.title}</p>
                    <span className={`text-xs px-2 py-0.5 rounded-md border font-bold uppercase lg:text-[0.58vw] lg:px-[1.5%] ${statusCfg.bg} ${statusCfg.color} ${statusCfg.border}`}>{t(statusCfg.label,statusCfg.label)}</span>
                  </div>
                  {c.description && <p className="text-white/40 text-xs mt-1 line-clamp-1 lg:text-[0.64vw]">{c.description}</p>}
                  <div className="flex items-center gap-3 mt-2 text-xs text-white/40 lg:gap-[2%] lg:mt-[1%] lg:text-[0.62vw]">
                    {c.subscription_fee > 0 && <span className="text-green-400 font-bold">${c.subscription_fee}</span>}
                    {c.start_date && <span>{new Date(c.start_date).toLocaleDateString()}</span>}
                    {c.end_date && <span>→ {new Date(c.end_date).toLocaleDateString()}</span>}
                    {story && <span className="truncate">{story.production_name || story.episode_title}</span>}
                  </div>
                </div>
                <div className="flex gap-1.5 flex-shrink-0 lg:gap-[0.4vw]">
                  <button onClick={() => toggleStatus(c)} className="w-7 h-7 bg-white/10 rounded-lg flex items-center justify-center hover:bg-white/20 transition-colors lg:w-[2vw] lg:h-[2vw] lg:rounded-[20%]" title={c.status === 'active' ? t('End','End') : t('Activate','Activate')}><Power className={`${c.status === 'active' ? 'text-green-400' : 'text-white/50'} w-2/5 h-2/5`} /></button>
                  <button onClick={() => handleEdit(c)} className="w-7 h-7 bg-white/10 rounded-lg flex items-center justify-center hover:bg-white/20 transition-colors text-white/50 text-xs lg:w-[2vw] lg:h-[2vw] lg:rounded-[20%] lg:text-[0.7vw]">✎</button>
                  <button onClick={() => deleteMutation.mutate(c.id)} className="w-7 h-7 bg-white/10 rounded-lg flex items-center justify-center hover:bg-red-400/20 transition-colors lg:w-[2vw] lg:h-[2vw] lg:rounded-[20%]"><Trash2 className="text-red-400 w-2/5 h-2/5" /></button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
