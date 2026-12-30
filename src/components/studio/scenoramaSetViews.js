import {roles} from '../../lib/setWalls.js';

export const angles = roles.slice(0,5).map(role=>role.split(' ')[0]);
const image = value => typeof value === 'string' ? value : value?.url;

// Only approved views. Intermediate wall passes and archived variants are not camera angles.
export function setViews(set) {
  if (!set) return [];
  return angles.flatMap((angle,i)=>{
    const variants=set.variants?.[angle] ?? set.reference_sheet?.view_variants?.[angle];
    return ['day','night'].flatMap(time=>{
      const url=image(variants?.[time]) || (time==='day' && image(set.images?.[i]));
      return /^https?:\/\//i.test(url) ? [{id:set.id,name:set.name,angle,time,url}] : [];
    });
  });
}

export function sameView(a,b) {
  return !!a && !!b && ['id','angle','time','url'].every(k=>a[k]===b[k]);
}

export const linkKey=master=>master.location_ids?.length===1 ? 'location:'+master.location_ids[0] : 'master:'+master.id;

export function linkedSet(project,scene,master,source,sets) {
  const prior=source?.set_view?.id || scene.set_links?.[linkKey(master)];
  if(prior) return sets.find(s=>s.id===prior)?.id || '';
  const locations=(project.locations||[]).filter(l=>master.location_ids?.includes(l.id));
  const ids=new Set(locations.map(l=>l.my_set_id || l.image_source_id).filter(Boolean));
  const explicit=sets.filter(s=>ids.has(s.id));
  if(explicit.length) return explicit.length===1 ? explicit[0].id : '';
  const urls=new Set((master.location_ids||[]).flatMap(id=>master.references?.[id]||[]));
  if(!urls.size) for(const l of locations) if(l.image_url) urls.add(l.image_url);
  const matches=sets.filter(s=>s.images?.some(i=>urls.has(image(i))));
  return matches.length===1 ? matches[0].id : '';
}
