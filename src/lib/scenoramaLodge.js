import { countFaces } from '../components/studio/scenoramaFaceZones.js';

// The publication stores chapter and segment IDs in each block. Titles and
// character IDs may coincide across projects, notably translated editions.
export function publishedLodgeProjects(dossierId, projects, stories) {
  if (!dossierId) return [];
  const editions = stories.filter(s => s.dossier_id === dossierId && s.is_published && s.blocks?.length);
  const linked = projects.flatMap(project => {
    if (!project.id || project.published_dossier_id !== dossierId) return [];
    const ids = new Set(project.chapters.flatMap(c => c.segments.map(s => c.id + '-' + s.id)));
    const matches = editions.filter(s => s.blocks.every(b => ids.has(b.id)));
    if (!matches.length) return [];
    const published = new Set(matches.flatMap(s => s.blocks.map(b => b.id)));
    const chapters = project.chapters.map(c => ({...c,
      segments:c.segments.filter(s => published.has(c.id + '-' + s.id)),
    }));
    return [{id:project.id,title:project.title,cast:lodgeCast({...project,chapters})}];
  });
  // Never present a choice of projects in one dressing room.
  return linked.length === 1 ? linked : [];
}

// Persist only producer-approved display data. Never copy the project or player captures.
export function lodgeCast(project) {
  const counts = countFaces(project);
  const lines = new Map();
  const used = new Set(counts.keys());
  for (const chapter of project.chapters) for (const segment of chapter.segments) {
    for (const id of segment.character_ids || []) used.add(id);
    for (const box of segment.text_boxes || []) {
      if (box.speaker_id && box.text?.trim()) lines.set(box.speaker_id, (lines.get(box.speaker_id) || 0) + 1);
    }
  }
  return project.characters.filter(c => c.id && c.name && (used.has(c.id) || lines.has(c.id))).map(c => ({
    id:c.id, name:c.name, ...(c.description?.trim?.() ? {description:c.description.trim().slice(0,2000)} : {}), portrait:c.image_url || '', appearances:counts.get(c.id) || 0,
    lines:lines.get(c.id) || 0,
  }));
}

// Read old role-based drafts without mutating them. Each item now belongs to the project.
export function sharedLodge(room) {
  if (!room?.projectId || !Array.isArray(room.roles)) return room;
  const options = [];
  const ids = new Set();
  const add = item => {
    if (!item) return;
    const {required, ...look} = item;
    const base = look.id || 'look';
    let suffix = 0;
    if (ids.has(look.id) && options.some(o => o.id === look.id && o.kind === look.kind &&
        o.name === look.name && o.image === look.image)) return;
    while (!look.id || ids.has(look.id)) look.id = base + '-' + (++suffix);
    ids.add(look.id);
    options.push(look);
  };
  room.options?.forEach(add);
  const roles = room.roles.map(({options: legacy, ...role}) => {
    legacy?.forEach(add);
    return role;
  });
  return {...room, roles, options};
}

export function prepareLodge(projectId, cast, previous = {}) {
  previous = previous.projectId === projectId ? sharedLodge(previous) : {};
  const roles = cast.map(c => {
    const old = previous.roles?.find(role => role.id === c.id);
    return { playable:true, intro:c.description || '', ...old, id:c.id, name:c.name,
      portrait:old?.customPortrait ? old.portrait : c.portrait };
  });
  // Keep work on formerly listed roles, but do not offer them to players.
  for (const old of previous.roles || []) {
    if (!roles.some(r => r.id === old.id)) roles.push({...old,playable:false});
  }
  return {options:[],...previous,projectId,roles,enabled:true};
}

export function lodgeMedia(value) {
  const urls = [value?.backdrop, value?.texture, value?.ambience];
  if (Array.isArray(value?.options)) for (const option of value.options) urls.push(option?.image);
  if (Array.isArray(value?.roles)) for (const role of value.roles) {
    urls.push(role?.portrait);
    if (Array.isArray(role?.options)) for (const option of role.options) urls.push(option?.image);
  }
  return [...new Set(urls.filter(url => typeof url === 'string' && /^https?:\/\//i.test(url)))].sort();
}

export function matchesLook(item, query, category='') {
  const normalize = value => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const text = normalize([category,item.name,item.description,...(item.keywords || [])].join(' '));
  return normalize(query).trim().split(/\s+/).every(word=>text.includes(word));
}
