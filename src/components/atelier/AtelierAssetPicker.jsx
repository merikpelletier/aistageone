import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { X, Loader2, Folder, ChevronLeft, ImageOff, Volume2, Check, Bookmark } from 'lucide-react';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { getPlatformLanguage } from '@/lib/translationDictionary';

const folderColors = {
  red: 'bg-red-500/20 border-red-500/40 text-red-400',
  orange: 'bg-orange-500/20 border-orange-500/40 text-orange-400',
  yellow: 'bg-yellow-500/20 border-yellow-500/40 text-yellow-400',
  green: 'bg-green-500/20 border-green-500/40 text-green-400',
  blue: 'bg-blue-500/20 border-blue-500/40 text-blue-400',
  purple: 'bg-purple-500/20 border-purple-500/40 text-purple-400',
  pink: 'bg-pink-500/20 border-pink-500/40 text-pink-400',
};

// Reusable Vault picker for image and audio assets.
// Existing consumers keep the default single-image selection behavior.
export default function AtelierAssetPicker({
  userEmail,
  onSelect,
  onClose,
  mediaType = 'image',
  multiple = false,
  title,
  selectLabel,
}) {
  const t = useStudioTranslation();
  const isFrench = getPlatformLanguage() === 'fr';
  const tr = (fr, en) => t(fr, isFrench ? fr : en);
  const [openFolderId, setOpenFolderId] = useState(null);
  const [selectedAssets, setSelectedAssets] = useState([]);

  const { data: folders = [], isLoading: foldersLoading } = useQuery({
    queryKey: ['vaultFolders', userEmail],
    queryFn: () => base44.entities.VaultFolder.filter({ user_email: userEmail }, 'order'),
    enabled: !!userEmail,
  });

  const { data: assets = [], isLoading: assetsLoading } = useQuery({
    queryKey: ['vaultAssetsForPicker', userEmail, mediaType],
    queryFn: () => base44.entities.VaultAsset.filter({ user_email: userEmail, media_type: mediaType }, '-created_date'),
    enabled: !!userEmail,
  });

  const loading = foldersLoading || assetsLoading;
  const imageMode = mediaType === 'image';

  const assetsFor = (folderId) => {
    if (folderId === 'unfiled') return assets.filter((asset) => !asset.folder_id);
    return assets.filter((asset) => asset.folder_id === folderId);
  };

  const countFor = (folderId) => assetsFor(folderId).length;

  const folderTitle = openFolderId === null
    ? tr('Dossiers', 'Folders')
    : openFolderId === 'unfiled'
      ? tr('Sans dossier', 'Unfiled')
      : (folders.find((folder) => folder.id === openFolderId)?.name || tr('Dossier', 'Folder'));

  const heading = title || (imageMode
    ? tr('Choisir des images dans la Voûte', 'Choose images from your Vault')
    : tr('Choisir un fichier audio dans la Voûte', 'Choose audio from your Vault'));

  const handleAssetSelect = (asset) => {
    if (multiple) {
      setSelectedAssets((current) => current.some((item) => item.id === asset.id)
        ? current.filter((item) => item.id !== asset.id)
        : [...current, asset]);
      return;
    }
    onSelect?.(asset.url, asset);
    onClose?.();
  };

  const confirmMultiple = () => {
    if (!selectedAssets.length) return;
    onSelect?.(selectedAssets.map((asset) => asset.url), selectedAssets);
    onClose?.();
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[120] flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <div className="bg-neutral-950 border border-white/10 rounded-t-3xl sm:rounded-3xl w-full sm:max-w-2xl max-h-[85vh] overflow-hidden flex flex-col" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-center justify-between p-4 border-b border-white/10 gap-3">
          {openFolderId !== null ? (
            <button onClick={() => setOpenFolderId(null)} className="flex items-center gap-1.5 text-white text-sm font-bold hover:opacity-80">
              <ChevronLeft size={18} />
              {tr('Dossiers', 'Folders')}
            </button>
          ) : (
            <p className="text-white font-bold tracking-wide">{heading}</p>
          )}
          {openFolderId !== null && <p className="text-white font-bold tracking-wide truncate flex-1 text-center">{folderTitle}</p>}
          <button onClick={onClose} aria-label={tr('Fermer', 'Close')} className="w-8 h-8 bg-white/10 rounded-full flex items-center justify-center flex-shrink-0">
            <X size={16} className="text-white" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto flex-1">
          {loading ? (
            <div className="flex justify-center py-12"><Loader2 className="animate-spin text-yellow-400" /></div>
          ) : openFolderId === null ? (
            <FolderList
              folders={folders}
              unfiledCount={countFor('unfiled')}
              countFor={countFor}
              onOpen={setOpenFolderId}
              tr={tr}
              emptyIcon={imageMode ? ImageOff : Volume2}
              emptyLabel={imageMode
                ? tr('Aucune image dans la Voûte.', 'No images in your Vault yet.')
                : tr('Aucun fichier audio dans la Voûte.', 'No audio files in your Vault yet.')}
            />
          ) : (
            <AssetGrid
              assets={assetsFor(openFolderId)}
              mediaType={mediaType}
              multiple={multiple}
              selectedIds={selectedAssets.map((asset) => asset.id)}
              onSelect={handleAssetSelect}
              tr={tr}
            />
          )}
        </div>

        {multiple && openFolderId !== null && (
          <div className="flex items-center justify-between gap-3 border-t border-white/10 p-4">
            <span className="text-xs text-white/60">{tr(
              selectedAssets.length === 1 ? '1 image sélectionnée' : `${selectedAssets.length} images sélectionnées`,
              selectedAssets.length === 1 ? '1 image selected' : `${selectedAssets.length} images selected`
            )}</span>
            <button
              type="button"
              onClick={confirmMultiple}
              disabled={!selectedAssets.length}
              className="rounded-lg bg-teal-400 px-4 py-2 text-sm font-bold text-black transition disabled:cursor-not-allowed disabled:opacity-40"
            >
              {selectLabel || tr('Ajouter les images', 'Add selected images')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function FolderList({ folders, unfiledCount, countFor, onOpen, tr, emptyIcon: EmptyIcon, emptyLabel }) {
  const total = folders.reduce((sum, folder) => sum + countFor(folder.id), 0) + unfiledCount;
  if (total === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <EmptyIcon size={32} className="text-white/30 mb-3" />
        <p className="text-white/50 text-sm">{emptyLabel}</p>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      {folders.map((folder) => {
        const color = folderColors[folder.color] || folderColors.blue;
        const count = countFor(folder.id);
        return (
          <button
            key={folder.id}
            onClick={() => onOpen(folder.id)}
            className="w-full flex items-center gap-3 p-3 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 transition-colors"
          >
            <div className={`w-11 h-11 rounded-xl flex items-center justify-center border ${color}`}>
              <Folder size={20} />
            </div>
            <span className="flex-1 text-left text-white font-semibold text-sm truncate">{folder.name}</span>
            <span className="text-white/40 text-xs font-bold">{count}</span>
          </button>
        );
      })}
      {unfiledCount > 0 && (
        <button
          onClick={() => onOpen('unfiled')}
          className="w-full flex items-center gap-3 p-3 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 transition-colors"
        >
          <div className="w-11 h-11 rounded-xl flex items-center justify-center border bg-white/10 border-white/20 text-white/60">
            <Folder size={20} />
          </div>
          <span className="flex-1 text-left text-white font-semibold text-sm truncate">{tr('Sans dossier', 'Unfiled')}</span>
          <span className="text-white/40 text-xs font-bold">{unfiledCount}</span>
        </button>
      )}
    </div>
  );
}

function AssetGrid({ assets, mediaType, multiple, selectedIds, onSelect, tr }) {
  if (assets.length === 0) {
    return <p className="text-white/50 text-sm text-center py-12">{mediaType === 'image'
      ? tr('Aucune image dans ce dossier.', 'No images in this folder.')
      : tr('Aucun fichier audio dans ce dossier.', 'No audio files in this folder.')}</p>;
  }

  if (mediaType === 'audio') {
    return (
      <div className="space-y-2">
        {assets.map((asset) => (
          <div key={asset.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-3">
            <Volume2 size={22} className="shrink-0 text-teal-300" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">{asset.name || tr('Fichier audio', 'Audio file')}</p>
              <audio src={asset.url} controls preload="metadata" className="mt-2 h-9 w-full" />
            </div>
            <button
              type="button"
              onClick={() => onSelect(asset)}
              className="rounded-lg border border-teal-400/50 px-3 py-2 text-xs font-bold text-teal-200 hover:bg-teal-400/10"
            >
              {tr('Choisir', 'Select')}
            </button>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {assets.map((asset) => {
        const selected = selectedIds.includes(asset.id);
        return (
          <button
            key={asset.id}
            type="button"
            onClick={() => onSelect(asset)}
            className={`relative overflow-hidden rounded-lg border bg-white/5 transition-colors ${selected ? 'border-teal-300 ring-2 ring-teal-300/60' : 'border-white/10 hover:border-yellow-400'}`}
            style={{ aspectRatio: '3/4' }}
          >
            <img src={asset.url} alt={asset.name || ''} className="h-full w-full object-cover" />
            {selected && <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-teal-300 text-black"><Check size={15} /></span>}
            {asset.name && <span className="absolute inset-x-0 bottom-0 truncate bg-black/75 px-1 py-1 text-left text-[10px] text-white">{asset.name}</span>}
            {multiple && <span className="absolute left-2 top-2 rounded bg-black/70 p-1 text-white"><Bookmark size={12} /></span>}
          </button>
        );
      })}
    </div>
  );
}
