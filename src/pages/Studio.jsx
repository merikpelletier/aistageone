import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { supabase } from '@/api/supabaseClient';
import { useAuth } from '@/lib/AuthContext';
import { useAppContext } from '@/lib/AppContext';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Users, Layers, Camera, ChevronRight, ChevronLeft, ChevronDown, Film, Plus, X, Mic, Mic2, Upload, Music, Type, Sparkles, BookOpen, Home, Clapperboard, Theater, Wrench, PanelLeft, FolderOpen, Video, ListVideo, Wand2, Presentation, ShoppingBag, LayoutTemplate, MoreHorizontal, Volume2, Plug, Bot, RefreshCw } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getPlatformLanguage, fetchTranslationDictionary, translationLookup, translatedLabel } from '@/lib/translationDictionary';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { consumeStudioRefreshSnapshot, restoreStudioDomSnapshot, saveStudioRefreshSnapshot, refreshStudioApp } from '@/lib/studioRefresh';

const HOME_ICON_MAP = { Home, Clapperboard, Theater, Wrench, Bookmark: undefined, BookOpen, Users, Layers, Film };
const DEFAULT_HOME_ITEMS = [
  { key: 'my_projects', label: 'My Projects', description: 'Dossiers in production', icon: 'Home', background_image: '', visible: true, order: 0 },
  { key: 'production_kits', label: 'Production Kits', description: 'Your actors & sets for AI tools', icon: 'Clapperboard', background_image: '', visible: false, order: 1 },
  { key: 'stages', label: 'Stages', description: 'Sketch generators', icon: 'Theater', background_image: '', visible: true, order: 2 },
  { key: 'tools', label: 'Tools', description: 'AI production tools', icon: 'Wrench', background_image: '', visible: true, order: 3 },
  { key: 'my_vault', label: 'My Vault', description: 'Saved assets & references', icon: 'Bookmark', background_image: '', visible: true, order: 4 },
  { key: 'fotoplay', label: 'SCENORAMA', description: 'Interactive AI storytelling', icon: 'BookOpen', background_image: '', visible: true, order: 5 },
];
import CharacterSheetEditor from '@/components/CharacterSheetEditor';
import BackgroundGroupEditor from '@/components/studio/BackgroundGroupEditor';
import SetDesignerWorkspace from '@/components/studio/SetDesignerWorkspace';
import KitProductionRoom from '@/components/KitProductionRoom';
import VoiceRecorder from '@/components/studio/VoiceRecorder';
import AudioUploader from '@/components/studio/AudioUploader';
import DubbingStudio from '@/components/studio/DubbingStudio';
import TextToSpeech from '@/components/studio/TextToSpeech';
import VoiceCreator from '@/components/studio/VoiceCreator';
import VideoTools from '@/components/studio/VideoTools';
import LipSync from '@/components/studio/LipSync';
import AnimateImage from '@/components/studio/AnimateImage';
import ProductionContextInfo from '@/components/ProductionContextInfo';
import AvailableProjectsPortal from '@/components/studio/AvailableProjectsPortal';
import SketchStudio from '@/components/studio/SketchStudio';
import KitAssetViewer from '@/components/KitAssetViewer';
import LabWorkspace from '@/components/studio/LabWorkspace';
import StoryBlocks from '@/components/studio/StoryBlocks';
import VaultSection from '@/components/VaultSection';
import LayoutTool from '@/components/studio/LayoutTool';
import SlideTool from '@/components/studio/SlideTool';
import Catalog from '@/pages/Catalog';
import AssetDetail from '@/pages/AssetDetail';
import PitchDecks from '@/pages/PitchDecks';
import PitchDeckEditor from '@/pages/PitchDeckEditor';
import PitchDeckDetail from '@/pages/PitchDeckDetail';
import AiConnections from '@/pages/AiConnections';
import CreativeRoom from '@/components/studio/CreativeRoom';
import {readCreativeWorkspace,writeCreativeWorkspace} from '@/lib/creativeWorkspaceState';
import MyAIPilots from '@/pages/MyAIPilots';
import ThreeDStudio from '@/components/studio/ThreeDStudio';
import BlenderBridgeWorkspace from '@/components/studio/BlenderBridgeWorkspace';
import DesktopDossierPublishing from '@/components/DesktopDossierPublishing';
import { Bookmark } from 'lucide-react';
HOME_ICON_MAP.Bookmark = Bookmark;

const STUDIO_TOOL_SECTIONS = [
  {
    key: 'create',
    label: 'Create',
    tools: [
      { key: 'fotoplay', label: 'SCENORAMA', icon: BookOpen, action: 'fotoplay' },
      { key: 'dossiers', label: 'Dossiers', icon: FolderOpen, action: 'workspace' },
      { key: 'actor', label: 'Actor', icon: Users, action: 'actor' },
      { key: 'set', label: 'Set', icon: Layers, action: 'set' },
      { key: 'compose', label: 'Compose Scene', icon: Wand2, action: 'lab', labTool: 'compose' },
      { key: 'stages', label: 'Stages', icon: Theater, action: 'workspace' },
    ],
  },
  {
    key: 'image_video',
    label: 'Image & Video',
    tools: [
      { key: 'ai_video', label: 'Shoot', icon: Camera, action: 'ai_video' },
      { key: 'lip_sync', label: 'Sync', icon: Mic, action: 'lip_sync' },
    ],
  },
  {
    key: 'three_d',
    label: '3D',
    tools: [
      { key: 'generate_3d', label: 'Generate 3D', icon: Layers, action: 'workspace' },
      { key: 'three_d_shop', label: '3D Shop', icon: ShoppingBag, action: 'workspace' },
      { key: 'my_3d_assets', label: 'My 3D Assets', icon: FolderOpen, action: 'workspace' },
      { key: 'blender_bridge', label: 'Blender Bridge', icon: Plug, action: 'workspace' },
    ],
  },
  {
    key: 'sound',
    label: 'Sound & Voice',
    tools: [
      { key: 'voice_creator', label: 'Voice Creator', icon: Mic2, action: 'voice_creator' },
      { key: 'voice', label: 'Record Voice', icon: Mic, action: 'voice' },
      { key: 'dubbing', label: 'Dubbing Studio', icon: Video, action: 'dubbing' },
      { key: 'tts', label: 'Text to Speech', icon: Type, action: 'tts' },
      { key: 'music', label: 'Music', icon: Music, action: 'lab', labTool: 'music' },
      { key: 'sound_fx', label: 'Sound FX', icon: Volume2, action: 'lab', labTool: 'sound_fx' },
    ],
  },
  {
    key: 'assemble',
    label: 'Assemble',
    tools: [
      { key: 'timeline', label: 'Timeline', icon: ListVideo, action: 'timeline' },
      { key: 'slide', label: 'Slide', icon: Presentation, action: 'workspace' },
      { key: 'layout', label: 'Layout', icon: LayoutTemplate, action: 'layout' },
      { key: 'pitch', label: 'Pitch Deck', icon: Presentation, action: 'workspace' },
    ],
  },
  {
    key: 'library',
    label: 'Library & Assets',
    tools: [
      { key: 'vault', label: 'Vault', icon: Bookmark, action: 'workspace' },
      { key: 'shop', label: 'Assets Shop', icon: ShoppingBag, action: 'workspace' },
    ],
  },
  {
    key: 'ai_direction',
    label: 'AI Direction',
    tools: [
      { key: 'ai_pilots', label: 'My AI Pilots', icon: Bot, action: 'workspace' },
    ],
  },
  {
    key: 'connections',
    label: 'AI Connections',
    tools: [
      { key: 'ai_connections', label: 'My AI Connections', icon: Plug, action: 'workspace' },
    ],
  },
];

const STUDIO_SHELL_TOOLS = STUDIO_TOOL_SECTIONS.flatMap((section) => section.tools);

