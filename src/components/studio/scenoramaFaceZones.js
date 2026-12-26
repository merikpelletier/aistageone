// Coordinates are fractions of the unframed source, independent of player zoom.
const bound = (n, max = 1) => Math.max(0, Math.min(n, max));

export function editFace({ mode, start, box }, point) {
  const x = bound(point.x), y = bound(point.y);
  if (mode === 'move') return {
    ...box, x: bound(box.x + x - start.x, 1 - box.w),
    y: bound(box.y + y - start.y, 1 - box.h),
  };
  const origin = mode === 'resize' ? box : { x: bound(start.x), y: bound(start.y) };
  return {
    x: Math.min(x, origin.x), y: Math.min(y, origin.y),
    w: Math.abs(x - origin.x), h: Math.abs(y - origin.y),
  };
}

// A later segment cast change must not discard work on already marked shots.
export function shotCast(panel, segmentCast, projectCast) {
  const data = panel?.face_zones;
  if (!panel?.image_url || panel.frame_type === 'establishing' ||
      data?.source !== panel.image_url || !Array.isArray(data.roles)) return segmentCast;
  const ids = new Set(data.roles.map(r => r?.id));
  return [...segmentCast, ...projectCast.filter(c => ids.has(c.id) && !segmentCast.some(a => a.id === c.id))];
}

function visibleBox(box) {
  if (!box || !['x','y','w','h'].every(k => Number.isFinite(box[k]))) return null;
  const {x,y,w,h} = box;
  // Legacy pointer starts can be a fraction of a pixel outside the image.
  if (w <= 0 || h <= 0 || x < -.01 || y < -.01 || x+w > 1.01 || y+h > 1.01) return null;
  if (x >= 0 && y >= 0 && x+w <= 1 && y+h <= 1) return box;
  const width = bound(x+w) - bound(x), height = bound(y+h) - bound(y);
  return width > 0 && height > 0 ? {x:bound(x),y:bound(y),w:width,h:height} : null;
}

export function planFaces(panel, cast) {
  const data = panel?.face_zones;
  if (!panel?.image_url || panel.frame_type === 'establishing' ||
      data?.source !== panel.image_url || !Array.isArray(data.roles)) return [];
  return data.roles.flatMap(role => {
    if (!cast.some(c => c.id === role?.id)) return [];
    if (role.hidden) return [{id:role.id,hidden:true}];
    const box = visibleBox(role.box);
    return box ? [{id:role.id,box}] : [];
  });
}

export function countFaces(project) {
  const counts = new Map();
  for (const act of project.chapters) for (const segment of act.segments) {
    const cast = project.characters.filter(c => segment.character_ids?.includes(c.id));
    for (const panel of (segment.comic_panels || []).slice(0, segment.visual_format === 'single' ? 1 : segment.comic_panel_count ?? 3)) {
      for (const role of planFaces(panel, shotCast(panel, cast, project.characters))) {
        if (!role.hidden) counts.set(role.id, (counts.get(role.id) || 0) + 1);
      }
    }
  }
  return counts;
}
