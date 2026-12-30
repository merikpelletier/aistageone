// Match the player's object-position and transform-origin, including square sources.
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
export function frameBox(ratio, { x, y, zoom }) {
  const w = Math.min(1, 16 / (9 * ratio)) / zoom;
  const h = Math.min(1, 9 * ratio / 16) / zoom;
  return { x: (1 - w) * x / 100, y: (1 - h) * y / 100, w, h };
}
export function dragFrame(ratio, start, dx, dy, resize) {
  const box = frameBox(ratio, start);
  const scale = Math.abs(dx / box.w) > Math.abs(dy / box.h) ? dx / box.w : dy / box.h;
  const zoom = resize ? clamp(start.zoom / Math.max(.01, 1 + scale), 1, MAX_ZOOM) : start.zoom;
  const { w, h } = frameBox(ratio, { ...start, zoom });
  const position = (v, size) => size >= 1 ? 50 : clamp(100 * v / (1 - size), 0, 100);
  return { zoom, x: position(box.x + (resize ? 0 : dx), w), y: position(box.y + (resize ? 0 : dy), h) };
}

export const MAX_ZOOM = 8;
export const shotZoom = { wide:1, medium:2, dialogue:3, closeup:5, reaction:4, action:1.6, insert:6 };

// Player coordinates are percentages of the available travel, not image coordinates.
export function centeredZoom(ratio, box, zoom) {
  const {w,h}=frameBox(ratio,{x:50,y:50,zoom});
  const position=(center,size)=>size>=1?50:clamp(100*(center-size/2)/(1-size),0,100);
  return {x:position(box.x+box.w/2,w),y:position(box.y+box.h/2,h),zoom};
}