function StudioShellButton({ tool, active, onClick, compact = false, t = (_, fallback) => fallback }) {
  const Icon = tool.icon;
  return (
    <button
      type="button"
      onClick={onClick}
      title={tool.key === 'fotoplay' ? 'SCENORAMA' : t(`studio.tool.${tool.key}`, tool.label)}
      aria-label={tool.key === 'fotoplay' ? 'SCENORAMA' : t(`studio.tool.${tool.key}`, tool.label)}
      className={`group flex items-center transition-colors ${compact ? 'min-h-[54px] px-3 gap-2 w-full' : 'w-full min-h-[42px] px-3 gap-2'} ${
        active
          ? 'bg-[#1d2126] text-white shadow-[inset_2px_0_0_#23c7be]'
          : 'text-white/75 hover:bg-white/10 hover:text-white'
      }`}
    >
      <Icon size={compact ? 19 : 17} strokeWidth={2} className={`flex-shrink-0 ${active ? 'text-[#23c7be]' : ''}`} />
      <span className={`${compact ? 'text-xs' : 'text-[11px]'} font-semibold leading-tight text-left`}>{tool.key === 'fotoplay' ? 'SCENORAMA' : t(`studio.tool.${tool.key}`, tool.label)}</span>
    </button>
  );
}

function ToolAccordionSection({ section, activeKey, onTool, open, onToggle, t = (_, fallback) => fallback }) {
  return (
    <div className="border-b border-white/10">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="w-full h-10 px-3 flex items-center justify-between text-white/55 hover:text-white text-[10px] font-bold uppercase tracking-[0.16em]"
      >
        <span>{t(`studio.section.${section.key}`, section.label)}</span>
        <ChevronDown size={14} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden pb-1"
          >
            {section.tools.map((tool) => (
              <StudioShellButton key={tool.key} tool={tool} active={activeKey === tool.key} onClick={() => onTool(tool)} t={t} />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function UnifiedStudioShell({ activeKey, onTool, title, subtitle, children, isAdmin = false, t = (_, fallback) => fallback, refreshSnapshot = null, refreshState = {}, refreshLabel = 'Refresh', refreshPendingMessage = 'Upload or cancel selected files before refreshing.', refreshErrorMessage = 'The workspace could not be saved for refresh.' }) {
  const roomTool = { key: 'creative_room', label: 'Creative Room', icon: Users, action: 'workspace' };
  const sections = STUDIO_TOOL_SECTIONS.map(section => section.key === 'ai_direction' && isAdmin ? {...section, tools: [...section.tools, roomTool]} : section);
  const shellTools = sections.flatMap(section=>section.tools);
  const brandLabel = t('studio.brand.name', 'Sckript');
  const [showMobileTools, setShowMobileTools] = useState(() => refreshSnapshot?.shell?.showMobileTools ?? false);
  const [menuCollapsed, setMenuCollapsed] = useState(() => refreshSnapshot?.shell?.menuCollapsed ?? false);
  const [openSectionKey, setOpenSectionKey] = useState(() => refreshSnapshot?.shell?.openSectionKey ?? 'create');
  const [refreshing, setRefreshing] = useState(false);
  const mobilePrimaryKeys = ['fotoplay', 'actor', 'vault', 'ai_video'];

  useEffect(() => {
    const activeSection = sections.find((section) => section.tools.some((tool) => tool.key === activeKey));
    if (activeSection) setOpenSectionKey(activeSection.key);
  }, [activeKey]);

  useEffect(() => {
    const updateToolbarMetrics = () => {
      const desktop = window.innerWidth >= 1024;
      document.documentElement.style.setProperty('--studio-toolbar-width', desktop ? (menuCollapsed ? '64px' : '210px') : '0px');
      document.documentElement.style.setProperty('--studio-toolbar-bottom', desktop ? '0px' : '64px');
    };
    updateToolbarMetrics();
    window.addEventListener('resize', updateToolbarMetrics);
    return () => window.removeEventListener('resize', updateToolbarMetrics);
  }, [menuCollapsed]);
  const primaryMobile = mobilePrimaryKeys.map((key) => shellTools.find((tool) => tool.key === key)).filter(Boolean);

  useEffect(() => {
    if (!refreshSnapshot?.dom) return undefined;
    return restoreStudioDomSnapshot(refreshSnapshot.dom);
  }, [refreshSnapshot?.savedAt]);

  const handleRefresh = async () => {
    if (refreshing) return;
    const saved = saveStudioRefreshSnapshot({
      workspace: refreshState,
      shell: { showMobileTools, menuCollapsed, openSectionKey },
    });
    if (!saved.ok) {
      window.alert(saved.reason === 'pending-files' ? refreshPendingMessage : refreshErrorMessage);
      return;
    }
    setRefreshing(true);
    await refreshStudioApp();
  };


  const toggleSection = (sectionKey) => {
    setOpenSectionKey((current) => current === sectionKey ? null : sectionKey);
  };

  return (
    <div className={`studio-shell min-h-screen text-white ${activeKey === 'ai_pilots' ? 'bg-black' : 'bg-[#202328]'}`}>
      <div className="sticky top-0 z-[5000] h-14 border-b border-white/10 bg-[#202328]/95 backdrop-blur flex items-center px-3 md:px-4 gap-3">
        <button
          type="button"
          onClick={() => window.location.assign('/')}
          className="hidden lg:flex h-8 px-2.5 bg-white/5 hover:bg-white/10 border border-white/10 text-white items-center justify-center gap-1.5 flex-shrink-0 font-bold text-[11px]"
          aria-label={t('studio.menu.exit', 'Exit Studio')}
          title={t('studio.menu.exit', 'Exit Studio')}
        >
          <ChevronLeft size={16} />
          <span>{brandLabel}</span>
        </button>
        <button
          type="button"
          onClick={() => setMenuCollapsed((value) => !value)}
          className="hidden lg:flex w-8 h-8 bg-white/10 text-white items-center justify-center flex-shrink-0"
          title={menuCollapsed ? t('studio.menu.expand', 'Expand tools') : t('studio.menu.collapse', 'Collapse tools')}
          aria-label={menuCollapsed ? t('studio.menu.expand', 'Expand tools') : t('studio.menu.collapse', 'Collapse tools')}
        >
          {menuCollapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
        </button>
        <div className="min-w-0 flex-1">
          <div className="text-[9px] uppercase tracking-[0.22em] text-white/50 font-semibold">{brandLabel}</div>
          <div className="font-semibold text-sm truncate">{title || 'Studio'}</div>
        </div>
        {subtitle && <div className="hidden xl:block text-xs text-white/45 truncate max-w-[34vw]">{subtitle}</div>}
        <button
          type="button"
          onClick={handleRefresh}
          disabled={refreshing}
          className="flex h-8 flex-shrink-0 items-center justify-center gap-2 border border-white/15 bg-white/5 px-2.5 text-white/80 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-wait disabled:opacity-60"
          aria-label={refreshLabel}
          title={refreshLabel}
        >
          <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} />
          <span className="hidden text-[11px] font-semibold sm:inline">{refreshLabel}</span>
        </button>
      </div>

      <div className="flex min-h-[calc(100vh-3.5rem)]">
        <aside className={`hidden lg:block sticky z-[5000] top-14 self-start h-[calc(100vh-3.5rem)] flex-shrink-0 bg-[#17191d] border-r border-white/10 overflow-y-auto transition-[width] duration-200 ${menuCollapsed ? 'w-[64px]' : 'w-[210px]'}`}>
          {menuCollapsed ? (
            <div className="py-2">
              {shellTools.map((tool) => {
                const Icon = tool.icon;
                const active = activeKey === tool.key;
                return (
                  <button
                    key={tool.key}
                    type="button"
                    onClick={() => onTool(tool)}
                    title={tool.key === 'fotoplay' ? 'SCENORAMA' : t(`studio.tool.${tool.key}`, tool.label)}
                    aria-label={tool.key === 'fotoplay' ? 'SCENORAMA' : t(`studio.tool.${tool.key}`, tool.label)}
                    className={`w-16 h-12 flex items-center justify-center transition-colors ${active ? 'bg-[#1d2126] text-[#23c7be] shadow-[inset_2px_0_0_#23c7be]' : 'text-white/70 hover:bg-white/10 hover:text-white'}`}
                  >
                    <Icon size={19} />
                  </button>
                );
              })}
            </div>
          ) : (
            sections.map((section) => (
              <ToolAccordionSection
                key={section.key}
                section={section}
                activeKey={activeKey}
                onTool={onTool}
                open={openSectionKey === section.key}
                onToggle={() => toggleSection(section.key)}
                t={t}
              />
            ))
          )}
        </aside>

        <main className={`min-w-0 flex-1 text-white pb-[64px] lg:pb-0 ${activeKey === 'ai_pilots' ? 'bg-black' : 'bg-[#202328]'}`}>
          {children}
        </main>
      </div>

      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-[5000] h-[var(--studio-mobile-nav-height)] pb-[env(safe-area-inset-bottom)] bg-[#17191d] border-t border-white/10">
        <div className="h-full grid grid-cols-5">
          {primaryMobile.map((tool) => {
            const active = activeKey === tool.key;
            return (
              <button
                key={tool.key}
                type="button"
                onClick={() => { setShowMobileTools(false); onTool(tool); }}
                className={`flex flex-col items-center justify-center gap-1 px-1 ${active ? 'bg-[#1d2126] text-[#23c7be] border-t-2 border-[#23c7be]' : 'text-white/75'}`}
              >
                <tool.icon size={19} />
                <span className="text-[9px] font-semibold">{tool.key === 'fotoplay' ? 'SCENORAMA' : t(`studio.tool.${tool.key}`, tool.label)}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setShowMobileTools((value) => !value)}
            className={`flex flex-col items-center justify-center gap-1 px-1 ${showMobileTools ? 'bg-[#1d2126] text-[#23c7be] border-t-2 border-[#23c7be]' : 'text-white/75'}`}
          >
            <MoreHorizontal size={20} />
            <span className="text-[9px] font-semibold">{t('studio.menu.tools', 'Tools')}</span>
          </button>
        </div>
      </nav>

      <AnimatePresence>
        {showMobileTools && (
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 18 }}
            className="lg:hidden fixed z-[4990] left-0 right-0 bottom-[var(--studio-mobile-nav-height)] max-h-[72dvh] overflow-y-auto bg-[#202328] border-t border-white/10"
          >
            {sections.map((section) => (
              <ToolAccordionSection
                key={section.key}
                section={section}
                activeKey={activeKey}
                onTool={(tool) => { setShowMobileTools(false); onTool(tool); }}
                open={openSectionKey === section.key}
                onToggle={() => toggleSection(section.key)}
                t={t}
              />
            ))}
            <div className="border-t border-white/10 p-3">
              <button
                type="button"
                onClick={() => window.location.assign('/')}
                className="w-full min-h-[48px] flex items-center gap-3 px-3 bg-white/5 hover:bg-white/10 border border-white/10 text-white font-bold text-sm"
              >
                <ChevronLeft size={18} />
                {t('studio.menu.exit', 'Exit Studio')}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function StudioWorkspaceTool({ title, children }) {
  return (
    <div className="min-h-[calc(100vh-3.5rem)] bg-[#202328] text-white">
      {title && <div className="sticky top-14 z-30 h-12 flex items-center px-4 md:px-6 border-b border-white/10 bg-[#17191d]/95 backdrop-blur">
        <div className="font-bold text-sm uppercase tracking-wide">{title}</div>
      </div>}
      <div className={`${title ? 'min-h-[calc(100vh-6.5rem)]' : 'min-h-[calc(100vh-3.5rem)]'} overflow-y-auto`}>
        {children}
      </div>
    </div>
  );
}


// ── Sub-components ──────────────────────────────────────────────────────────

function StudioCard({ icon: Icon, iconImage, title, subtitle, color, onClick, badge, backgroundImage }) {
  return (
    <motion.button
      whileTap={{ scale: 0.97 }}
      onClick={onClick}
      style={backgroundImage ? { backgroundImage: `url(${backgroundImage})`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}
      className="w-full text-left bg-black rounded-3xl p-6 relative overflow-hidden flex items-center gap-5 active:opacity-90 transition-opacity"
    >
      {backgroundImage && <div className="absolute inset-0 bg-black/50" />}
      <div className={`w-16 h-16 rounded-2xl flex items-center justify-center flex-shrink-0 relative overflow-hidden ${color}`}>
        {iconImage ? <img src={iconImage} alt="" className="w-full h-full object-cover" /> : <Icon size={28} className="text-black" />}
      </div>
      <div className="flex-1 min-w-0 relative">
        <p className="text-white font-semibold tracking-wide text-base">{title}</p>
        <p className="text-yellow-400 text-sm mt-1 font-medium">{subtitle}</p>
      </div>
      {badge > 0 && (
        <span className="w-8 h-8 bg-red-600 rounded-full flex items-center justify-center text-white text-sm font-bold flex-shrink-0 relative">
          {badge > 99 ? '99+' : badge}
        </span>
      )}
      <ChevronRight size={20} className="text-yellow-400 flex-shrink-0 relative" />
    </motion.button>
  );
}

function ActorPolaroid({ sheet, onEdit }) {
  const photos = (() => { try { return JSON.parse(sheet.character_photos?.[0] || '{}'); } catch { return {}; } })();
  const photo = photos.portrait || photos.front || Object.values(photos)[0];
  return (
    <motion.div whileTap={{ scale: 0.97 }} onClick={onEdit} className="bg-black rounded-3xl overflow-hidden cursor-pointer">
      <div className="aspect-[3/4] bg-white/5">
        {photo ? (
          <img src={photo} alt={sheet.character_name} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Users size={40} className="text-white/20" />
          </div>
        )}
      </div>
      <div className="p-4">
        <p className="text-white text-sm font-semibold truncate">{sheet.character_name || 'Unnamed'}</p>
        {sheet.character_traits?.length > 0 && (
          <p className="text-yellow-400 text-xs mt-1 truncate">{sheet.character_traits.slice(0, 2).join(' · ')}</p>
        )}
      </div>
    </motion.div>
  );
}

function SetCard({ asset, onEdit }) {
  const img = asset.images?.[0];
  return (
    <motion.div whileTap={{ scale: 0.97 }} onClick={onEdit} className="bg-black rounded-3xl overflow-hidden cursor-pointer">
      <div className="aspect-square bg-white/5">
        {img ? (
          <img src={img} alt={asset.name} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Layers size={36} className="text-white/20" />
          </div>
        )}
      </div>
      <div className="p-4">
        <p className="text-white text-sm font-semibold truncate">{asset.name || 'Unnamed'}</p>
        {asset.tags?.length > 0 && (
          <p className="text-yellow-400 text-xs mt-1 truncate">{asset.tags.slice(0, 2).join(' · ')}</p>
        )}
      </div>
    </motion.div>
  );
}

function EmptyState({ icon: Icon, label, sub, onAction, actionLabel }) {
  return (
    <div className="bg-yellow-300/40 rounded-3xl p-10 text-center border-2 border-black/10 shadow-lg">
      <div className="w-20 h-20 bg-black/5 rounded-2xl flex items-center justify-center mx-auto mb-5">
        <Icon size={40} className="text-black" />
      </div>
      <p className="text-black text-lg font-bold mb-2">{label}</p>
      <p className="text-black text-sm font-bold mb-6">{sub}</p>
      {onAction && (
        <button onClick={onAction} className="text-black text-sm font-bold underline underline-offset-4 hover:opacity-70 transition-opacity">
          {actionLabel}
        </button>
      )}
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────

export default function Studio() {
  const { user } = useAuth();
  const { setAppContext } = useAppContext();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [refreshSnapshot] = useState(() => consumeStudioRefreshSnapshot());
  const restoredStudioValue = (key, fallback) => {
    const workspace = refreshSnapshot?.workspace;
    return workspace && Object.prototype.hasOwnProperty.call(workspace, key) ? workspace[key] : fallback;
  };
  const studioBrandT = useStudioTranslation();
  const [studioLanguage, setStudioLanguage] = useState(() => getPlatformLanguage());
  const { data: studioTranslations = [] } = useQuery({ queryKey: ['translationDictionary'], queryFn: fetchTranslationDictionary, staleTime: 5 * 60 * 1000, retry: false });
  const studioDictionary = React.useMemo(() => translationLookup(studioTranslations), [studioTranslations]);
  const studioT = (key, fallback) => studioDictionary.has(`ui:${key}`) ? translatedLabel(studioDictionary, 'ui', key, studioLanguage) : fallback;
  useEffect(() => {
    const update = () => setStudioLanguage(getPlatformLanguage());
    window.addEventListener('aistage-language-change', update);
    window.addEventListener('storage', update);
    return () => { window.removeEventListener('aistage-language-change', update); window.removeEventListener('storage', update); };
  }, []);
  const [activeTab, setActiveTab] = useState(() => restoredStudioValue('activeTab', null));
  const [activeToolPanel, setActiveToolPanel] = useState(() => restoredStudioValue('activeToolPanel', null));
  const creativeRestoreUser=React.useRef(null);
  useEffect(()=>{
    if(!user?.id||user.role!=='admin'||creativeRestoreUser.current===user.id)return;
    creativeRestoreUser.current=user.id;
    if(!searchParams.toString()&&readCreativeWorkspace(user.id,'open',false)===true)setActiveToolPanel('creative_room');
  },[user?.id,user?.role,searchParams]);
  const [pilotStoryTool, setPilotStoryTool] = useState(() => restoredStudioValue('pilotStoryTool', null));
  const [activeAssetId, setActiveAssetId] = useState(() => restoredStudioValue('activeAssetId', null));
  const [pitchView, setPitchView] = useState(() => restoredStudioValue('pitchView', 'list'));
  const [pitchProjectId, setPitchProjectId] = useState(() => restoredStudioValue('pitchProjectId', null));
  const [libraryTab, setLibraryTab] = useState(() => restoredStudioValue('libraryTab', 'kits'));
  const [editingActor, setEditingActor] = useState(() => restoredStudioValue('editingActor', null));
  const [backgroundMode, setBackgroundMode] = useState(() => restoredStudioValue('backgroundMode', false));
  const [editingSet, setEditingSet] = useState(() => restoredStudioValue('editingSet', null));
  const [showVoiceRecorder, setShowVoiceRecorder] = useState(() => restoredStudioValue('showVoiceRecorder', false));
  const [showAudioUploader, setShowAudioUploader] = useState(() => restoredStudioValue('showAudioUploader', false));
  const [showDubbingStudio, setShowDubbingStudio] = useState(() => restoredStudioValue('showDubbingStudio', false));
  const [showTextToSpeech, setShowTextToSpeech] = useState(() => restoredStudioValue('showTextToSpeech', false));
  const [showVoiceCreator, setShowVoiceCreator] = useState(() => restoredStudioValue('showVoiceCreator', false));
  const [showVideoTools, setShowVideoTools] = useState(() => restoredStudioValue('showVideoTools', false));
  const [videoInitialMode, setVideoInitialMode] = useState(() => restoredStudioValue('videoInitialMode', null));
  const [producedMedia, setProducedMedia] = useState(() => restoredStudioValue('producedMedia', null));
  const [productionMode, setProductionMode] = useState(() => restoredStudioValue('productionMode', null));
  const [targetDossier, setTargetDossier] = useState(() => restoredStudioValue('targetDossier', null));
  const [targetKitPage, setTargetKitPage] = useState(() => restoredStudioValue('targetKitPage', null));
  const [targetBlock, setTargetBlock] = useState(() => restoredStudioValue('targetBlock', null));
  const [targetEpisodeId, setTargetEpisodeId] = useState(() => restoredStudioValue('targetEpisodeId', null));
  const [referenceMedia, setReferenceMedia] = useState(() => restoredStudioValue('referenceMedia', []));
  const [recommendedTools, setRecommendedTools] = useState(() => restoredStudioValue('recommendedTools', []));
  const [hasAutoOpenedTool, setHasAutoOpenedTool] = useState(() => restoredStudioValue('hasAutoOpenedTool', false));
  const [productionContext, setProductionContext] = useState(() => restoredStudioValue('productionContext', null));
  const [kitPage, setKitPage] = useState(() => restoredStudioValue('kitPage', null));
  const [dossier, setDossier] = useState(() => restoredStudioValue('dossier', null));
  const [productionMethod, setProductionMethod] = useState(() => restoredStudioValue('productionMethod', null));
  const [blockDetails, setBlockDetails] = useState(() => restoredStudioValue('blockDetails', null));
  const [isInProductionContext, setIsInProductionContext] = useState(() => restoredStudioValue('isInProductionContext', false));
  const [activeKit, setActiveKit] = useState(() => restoredStudioValue('activeKit', null));
  const [showFreeTimeline, setShowFreeTimeline] = useState(() => restoredStudioValue('showFreeTimeline', false));
  const [showLipSync, setShowLipSync] = useState(() => restoredStudioValue('showLipSync', false));
  const [showAnimateImage, setShowAnimateImage] = useState(() => restoredStudioValue('showAnimateImage', false));
  const [showVault, setShowVault] = useState(() => restoredStudioValue('showVault', false));
  const [showLayout, setShowLayout] = useState(() => restoredStudioValue('showLayout', false));
  const [pendingPrompt, setPendingPrompt] = useState(() => restoredStudioValue('pendingPrompt', null));

  const { data: characterSheets = [] } = useQuery({
    queryKey: ['characterSheets', user?.email],
    queryFn: () => base44.entities.CharacterSheet.filter({ user_email: user.email }),
    enabled: !!user?.email,
  });

  const { data: setDesignerProjects = [] } = useQuery({
    queryKey: ['setDesignerProjects'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('set_designer_project')
        .select('id')
        .order('updated_date', { ascending: false });
      if (error) throw error;
      return data || [];
    },
    enabled: !!user?.email,
  });

  const { data: vaultAssets = [] } = useQuery({
    queryKey: ['vaultAssets', user?.email],
    queryFn: () => base44.entities.VaultAsset.filter({ user_email: user.email }),
    enabled: !!user?.email,
  });

  const { data: communityKits = [] } = useQuery({
    queryKey: ['productionKits'],
    queryFn: () => base44.entities.ProductionKit.filter({ status: 'published' }, 'order'),
  });

  const actorCount = characterSheets.length;
  const setCount = setDesignerProjects.length;
  const totalCount = actorCount + setCount;

  const { data: publishedDossiers = [] } = useQuery({
    queryKey: ['publishedDossiers'],
    queryFn: () => base44.entities.Dossier.filter({ status: 'published' }),
  });
  const projectsInProductionCount = publishedDossiers.length;

  const { data: studioRuntime } = useQuery({
    queryKey: ['admin-surface-runtime'],
    queryFn: async () => (await base44.functions.invoke('admin-pages-tools', { action: 'runtime' })).data,
    staleTime: 60_000,
    retry: false,
  });
  const studioSurfaceSetting = studioRuntime?.settings?.find((item) => item.surface_type === 'page' && item.surface_key === 'Studio');
  const vaultToolSetting = studioRuntime?.settings?.find((item) => item.surface_type === 'tool' && item.surface_key === 'vault');
  const homeItems = (studioSurfaceSetting?.configuration?.home_items?.length ? studioSurfaceSetting.configuration.home_items : DEFAULT_HOME_ITEMS)
    .map((item) => item.key === 'my_vault' ? {
      ...item,
      label: vaultToolSetting?.label || item.label,
      icon_image: vaultToolSetting?.configuration?.icon_image?.trim() ? vaultToolSetting.configuration.icon_image : item.icon_image,
    } : item)
    .filter((item) => item.visible !== false)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const homeItemActions = {
    my_projects: () => navigate('/MyProjects'),
    production_kits: () => setActiveTab('library'),
    stages: () => setActiveToolPanel('lab'),
    tools: () => setActiveToolPanel('tools'),
    my_vault: () => setActiveToolPanel('vault'),
    fotoplay: () => { setActiveToolPanel(null); setActiveTab('stories'); },
  };
  const homeItemBadges = {
    my_projects: projectsInProductionCount,
    production_kits: communityKits.length,
    stages: 0,
    tools: 0,
    my_vault: vaultAssets.length,
    fotoplay: 0,
  };
  const homeItemColors = {
    my_projects: 'bg-yellow-400',
    production_kits: 'bg-yellow-300',
    stages: 'bg-yellow-200',
    tools: 'bg-yellow-100',
    my_vault: 'bg-yellow-300',
    fotoplay: 'bg-yellow-300',
  };

  useEffect(() => {
    const mode = searchParams.get('mode');
    const dossierId = searchParams.get('dossier_id');
    const kitPageId = searchParams.get('kit_page_id');
    const blockId = searchParams.get('block_id');
    const episodeId = searchParams.get('episode_id');
    const productionMethod = searchParams.get('production_method');
    const refMediaParam = searchParams.get('reference_media');
    const toolsParam = searchParams.get('recommended_tools');

    if (mode === 'production' && dossierId) {
      setIsInProductionContext(true);
      setProductionMode({ blockId, episodeId, dossierId });

      const loadProductionData = async () => {
        try {
          const [page, dossier] = await Promise.all([
            kitPageId ? base44.entities.DossierPage.get(kitPageId).catch(() => null) : Promise.resolve(null),
            base44.entities.Dossier.get(dossierId).catch(() => null),
          ]);

          if (kitPageId && page) setKitPage(page);
          setDossier(dossier);

          let refMedia = page ? [
            ...(page.kit_characters?.flatMap(c => c.media || []) || []),
            ...(page.kit_sets?.flatMap(s => s.media || []) || []),
            ...(page.kit_costumes?.flatMap(c => c.media || []) || []),
          ].slice(0, 6) : [];

          if (blockId) {
            let epProds = await base44.entities.EpisodeProduction.filter({ dossier_id: dossierId }).catch(() => []);
            if (epProds.length === 0 && kitPageId) {
              epProds = await base44.entities.EpisodeProduction.filter({ episode_page_id: kitPageId }).catch(() => []);
            }
            if (epProds.length > 0) {
              const block = epProds[0].timeline?.find(b => b.id === blockId);
              if (block?.reference_media?.length > 0) {
                const imageMedia = block.reference_media.filter(url => {
                  const lower = url.toLowerCase();
                  return !lower.includes('video') && !lower.includes('mp4') && !lower.includes('webm') && !lower.includes('ogg') && !lower.includes('mov');
                });
                refMedia = [...imageMedia, ...refMedia];
                refMedia = refMedia.filter((url, i, arr) => arr.indexOf(url) === i).slice(0, 10);
              }
            }
          }

          setReferenceMedia(refMedia);
          if (refMediaParam) {
            try { setReferenceMedia(JSON.parse(refMediaParam)); } catch {}
          }
          if (toolsParam) setRecommendedTools(toolsParam.split(',').filter(Boolean));
          const prodMethod = searchParams.get('production_method');
          if (prodMethod) {
            setProductionMethod(prodMethod);
            const stored = sessionStorage.getItem('studio_block_details');
            if (stored) {
              try { setBlockDetails(JSON.parse(stored)); } catch {}
            }
          }
        } catch (err) {
          console.error('Error loading production data:', err);
        }
      };

      loadProductionData();
    }
  }, [searchParams, hasAutoOpenedTool]);

  const closeProductionMode = () => {
    setProductionContext(null);
    setKitPage(null);
    setDossier(null);
    setIsInProductionContext(false);
    setProductionMethod(null);
    setBlockDetails(null);
    setProductionMode(null);
    navigate('/Studio', { replace: true });
  };

  useEffect(() => {
    const toolKey = editingActor !== null ? 'actor' : showVoiceCreator ? 'voice_creator' : showVoiceRecorder ? 'voice' : showAudioUploader ? 'audio_upload' : showDubbingStudio ? 'dubbing' : showTextToSpeech ? 'tts' : showLipSync ? 'lip_sync' : showAnimateImage ? 'animate' : showVideoTools ? 'ai_video' : showFreeTimeline ? 'timeline' : showLayout ? 'layout' : editingSet !== null ? 'set' : pilotStoryTool || (activeToolPanel?.startsWith('lab:') ? activeToolPanel.slice(4) : activeToolPanel) || (activeTab === 'stories' ? 'fotoplay' : activeTab) || 'home';
    const label = STUDIO_SHELL_TOOLS.find(tool => tool.key === toolKey)?.label || ({ home: 'Studio', library: 'Production Kits', audio_upload: 'Audio Uploader', animate: 'Animate Image' }[toolKey]) || toolKey;
    const currentProject = productionMode && kitPage ? dossier : activeKit || (toolKey === 'actor' && editingActor ? editingActor : null);
    setAppContext(prev => ({ ...prev, page: 'My Studio', route_path: '/Studio', section: label, detail: pilotStoryTool ? 'My AI Pilots' : backgroundMode && toolKey === 'actor' ? 'Background Group' : toolKey === 'pitch' ? pitchView : null, tool_key: toolKey, project_name: currentProject?.title || currentProject?.name || currentProject?.character_name || null, project_id: currentProject?.id || (toolKey === 'pitch' ? pitchProjectId : null), asset_id: toolKey === 'shop' ? activeAssetId : null, chapter_id: null }));
  }, [activeTab, activeToolPanel, pilotStoryTool, showVoiceRecorder, showAudioUploader, showDubbingStudio, showTextToSpeech, showVoiceCreator, showVideoTools, showLipSync, showAnimateImage, editingActor, editingSet, backgroundMode, showFreeTimeline, showLayout, productionMode, kitPage, dossier, activeKit, pitchView, pitchProjectId, activeAssetId, setAppContext]);

  const DEFAULT_STUDIO_TABS = [
    { key: 'home', label: 'Home', icon: 'Home', visible: true, order: 0 },
    { key: 'library', label: 'Production Kits', icon: 'Clapperboard', visible: true, order: 1 },
    { key: 'lab', label: 'Stages', icon: 'Theater', visible: true, order: 2 },
    { key: 'tools', label: 'Tools', icon: 'Wrench', visible: true, order: 3 },
    { key: 'stories', label: 'Stories', icon: 'BookOpen', visible: true, order: 4 },
  ];
  const configuredStudioViews = studioSurfaceSetting?.configuration?.studio_views;
  const studioViewsSource = (configuredStudioViews?.length ? configuredStudioViews : DEFAULT_STUDIO_TABS);
  const tabs = DEFAULT_STUDIO_TABS.map((def) => {
    const cfg = studioViewsSource.find((item) => item.key === def.key);
    return cfg ? { ...def, ...cfg } : def;
  })
    .filter((tab) => tab.visible !== false)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((tab) => ({ ...tab, icon: HOME_ICON_MAP[tab.icon] || Home }));

  const activeViewConfig = studioViewsSource.find((item) => item.key === activeTab);
  const activeViewBg = activeViewConfig?.background_image?.trim() ? activeViewConfig.background_image : null;

  const handleJoinProject = (kit) => setActiveKit(kit);

  if (productionMode && kitPage) {
    return (
      <KitProductionRoom
        kitPage={kitPage}
        dossier={dossier}
        onClose={closeProductionMode}
        initialBlockId={productionMode.blockId}
        initialBlockType={null}
        producedMedia={producedMedia}
        onMediaProduced={setProducedMedia}
        referenceMedia={referenceMedia}
        productionMethodFromUrl={productionMethod}
        blockDetailsFromStorage={blockDetails}
      />
    );
  }

  if (activeKit) {
    return <KitAssetViewer kitPage={activeKit} dossier={null} onClose={() => setActiveKit(null)} />;
  }

  const activeShellKey = showVoiceCreator
    ? 'voice_creator'
    : editingActor !== null
      ? 'actor'
      : editingSet !== null
      ? 'set'
      : activeToolPanel?.startsWith?.('lab:')
        ? activeToolPanel.slice(4)
        : activeToolPanel || (showVideoTools ? 'ai_video' : (activeTab === 'stories' ? 'fotoplay' : null));
  const activeShellTitle = studioT('studio.shell.title', 'Sckript Studio');

  const closeAllStudioTools = () => {
    setActiveToolPanel(null);
    setActiveAssetId(null);
    setPitchView('list');
    setPitchProjectId(null);
    setEditingActor(null);
    setEditingSet(null);
    setShowVoiceRecorder(false);
    setShowAudioUploader(false);
    setShowDubbingStudio(false);
    setShowTextToSpeech(false);
    setShowVoiceCreator(false);
    setShowVideoTools(false);
    setVideoInitialMode(null);
    setShowLipSync(false);
    setShowAnimateImage(false);
    setPendingPrompt(null);
    setShowFreeTimeline(false);
    setShowLayout(false);
  };

  const handleShellTool = (tool) => {
    if(user?.role==='admin')writeCreativeWorkspace(user.id,'open',tool.action==='workspace'&&tool.key==='creative_room');
    setPilotStoryTool(null);
    closeAllStudioTools();
    if (tool.action === 'fotoplay') { setActiveTab('stories'); return; }
    if (tool.action === 'workspace') { setActiveToolPanel(tool.key); return; }
    if (tool.action === 'actor') { setEditingActor(false); return; }
    if (tool.action === 'set') { setActiveToolPanel('set'); return; }
    if (tool.action === 'image') { setShowAnimateImage(true); return; }
    if (tool.action === 'video') { setActiveToolPanel(null); setVideoInitialMode(null); setShowVideoTools(true); return; }
    if (tool.action === 'voice') { setShowVoiceRecorder(true); return; }
    if (tool.action === 'dubbing') { setShowDubbingStudio(true); return; }
    if (tool.action === 'tts') { setShowTextToSpeech(true); return; }
    if (tool.action === 'voice_creator') { setShowVoiceCreator(true); return; }
    if (tool.action === 'lip_sync') { setShowLipSync(true); return; }
    if (tool.action === 'animate') { setVideoInitialMode('image'); setShowVideoTools(true); return; }
    if (tool.action === 'ai_video') { setVideoInitialMode(null); setShowVideoTools(true); return; }
    if (tool.action === 'video_ref') { setVideoInitialMode('video'); setShowVideoTools(true); return; }
    if (tool.action === 'timeline') { setActiveToolPanel('timeline'); return; }
    if (tool.action === 'lab') { setActiveToolPanel(`lab:${tool.labTool}`); return; }
    if (tool.action === 'route') { navigate(tool.path); return; }
    if (tool.action === 'layout') { setEditingActor(null); setEditingSet(null); setActiveToolPanel('layout'); return; }
    setActiveToolPanel(tool.key);
  };

  const openPilotStoryTool = (tool) => {
    if (!['actor', 'set', 'compose', 'fotoplay', 'shoot'].includes(tool)) return;
    if (tool === 'actor') {
      setEditingActor(false);
      return;
    }
    if (tool === 'shoot') {
      setShowVideoTools(true);
      return;
    }
    setPilotStoryTool(tool);
  };

  return (
    <UnifiedStudioShell
      activeKey={activeShellKey}
      isAdmin={user?.role === 'admin'}
      onTool={handleShellTool}
      title={activeShellTitle}
      subtitle={studioT('studio.shell.instruction', 'Choose a tool — it uses the full workspace while the toolbar stays available')}
      t={studioT}
      refreshSnapshot={refreshSnapshot}
      refreshState={{
        activeTab, activeToolPanel, pilotStoryTool, activeAssetId, pitchView, pitchProjectId, libraryTab,
        editingActor, backgroundMode, editingSet, showVoiceRecorder, showAudioUploader, showDubbingStudio,
        showTextToSpeech, showVoiceCreator, showVideoTools, videoInitialMode, producedMedia, productionMode,
        targetDossier, targetKitPage, targetBlock, targetEpisodeId, referenceMedia, recommendedTools,
        hasAutoOpenedTool, productionContext, kitPage, dossier, productionMethod, blockDetails,
        isInProductionContext, activeKit, showFreeTimeline, showLipSync, showAnimateImage, showVault,
        showLayout, pendingPrompt,
      }}
      refreshLabel={studioT('studio.refresh', studioLanguage === 'fr' ? 'Actualiser' : 'Refresh')}
      refreshPendingMessage={studioT('studio.refresh.pending_files', studioLanguage === 'fr' ? 'Téléverse les fichiers sélectionnés avant d’actualiser.' : 'Upload or cancel selected files before refreshing.')}
      refreshErrorMessage={studioT('studio.refresh.error', studioLanguage === 'fr' ? 'Impossible de préserver cet espace de travail. Actualisation annulée.' : 'The workspace could not be preserved. Refresh cancelled.')}
    >
      <div className="min-h-[calc(100vh-4rem)] relative" style={activeViewBg ? { backgroundImage: `url(${activeViewBg})`, backgroundSize: 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat' } : undefined}>
      {activeToolPanel === 'creative_room' ? (
        <CreativeRoom key={user?.id} user={user} />
      ) : activeToolPanel === 'dossiers' ? (
        <div className="min-h-[calc(100vh-4rem)] bg-[#202328] px-4 pb-6 md:px-6">
          <DesktopDossierPublishing userEmail={user?.email} />
        </div>
      ) : (
      <>
      {activeViewBg && <div className="absolute inset-0 bg-black/40 pointer-events-none z-0" />}
      <div className="relative z-10">
      {editingActor !== null && !backgroundMode && <CharacterSheetEditor inlineWorkspace embedded key="actor-editor" sheet={editingActor || null} userEmail={user?.email} onOpenBackgroundGroup={() => setBackgroundMode(true)} onClose={() => setEditingActor(null)} />}
      {editingActor === null && showVoiceRecorder && (
        <VoiceRecorder embedded onRecordingComplete={(file_url) => { setProducedMedia({ url: file_url, type: 'audio' }); setShowVoiceRecorder(false); }} onClose={() => setShowVoiceRecorder(false)} productionMethod={isInProductionContext ? productionMethod : null} block={isInProductionContext ? blockDetails?.block : null} character={isInProductionContext ? blockDetails?.character : null} episodePageId={kitPage?.id} blockId={blockDetails?.block?.id} user={user} />
      )}

      {showAudioUploader && (
        <AudioUploader onUploadComplete={(file_url) => { setProducedMedia({ url: file_url, type: 'audio' }); setShowAudioUploader(false); }} onClose={() => setShowAudioUploader(false)} productionMethod={isInProductionContext ? productionMethod : null} block={isInProductionContext ? blockDetails?.block : null} character={isInProductionContext ? blockDetails?.character : null} />
      )}

      {showDubbingStudio && (
        <DubbingStudio embedded onComplete={(file_url) => { setProducedMedia({ url: file_url, type: 'video' }); setShowDubbingStudio(false); }} onClose={() => setShowDubbingStudio(false)} block={isInProductionContext ? blockDetails?.block : null} productionMethod={isInProductionContext ? productionMethod : null} character={isInProductionContext ? blockDetails?.character : null} episodePageId={kitPage?.id} blockId={blockDetails?.block?.id} user={user} />
      )}

      {showVoiceCreator && <VoiceCreator onClose={() => setShowVoiceCreator(false)} />}

      {showTextToSpeech && (
        <TextToSpeech embedded onComplete={(file_url) => { setProducedMedia({ url: file_url, type: 'audio' }); setShowTextToSpeech(false); }} onClose={() => setShowTextToSpeech(false)} productionMethod={isInProductionContext ? productionMethod : null} block={isInProductionContext ? blockDetails?.block : null} character={isInProductionContext ? blockDetails?.character : null} episodePageId={kitPage?.id} blockId={blockDetails?.block?.id} user={user} />
      )}

      {showAnimateImage && (
        <AnimateImage embedded initialPrompt={pendingPrompt} onComplete={(url, type) => { setProducedMedia({ url, type }); setShowAnimateImage(false); setPendingPrompt(null); }} onClose={() => { setShowAnimateImage(false); setPendingPrompt(null); }} episodePageId={kitPage?.id} blockId={blockDetails?.block?.id} user={user} />
      )}

      {showLipSync && (
        <LipSync embedded onComplete={(url, type) => { setProducedMedia({ url, type }); setShowLipSync(false); }} onClose={() => setShowLipSync(false)} episodePageId={kitPage?.id} blockId={blockDetails?.block?.id} user={user} />
      )}

      {showVideoTools && (
        <VideoTools embedded onComplete={(file_url) => { setProducedMedia({ url: file_url, type: 'video' }); setShowVideoTools(false); }} onClose={() => { setShowVideoTools(false); setVideoInitialMode(null); }} recommendedTools={recommendedTools} referenceMedia={referenceMedia} productionMethod={isInProductionContext ? productionMethod : null} block={isInProductionContext ? blockDetails?.block : null} character={isInProductionContext ? blockDetails?.character : null} initialMode={videoInitialMode} episodePageId={kitPage?.id} blockId={blockDetails?.block?.id} user={user} />
      )}

      {!activeShellKey && (
        <div className="min-h-[calc(100vh-3.5rem)] flex items-center justify-center px-6 bg-[#d8d8d3]">
          <div className="max-w-2xl text-center">
            <div className="mx-auto mb-6 w-16 h-16 bg-black text-yellow-400 flex items-center justify-center"><Sparkles size={28} /></div>
            <p className="text-black/45 text-xs font-bold uppercase tracking-[0.28em]">{studioBrandT('studio.brand.name', 'Sckript')}</p>
            <h1 className="mt-3 text-4xl md:text-6xl font-black tracking-tight text-black">{studioT('studio.home.title', 'Creative Studio')}</h1>
            <p className="mt-4 text-sm md:text-base text-black/55">{studioT('studio.home.subtitle', 'Choose a tool from the toolbar to begin.')}</p>
          </div>
        </div>
      )}

      {activeShellKey && activeToolPanel !== 'dossiers' && <div className="px-5 md:px-7 pt-6 pb-5 relative">
        <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="flex items-end justify-between gap-4">
          <div>
            <p className="text-white/45 text-[10px] tracking-[0.22em] uppercase font-bold mb-1">{user?.full_name || 'CREATOR'}</p>
            <h1 className="text-white text-3xl md:text-4xl font-bold tracking-tight">{activeShellKey === 'fotoplay' ? 'SCENORAMA' : studioT(`studio.tool.${activeShellKey}`, STUDIO_SHELL_TOOLS.find((tool) => tool.key === activeShellKey)?.label || 'Studio')}</h1>
          </div>
          <div className="hidden md:flex items-center gap-2 text-white/45 text-xs font-semibold"><FolderOpen size={15} />Creative workspace</div>
        </motion.div>
      </div>}

      {activeTab === 'home' && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="px-5 space-y-3">
          <div className="bg-black rounded-3xl p-6 flex items-center justify-around shadow-xl">
            <div className="text-center"><p className="text-yellow-400 text-4xl font-bold">{actorCount}</p><p className="text-white text-sm font-bold mt-1">Actors</p></div>
            <div className="w-px h-12 bg-white/15" />
            <div className="text-center"><p className="text-yellow-400 text-4xl font-bold">{setCount}</p><p className="text-white text-sm font-bold mt-1">Sets</p></div>
            <div className="w-px h-12 bg-white/15" />
            <div className="text-center"><p className="text-yellow-400 text-4xl font-bold">{vaultAssets.length}</p><p className="text-white text-sm font-bold mt-1">Assets</p></div>
          </div>
          <p className="text-white text-sm font-bold tracking-widest uppercase pt-6">Navigation</p>
          {homeItems.map((item) => (
            <StudioCard key={item.key} icon={HOME_ICON_MAP[item.icon] || Home} iconImage={item.icon_image?.trim() ? item.icon_image : null} title={item.key === 'fotoplay' ? 'SCENORAMA' : item.label} subtitle={item.description} color={homeItemColors[item.key] || 'bg-yellow-300'} badge={homeItemBadges[item.key] || 0} backgroundImage={item.background_image} onClick={homeItemActions[item.key] || (() => {})} />
          ))}
        </motion.div>
      )}

      {activeTab === 'library' && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="px-5">
          <div className="flex items-center gap-3 mb-6">
            <button onClick={() => setLibraryTab('kits')} className={`flex-1 py-4 rounded-2xl text-sm font-bold tracking-wide transition-all shadow-lg ${libraryTab === 'kits' ? 'bg-black text-yellow-400' : 'bg-yellow-300/50 text-black hover:bg-yellow-300'}`}>Kits ({communityKits.length})</button>
          </div>
          {libraryTab === 'kits' && (communityKits.length === 0 ? (
            <EmptyState icon={Film} label="No production kits yet" sub="Community production kits will appear here" />
          ) : (
            <div className="space-y-3">
              {communityKits.map(kit => (
                <motion.div key={kit.id} whileTap={{ scale: 0.98 }} className="bg-black rounded-3xl p-5 cursor-pointer" onClick={() => handleJoinProject(kit)}>
                  <div className="flex items-center gap-4">
                    {kit.cover_image ? <img src={kit.cover_image} alt={kit.title} className="w-16 h-16 rounded-2xl object-cover flex-shrink-0" /> : <div className="w-16 h-16 bg-yellow-400/20 rounded-2xl flex items-center justify-center flex-shrink-0"><Layers size={24} className="text-yellow-400" /></div>}
                    <div className="flex-1 min-w-0"><p className="text-yellow-400 font-bold text-base truncate">{kit.title}</p>{kit.subtitle && <p className="text-yellow-400 text-sm truncate">{kit.subtitle}</p>}<p className="text-yellow-400 text-xs mt-1 font-bold">Tap to open kit →</p></div>
                  </div>
                </motion.div>
              ))}
            </div>
          ))}
        </motion.div>
      )}

      {false && activeTab === 'lab' && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="px-5"><SketchStudio user={user} /></motion.div>}

      {false && activeTab === 'tools' && (
        <LabWorkspace user={user} onOpenActor={() => setEditingActor(false)} onOpenSet={() => setActiveToolPanel('set')} onOpenVoiceRecorder={() => setShowVoiceRecorder(true)} onOpenAudioUploader={() => setShowAudioUploader(true)} onOpenDubbing={() => setShowDubbingStudio(true)} onOpenTTS={() => setShowTextToSpeech(true)} onOpenVideo={(mode) => { setVideoInitialMode(mode || null); setShowVideoTools(true); }} onOpenLipSync={() => setShowLipSync(true)} onOpenAnimateImage={() => { setVideoInitialMode('image'); setShowVideoTools(true); }} onJoinProject={handleJoinProject} onOpenFreeTimeline={() => setShowFreeTimeline(true)} onOpenLayout={() => setShowLayout(true)} hideProjects={true} />
      )}

      {activeTab === 'stories' && <div className={editingActor !== null || activeToolPanel === 'set' ? 'hidden' : undefined}><StoryBlocks user={user} onBack={() => setActiveTab('home')} onOpenActor={() => { setBackgroundMode(false); setEditingActor(false); }} onOpenSet={() => setActiveToolPanel('set')} /></div>}

      {false && activeTab === 'vault' && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="px-5 md:px-7"><VaultSection userEmail={user?.email} onUsePrompt={(text) => { setPendingPrompt(text); setVideoInitialMode('image'); setShowVideoTools(true); }} /></motion.div>
      )}

      {activeToolPanel === 'set' && (
        <div className="absolute inset-0 z-20 bg-[#202328]">
          <StudioWorkspaceTool title={studioT('setdesigner.workspace.brand', 'Set Designer')}><SetDesignerWorkspace userEmail={user?.email} /></StudioWorkspaceTool>
        </div>
      )}

      {activeToolPanel === 'vault' && (
        <div className="absolute inset-0 z-20 bg-[#202328]">
          <StudioWorkspaceTool title={studioT('Vault', 'Vault')}><div className="p-4 md:p-6"><VaultSection userEmail={user?.email} onUsePrompt={(text) => { setPendingPrompt(text); setVideoInitialMode('image'); setShowVideoTools(true); }} /></div></StudioWorkspaceTool>
        </div>
      )}

      {activeToolPanel === 'stages' && (
        <div className="absolute inset-0 z-20 bg-[#202328]">
          <StudioWorkspaceTool title={studioT("stages.title", "Stages")}><div className="p-4 md:p-6"><SketchStudio user={user} /></div></StudioWorkspaceTool>
        </div>
      )}

      {activeToolPanel?.startsWith?.('lab:') && (
        <div className="absolute inset-0 z-20 bg-[#202328]">
          <StudioWorkspaceTool title={['music', 'sound_fx'].includes(activeToolPanel.slice(4)) ? null : (STUDIO_SHELL_TOOLS.find((tool) => tool.key === activeToolPanel.slice(4))?.label || 'Tool')}>
            <div className="p-4 md:p-6">
              <LabWorkspace user={user} directTool={activeToolPanel.slice(4)} directMode={true} onOpenActor={() => { setActiveToolPanel(null); setEditingActor(false); }} onOpenSet={() => setActiveToolPanel('set')} onOpenVoiceRecorder={() => setShowVoiceRecorder(true)} onOpenAudioUploader={() => setShowAudioUploader(true)} onOpenDubbing={() => setShowDubbingStudio(true)} onOpenTTS={() => setShowTextToSpeech(true)} onOpenVideo={(mode) => { setVideoInitialMode(mode || null); setShowVideoTools(true); }} onOpenLipSync={() => setShowLipSync(true)} onOpenAnimateImage={() => { setVideoInitialMode('image'); setShowVideoTools(true); }} onJoinProject={handleJoinProject} onOpenFreeTimeline={() => setShowFreeTimeline(true)} onOpenLayout={() => setShowLayout(true)} hideProjects={true} />
            </div>
          </StudioWorkspaceTool>
        </div>
      )}

      {activeToolPanel === 'timeline' && (
        <div className="absolute inset-0 z-20 bg-black"><KitProductionRoom embedded kitPage={{ id: 'free_timeline', title: 'Free Timeline', kit_characters: [], kit_sets: [], kit_costumes: [] }} dossier={null} onClose={() => { setActiveToolPanel(null); setActiveTab(null); }} producedMedia={producedMedia} onMediaProduced={setProducedMedia} referenceMedia={[]} /></div>
      )}

      {activeToolPanel === 'slide' && <div className="absolute inset-0 z-20 bg-[#202328]"><SlideTool /></div>}

      {activeToolPanel === 'layout' && <div className="absolute inset-0 z-20 bg-zinc-900"><LayoutTool user={user} onClose={() => { setActiveToolPanel(null); setActiveTab(null); }} /></div>}

      {activeToolPanel === 'shop' && (
        <div className="absolute inset-0 z-20 bg-zinc-950">
          {activeAssetId ? <AssetDetail embedded assetId={activeAssetId} onBack={() => setActiveAssetId(null)} /> : <Catalog embedded onOpenAsset={(assetId) => setActiveAssetId(assetId)} />}
        </div>
      )}

      {['generate_3d', 'three_d_shop', 'my_3d_assets'].includes(activeToolPanel) && <div className="absolute inset-0 z-20 bg-[#d8d8d3]"><ThreeDStudio mode={activeToolPanel} /></div>}
      {activeToolPanel === 'blender_bridge' && <div className="relative z-20 min-h-[calc(100vh-4rem)] bg-[#202328]"><BlenderBridgeWorkspace /></div>}

      

      {activeToolPanel === 'ai_pilots' && <div className={editingActor !== null ? 'hidden' : 'absolute inset-0 z-20 bg-black'}>
        <MyAIPilots embedded onOpenStoryTool={openPilotStoryTool} />
        {pilotStoryTool && <div className="fixed bottom-0 left-0 right-0 top-14 z-[700] flex flex-col overflow-y-auto bg-[#202328] lg:left-[var(--studio-toolbar-width)]">
          <div className="sticky top-0 z-40 flex min-h-12 shrink-0 items-center justify-between gap-3 border-b border-white/15 bg-[#17191d] px-4 py-2">
            <span className="text-xs font-bold uppercase tracking-wider text-white">{pilotStoryTool === 'set' ? studioT('Open Set Designer','Set Designer') : pilotStoryTool === 'compose' ? studioT('Open Compose a Scene','Compose a Scene') : pilotStoryTool === 'fotoplay' ? 'SCENORAMA' : studioT('Open Shoot','Shoot')}</span>
            <button type="button" onClick={() => setPilotStoryTool(null)} className="inline-flex items-center gap-2 border border-white/20 px-3 py-2 text-xs font-semibold text-white hover:bg-white/10"><ChevronLeft size={15}/>{studioT('Back to My Story','Back to My Story')}</button>
          </div>
          <div className="min-h-0 flex-1">
            {pilotStoryTool === 'set' && <SetDesignerWorkspace userEmail={user?.email} />}
            {pilotStoryTool === 'compose' && <LabWorkspace user={user} directTool="compose" directMode={true} onOpenActor={() => { setPilotStoryTool(null); setEditingActor(false); }} onOpenSet={() => setPilotStoryTool('set')} onOpenVoiceRecorder={() => setShowVoiceRecorder(true)} onOpenAudioUploader={() => setShowAudioUploader(true)} onOpenDubbing={() => setShowDubbingStudio(true)} onOpenTTS={() => setShowTextToSpeech(true)} onOpenVideo={(mode) => { setVideoInitialMode(mode || null); setShowVideoTools(true); }} onOpenLipSync={() => setShowLipSync(true)} onOpenAnimateImage={() => { setVideoInitialMode('image'); setShowVideoTools(true); }} onJoinProject={handleJoinProject} onOpenFreeTimeline={() => setShowFreeTimeline(true)} onOpenLayout={() => setShowLayout(true)} hideProjects={true} />}
            {pilotStoryTool === 'fotoplay' && <StoryBlocks user={user} onBack={() => setPilotStoryTool(null)} />}
          </div>
        </div>}
      </div>}

      {activeToolPanel === 'ai_connections' && <div className="absolute inset-0 z-20 bg-zinc-950"><AiConnections embedded onClose={() => { setActiveToolPanel(null); setActiveTab('home'); }} /></div>}

      {activeToolPanel === 'pitch' && (
        <div className="absolute inset-0 z-20 bg-zinc-950">
          {pitchView === 'list' && <PitchDecks embedded onNew={() => { setPitchProjectId(null); setPitchView('edit'); }} onEdit={(projectId) => { setPitchProjectId(projectId); setPitchView('edit'); }} onView={(projectId) => { setPitchProjectId(projectId); setPitchView('view'); }} />}
          {pitchView === 'edit' && <PitchDeckEditor embedded projectId={pitchProjectId} onBack={() => setPitchView('list')} onView={() => setPitchView('view')} onProjectCreated={(projectId) => { setPitchProjectId(projectId); }} />}
          {pitchView === 'view' && pitchProjectId && <PitchDeckDetail embedded projectId={pitchProjectId} onBack={() => setPitchView('list')} onEdit={() => setPitchView('edit')} />}
        </div>
      )}

      <AnimatePresence>
        {editingActor !== null && backgroundMode && <BackgroundGroupEditor key="background-group-editor" sheet={null} userEmail={user?.email} onClose={() => setBackgroundMode(false)} />}
      </AnimatePresence>
      </div>
      </>
      )}
      </div>
    </UnifiedStudioShell>
  );
}
