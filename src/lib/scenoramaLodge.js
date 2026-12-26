import { countFaces } from '../components/studio/scenoramaFaceZones.js';

// Persist only producer-approved display data. Never copy the project or player captures.
export function lodgeCast(project) {
  const counts = countFaces(project);
  const lines = new Map();
  for (const chapter of project.chapters) for (const segment of chapter.segments) {
    for (const box of segment.text_boxes || []) {
      if (box.speaker_id && box.text?.trim()) lines.set(box.speaker_id, (lines.get(box.speaker_id) || 0) + 1);
    }
  }
  return project.characters.filter(c => c.id && c.name).map(c => ({
    id:c.id, name:c.name, portrait:c.image_url || '', appearances:counts.get(c.id) || 0,
    lines:lines.get(c.id) || 0,
  }));
}

export function prepareLodge(projectId, cast, previous = {}) {
  const roles = cast.map(c => {
    const old = previous.roles?.find(role => role.id === c.id);
    return { playable:true, intro:'', options:[], ...old, id:c.id, name:c.name,
      portrait:old?.customPortrait ? old.portrait : c.portrait };
  });
  // Keep work on formerly listed roles, but do not offer them to players.
  for (const old of previous.roles || []) {
    if (!roles.some(r => r.id === old.id)) roles.push({...old,playable:false});
  }
  return {...previous,projectId,roles,enabled:true};
}

export function lodgeMedia(value) {
  const urls = [value?.backdrop, value?.texture, value?.ambience];
  if (Array.isArray(value?.roles)) for (const role of value.roles) {
    urls.push(role?.portrait);
    if (Array.isArray(role?.options)) for (const option of role.options) urls.push(option?.image);
  }
  return [...new Set(urls.filter(url => typeof url === 'string' && /^https?:\/\//i.test(url)))].sort();
}
