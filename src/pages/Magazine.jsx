import { dossiersForLanguage, getPlatformLanguage } from '@/lib/translationDictionary';
import React, { useState, useRef, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { resolveAppearance,appearanceStyle } from '@/lib/dossierAppearance';
import DossierViewer from '@/components/DossierViewer';
import { recordDossierView } from '@/lib/dossierEngagement';
import DossierCoverActions from '@/components/DossierCoverActions';
import { Info, LayoutGrid } from 'lucide-react';
import DossierEditorialPresentation from '@/components/DossierEditorialPresentation';
import { useSearchParams, Link } from 'react-router-dom';
import { useAppContext } from '@/lib/AppContext';

function escapeAudioUrl(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function addPageAudioToViewer(pages = []) {
  return pages.map((page) => {
    if (!page?.audio_url) return page;

    const audioMarkup = `
      <div data-dossier-page-audio="true" style="position:relative;z-index:60;width:min(520px,calc(100vw - 48px));margin:18px auto 0;pointer-events:auto;">
        <audio controls preload="metadata" style="display:block;width:100%;" src="${escapeAudioUrl(page.audio_url)}"></audio>
      </div>
    `;

    return {
      ...page,
      content: [page.content || '', audioMarkup].filter(Boolean).join('\n'),
    };
  });
}

export default function Magazine() {
  const { setAppContext } = useAppContext();
  const [searchParams] = useSearchParams();
  const dossierId = searchParams.get('dossier');

  const { data: magazineSettings } = useQuery({
    queryKey: ['admin-surface-runtime', 'page', 'Magazine'],
    queryFn: async () => {
      const { data } = await base44.functions.invoke('admin-pages-tools', { action: 'runtime' });
      return (data?.settings || []).find((item) => item.surface_type === 'page' && item.surface_key === 'Magazine') || null;
    },
    staleTime: 60_000,
  });
  const magazineSectionDefaults = {
    cover_text: { visible: true, order: 0 },
    cover_actions: { visible: true, order: 1 },
    navigation_hints: { visible: true, order: 2 },
    dossier_indicators: { visible: true, order: 3 },
  };
  const magazineSections = (magazineSettings?.configuration?.magazine_sections || []).reduce(
    (map, item) => ({ ...map, [item.key]: { visible: item.visible !== false, order: Number(item.order ?? 0) } }),
    magazineSectionDefaults
  );
  
  const [currentDossierIndex, setCurrentDossierIndex] = useState(0);
  const [viewingDossier, setViewingDossier] = useState(null);
  const [editorialOpen, setEditorialOpen] = useState(false);
  const [lockedDossier, setLockedDossier] = useState(null);
  // True landscape: width significantly larger than height (ratio > 1.2), not just a wide tablet in portrait
  const [isLandscape, setIsLandscape] = useState(window.innerWidth / window.innerHeight > 1.2);
  const touchStartY = useRef(0);
  const touchEndY = useRef(0);
  const hasInitialized = useRef(false);

  const { data: dossiers = [], isLoading } = useQuery({
    queryKey: ['dossiers', 'published'],
    select: rows => dossiersForLanguage(rows, getPlatformLanguage()),
    queryFn: () => base44.entities.Dossier.filter({ status: 'published' }, 'order', 200),
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    if (!hasInitialized.current && dossiers.length > 0 && dossierId) {
      const index = dossiers.findIndex(d => d.id === dossierId);
      if (index !== -1) {
        setCurrentDossierIndex(index);
      }
      hasInitialized.current = true;
    }
  }, [dossiers.length]);

  const { data: allPages = [] } = useQuery({
    queryKey: ['dossierPages'],
    queryFn: () => base44.entities.DossierPage.list('order', 500),
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

  const handleTouchStart = (e) => {
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchMove = (e) => {
    touchEndY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = () => {
    const diff = touchStartY.current - touchEndY.current;
    if (Math.abs(diff) > 50) {
      if (diff > 0 && currentDossierIndex < dossiers.length - 1) {
        setCurrentDossierIndex(currentDossierIndex + 1);
      } else if (diff < 0 && currentDossierIndex > 0) {
        setCurrentDossierIndex(currentDossierIndex - 1);
      }
    }
  };

  const handleKeyDown = (e) => {
    if (viewingDossier) return;
    if (e.key === 'ArrowDown' && currentDossierIndex < dossiers.length - 1) {
      setCurrentDossierIndex(currentDossierIndex + 1);
    } else if (e.key === 'ArrowUp' && currentDossierIndex > 0) {
      setCurrentDossierIndex(currentDossierIndex - 1);
    }
  };

  useEffect(() => {
    const handler = (e) => handleKeyDown(e);
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [currentDossierIndex, viewingDossier, dossiers.length]);

  useEffect(() => {
    const handleResize = () => setIsLandscape(window.innerWidth / window.innerHeight > 1.2);
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
    };
  }, []);

  // Broadcast Magazine context
  useEffect(() => {
    const current = dossiers[currentDossierIndex];
    setAppContext({
      page: 'Magazine',
      section: viewingDossier ? `Reading dossier: ${viewingDossier.title}` : `Browsing covers (${currentDossierIndex + 1}/${dossiers.length})`,
      detail: current && !viewingDossier ? `Current cover: ${current.title}${current.subtitle ? ' — ' + current.subtitle : ''}` : null,
    });
  }, [currentDossierIndex, viewingDossier, dossiers.length]);

  const openDossier = async (dossier) => {
    if (dossier?.access_level === 'subscribers') {
      let allowed = false;
      try {
        const isAuth = await base44.auth.isAuthenticated();
        if (isAuth) {
          const me = await base44.auth.me();
          const isOwner = me?.email?.toLowerCase() === dossier?.submitted_by_email?.toLowerCase();
          if (isOwner) {
            allowed = true;
          } else if (dossier?.submitted_by_email) {
            const result = await base44.functions.invoke('creator-subscriptions', {
              action: 'subscription-status',
              creator_email: dossier.submitted_by_email,
            });
            allowed = Boolean(result.data?.active);
          }
        }
      } catch {
        allowed = false;
      }
      if (!allowed) {
        setLockedDossier(dossier);
        return;
      }
    }

    const dossierPages = await base44.entities.DossierPage.filter({ dossier_id: dossier.id }, 'order');
    const freshPages = dossierPages.filter(page => page.page_type !== 'editorial_presentation');
    setViewingDossier({ ...dossier, pages: freshPages });
    if(freshPages?.some(p=>!p.is_hidden_from_public))recordDossierView(dossier.id);
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-neutral-900 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-white/30 border-t-white rounded-full animate-spin" />
      </div>
    );
  }

  if (dossierId && !dossiers.some(row => row.id === dossierId)) {
    return <div className="min-h-screen bg-neutral-900 flex items-center justify-center text-white">
      {getPlatformLanguage() === 'fr' ? 'Cette publication est indisponible en français.' : 'This publication is unavailable in English.'}
    </div>;
  }

  if (dossiers.length === 0) {
    return (
      <div className="min-h-screen bg-neutral-900 flex flex-col items-center justify-center text-center p-8">
        <h1 className="text-white text-3xl font-extralight tracking-widest mb-4">
          <span className="text-teal-400">THE WISE PIG</span>
        </h1>
        <p className="text-gray-300 text-sm">Coming soon...</p>
      </div>
    );
  }

  const currentDossier = dossiers[currentDossierIndex];
  const editorialPage = allPages.find(page => page.dossier_id === currentDossier?.id && page.page_type === 'editorial_presentation');
  const hasEditorialPresentation = Boolean(editorialPage || currentDossier?.description);

  const activeCoverVideo = isLandscape
    ? (currentDossier?.cover_video_landscape || currentDossier?.cover_video)
    : currentDossier?.cover_video;
  const activeCoverImage = isLandscape
    ? (currentDossier?.cover_image_landscape || currentDossier?.cover_image)
    : currentDossier?.cover_image;

  return (
    <div
      className="min-h-screen bg-neutral-900 pb-16"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      {/* Dossier Cover */}
      <AnimatePresence mode="wait">
        <motion.div
          key={currentDossier?.id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className={`magazine-cover bg-black ${resolveAppearance(currentDossier?.appearance)?'dossier-themed':''}`}
          style={appearanceStyle(resolveAppearance(currentDossier?.appearance))}
          onClick={() => openDossier(currentDossier)}
        >
          {hasEditorialPresentation && (
            <button
              type="button"
              onClick={(event) => { event.stopPropagation(); setEditorialOpen(true); }}
              aria-label="Dossier information"
              title="Dossier information"
              className="dossier-nav absolute right-5 z-30 flex h-11 w-11 items-center justify-center shadow-lg transition-colors"
              style={{ top: 'calc(76px + env(safe-area-inset-top))' }}
            >
              <Info size={20} className="text-white" />
            </button>
          )}

          {/* Content Library shortcut — kept on the left, clear of the app control bar */}
          <Link
            to="/Index"
            onClick={(e) => e.stopPropagation()}
            aria-label="Content Library"
            title="Content Library"
            className="dossier-nav absolute left-5 z-30 w-11 h-11 flex items-center justify-center shadow-lg transition-colors"
            style={{ top: 'calc(76px + env(safe-area-inset-top))' }}
          >
            <LayoutGrid size={20} className="text-white" />
          </Link>

          {/* Cover Image/Video */}
          {activeCoverVideo ? (
            <video
              src={activeCoverVideo}
              autoPlay
              loop
              muted
              playsInline
              className="absolute inset-0 w-full h-full object-cover"
            />
          ) : activeCoverImage ? (
            <img
              src={activeCoverImage}
              alt=""
              className="absolute inset-0 w-full h-full object-contain"
            />
          ) : (
            <div className="absolute inset-0 bg-black" />
          )}

          {/* Classification + language — always visible on the cover */}
          {(currentDossier?.content_rating || currentDossier?.default_language || currentDossier?.original_language) && (
            <div
              className="absolute top-[60px] right-4 z-[60] flex items-center gap-2 lg:top-5 lg:right-[calc(50%-330px)] lg:gap-1.5"
              onClick={(e) => e.stopPropagation()}
            >
              {currentDossier?.content_rating && (
                <div
                  className="dossier-cover-badge min-w-[52px] h-9 px-3 flex items-center justify-center border border-white bg-black text-white text-xs font-black tracking-[0.12em] uppercase lg:min-w-[44px] lg:h-8 lg:px-2 lg:text-[10px]"
                  aria-label={`Content rating ${currentDossier.content_rating}`}
                >
                  {currentDossier.content_rating === 'all' ? 'ALL' : currentDossier.content_rating}
                </div>
              )}
              {(currentDossier?.default_language || currentDossier?.original_language) && (
                <div
                  className="dossier-cover-badge h-9 px-3 flex items-center justify-center border border-white bg-black text-white text-xs font-black tracking-[0.12em] uppercase lg:h-8 lg:px-2 lg:text-[10px]"
                  aria-label={`Language ${currentDossier.default_language || currentDossier.original_language}`}
                >
                  {({
                    en: 'EN',
                    fr: 'FR',
                    es: 'ES',
                    English: 'EN',
                    Français: 'FR',
                    French: 'FR',
                    Español: 'ES',
                    Spanish: 'ES',
                  })[currentDossier.default_language || currentDossier.original_language] || String(currentDossier.default_language || currentDossier.original_language).toUpperCase()}
                </div>
              )}
            </div>
          )}

          {/* Content */}
          {magazineSections.cover_text.visible && !currentDossier?.hide_text_on_cover && (
            <div className="absolute top-[108px] left-0 right-0 px-6 lg:top-16 lg:left-1/2 lg:right-auto lg:w-[620px] lg:max-w-[calc(100vw-80px)] lg:-translate-x-1/2 lg:px-4">
              <motion.h1
                initial={{ y: 20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.2 }}
                className="text-white text-4xl md:text-6xl font-black tracking-wide mb-3 drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)] lg:text-3xl lg:mb-2"
              >
                {currentDossier?.title}
              </motion.h1>
              {currentDossier?.subtitle && (
                <motion.p
                  initial={{ y: 20, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ delay: 0.3 }}
                  className="text-white text-lg font-light lg:text-sm"
                >
                  {currentDossier.subtitle}
                </motion.p>
              )}
              {currentDossier?.author_name && (
                <motion.p
                  initial={{ y: 20, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ delay: 0.4 }}
                  className="text-white text-sm mt-4 tracking-wide lg:text-xs lg:mt-2"
                >
                  By {currentDossier.author_name}
                </motion.p>
              )}
            </div>
          )}

          {/* Tap to read indicator */}
          <div className="absolute bottom-8 left-1/2 -translate-x-1/2 lg:bottom-5">
            <motion.button
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 }}
              onClick={(e) => { e.stopPropagation(); openDossier(currentDossier); }}
              className="group flex items-center gap-3 rounded-full px-7 py-3.5 transition-all lg:gap-2 lg:px-5 lg:py-2.5"
              style={{ background: 'rgba(255,255,255,0.90)', color: '#111', border: '1px solid rgba(0,0,0,0.18)', boxShadow: '0 4px 18px rgba(0,0,0,0.30)', backdropFilter: 'blur(10px)', fontWeight: 700 }}
            >
              <span className="text-sm tracking-[0.2em] uppercase lg:text-xs">Explore</span>
              <span className="group-hover:translate-x-1 transition-transform text-base lg:text-sm">→</span>
            </motion.button>
          </div>

          {/* Cover Actions */}
          {magazineSections.cover_actions.visible && !activeCoverVideo && (
            <div onClick={(e) => e.stopPropagation()}>
              <DossierCoverActions dossierId={currentDossier?.id} />
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      {/* Subscribers-only access prompt */}
      {lockedDossier && (
        <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-5" onClick={() => setLockedDossier(null)}>
          <div className="w-full max-w-md bg-neutral-950 border border-white/15 p-6" onClick={(e) => e.stopPropagation()}>
            <p className="text-red-500 text-xs font-bold uppercase tracking-[0.2em] mb-3">Subscribers only</p>
            <h2 className="text-white text-2xl font-light">{lockedDossier.title}</h2>
            <p className="text-white/60 text-sm mt-3 leading-relaxed">
              This publication is reserved for annual subscribers of {lockedDossier.author_name || 'this creator'}.
            </p>
            <div className="flex gap-2 mt-6">
              <button
                onClick={() => setLockedDossier(null)}
                className="flex-1 py-3 border border-white/20 text-white"
              >
                Back
              </button>
              {lockedDossier.submitted_by_email && (
                <Link
                  to={`/MemberDashboard?email=${encodeURIComponent(lockedDossier.submitted_by_email)}`}
                  className="flex-1 py-3 bg-white text-black font-semibold text-center"
                >
                  View subscription
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      {currentDossier && (
        <DossierEditorialPresentation
          open={editorialOpen}
          onOpenChange={setEditorialOpen}
          dossier={currentDossier}
          page={editorialPage}
        />
      )}

      {/* Dossier Viewer */}
      {viewingDossier && viewingDossier.pages?.length > 0 && (
        <DossierViewer
          pages={addPageAudioToViewer(viewingDossier.pages)}
          dossier={viewingDossier}
          onClose={() => setViewingDossier(null)}
        />
      )}
    </div>
  );
}
