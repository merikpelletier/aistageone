// Count only visible content. Use the existing location list, including individual
// sheets of a novel, rather than the number of records in dossier_page.
export function readingPoint(locations, location) {
  if (!location) return null;
  const index = locations.findIndex(item => item.key === location.key);
  if (index < 0) return null;
  return { chapter: location.chapter, percent: Math.max(1, Math.floor(100 * (index + 1) / locations.length)) };
}

export function readingClock(send, now = () => performance.now()) {
  let start = null, until = 0, point = null, furthest = null;
  const flush = () => {
    if (start === null) return;
    const time = now();
    const ms = Math.max(0, Math.min(30000, Math.floor(Math.min(until,time) - start)));
    if (ms) send({ ...furthest, ms });
    start = time >= until ? null : time;
    furthest = point;
  };
  const pause = () => { flush(); start = null; };
  const activity = () => {
    if (!point) return;
    const time = now();
    if (time >= until) pause();
    if (start === null) {
      start = time;
      furthest = point;
      send({ ...point, ms: 0 });
    }
    until = time + 120000;
  };
  return {
    flush, pause, activity,
    move(next) {
      if (!next) pause();
      point = next;
      activity();
      if (point && point.percent > furthest.percent) furthest = point;
    },
  };
}
