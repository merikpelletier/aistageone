export const formats = [
  ['dialogue','Dialogue','Dialogue','chest-up speaking shot'],
  ['reaction','Réaction','Reaction','chest-up silent reaction'],
  ['close','Gros plan','Close-up','close-up, entire head and neck'],
  ['medium','Plan moyen','Medium shot','waist up'],
  ['full','Plein pied','Full length','head to toe, include both feet'],
];
export const angles = [
  ['front','Face','Front','front view'],
  ['left','Trois quarts gauche','Three-quarter left','three-quarter view facing screen left'],
  ['right','Trois quarts droite','Three-quarter right','three-quarter view facing screen right'],
  ['profileLeft','Profil gauche','Left profile','profile facing screen left'],
  ['profileRight','Profil droit','Right profile','profile facing screen right'],
  ['back','Dos','Back','seen from behind'],
];
export function actorRefs(actor) {
  return [...new Set([actor.active_look_reference_url,actor.image_url,...(actor.look_reference_images||[]),
    ...(actor.reference_images||[])].map(r=>typeof r==='string'?r:r?.url).filter(Boolean))];
}

export function actorRequest(actor, direction, look) {
  const refs=actorRefs(actor);
  const identity=actor.image_url || refs[0];
  const images=[...new Set([identity,look].filter(Boolean))];
  if (!identity || !refs.includes(look)) throw Error('Missing actor reference');
  const prompt=[
    'One photorealistic film actor isolated as a cutout with real transparent alpha. No scenery, furniture, floor, shadows on a surface, text, grid, border or other people. Leave transparent space around hair and silhouette. Preserve fine hair edges.',
    'Reference 1 defines the exact identity, facial features and age of '+actor.name+'.',
    'Use the wardrobe and styling of reference '+images.length+'. Preserve identity when changing pose.',
    actor.description && 'Character continuity: '+actor.description.slice(0,2500),
    'Framing: '+formats.find(f=>f[0]===direction.shot)[3]+'. Camera: '+angles.find(a=>a[0]===direction.angle)[3]+'.',
    ...['pose','gaze','expression','costume','lighting','action'].filter(k=>direction[k]?.trim()).map(k=>k+': '+direction[k].trim()),
  ].filter(Boolean).join('\n');
  return {prompt, reference_image_urls:images, resolution:'2K', aspect_ratio:direction.shot==='full'?'2:3':'1:1',
    transparent_background:true, output_format:'png'};
}

// Character IDs are local to the production. Never write chapters or montage here.
export function addActorShot(characters,id,shot) {
  if (!characters.some(c=>c.id===id) || !shot.id || !shot.image_url || !shot.transparent_background)
    throw Error('Invalid actor shot');
  return characters.map(c=>{
    if (c.id!==id) return c;
    const shots=c.actor_shots || [];
    if (shots.some(s=>s.id===shot.id)) return c;
    return {...c,actor_shots:[...shots,shot]};
  });
}
