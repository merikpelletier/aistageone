export const mimSections = [
  {
    section_key: 'mim', sort_order: 33, is_active: false, media_type: 'image',
    eyebrow: 'MIM', title: 'Share your publication with a single link',
    body: 'Bring text, illustrations, narration and video together in one publication. Readers can open a free public MIM without creating an account. Update your work and keep the same link.',
    button_1_label: 'Pre-register as an author', button_1_url: '#pre-register',
    fr_content: {
      eyebrow: 'MIM', title: 'Partagez votre publication avec un seul lien',
      body: 'Réunissez textes, illustrations, narration et vidéos dans une même publication. Vos lecteurs peuvent ouvrir un MIM public gratuit sans créer de compte. Vous pouvez mettre votre œuvre à jour en conservant le même lien.',
      button_1_label: 'Me préinscrire comme auteur',
    },
  },
  {
    section_key: 'microcommunities', sort_order: 36, is_active: false, media_type: 'image',
    eyebrow: 'Coming soon', title: 'Microcommunities',
    body: 'A book club, a classroom or a neighbourhood newspaper could have its own discussion space. Our goal is to let you choose who joins the conversation while keeping your publication open to readers.',
    button_1_label: 'Pre-register', button_1_url: '#pre-register',
    fr_content: {
      eyebrow: 'À venir', title: 'Microcommunautés',
      body: 'Un cercle de lecture, une classe ou un journal de quartier pourra avoir son propre espace de discussion. Notre objectif est de vous laisser choisir qui participe aux échanges tout en gardant votre publication accessible au public.',
      button_1_label: 'Me préinscrire',
    },
  },
];

export function missingMimSections(rows, propertyKey) {
  if (propertyKey) return [];
  return mimSections.filter(section => !rows.some(row => row.section_key === section.section_key));
}

// An image uploaded as a poster can stand alone until a primary media file is selected.
export function mimLandingMedia(item, language) {
  const poster = (language === 'fr' && item.fr_content?.poster_url?.trim()) || item.poster_url?.trim();
  if (item.media_url?.trim()) return poster ? {...item, poster_url:poster} : item;
  return poster ? {...item, media_type:'image', media_url:poster} : null;
}

export function landingMediaDraft(record, french=false) {
  const draft = french ? record.fr_content || {} : record;
  if (!mimSections.some(row=>row.section_key===record.section_key)) return draft;
  if ((draft.media_type || record.media_type || 'image') !== 'image' || !draft.poster_url) return draft;
  return {...draft,media_url:draft.media_url || draft.poster_url,poster_url:''};
}
