export function musicOptions(value) {
  const tracks = [];
  const seen = new Set();
  const clean = s => typeof s === 'string' ? s : '';
  for (const item of Array.isArray(value?.tracks) ? value.tracks : []) {
    const url = clean(item?.url).trim();
    if (!/^https:\/\//i.test(url) || seen.has(url)) continue;
    seen.add(url);
    tracks.push({url, title: clean(item.title), composer: clean(item.composer), credits: clean(item.credits)});
  }
  return {tracks, builtins: value?.builtins !== false};
}
