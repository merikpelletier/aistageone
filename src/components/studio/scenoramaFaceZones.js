// Coordinates are fractions of the unframed source, independent of player zoom.
const bound = (n, max = 1) => Math.max(0, Math.min(n, max));

export function editFace({ mode, start, box }, point) {
  const x = bound(point.x), y = bound(point.y);
  if (mode === 'move') return {
    ...box, x: bound(box.x + x - start.x, 1 - box.w),
    y: bound(box.y + y - start.y, 1 - box.h),
  };
  const origin = mode === 'resize' ? box : start;
  return {
    x: Math.min(x, origin.x), y: Math.min(y, origin.y),
    w: Math.abs(x - origin.x), h: Math.abs(y - origin.y),
  };
}

export function planFaces(panel, cast) {
  const data = panel?.face_zones;
  if (!panel?.image_url || panel.frame_type === 'establishing' ||
      data?.source !== panel.image_url || !Array.isArray(data.roles)) return [];
  return data.roles.filter(role => cast.some(c => c.id === role?.id) &&
    (role.hidden || (role.box && ['x','y','w','h'].every(k => Number.isFinite(role.box[k])) &&
      role.box.x >= 0 && role.box.y >= 0 && role.box.w > 0 && role.box.h > 0 &&
      role.box.x + role.box.w <= 1.000001 && role.box.y + role.box.h <= 1.000001)));
}

export function countFaces(project) {
  const counts = new Map();
  for (const act of project.chapters) for (const segment of act.segments) {
    const cast = project.characters.filter(c => segment.character_ids?.includes(c.id));
    for (const panel of (segment.comic_panels || []).slice(0, segment.visual_format === 'single' ? 1 : segment.comic_panel_count ?? 3)) {
      for (const role of planFaces(panel, cast)) {
        if (!role.hidden) counts.set(role.id, (counts.get(role.id) || 0) + 1);
      }
    }
  }
  return counts;
}
