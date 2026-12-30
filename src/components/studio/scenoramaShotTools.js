import {withProduction} from './scenoramaProduction.js';

// Editing one appearance must not change another appearance of the same source.
export function reviseShot(project,edit,fields) {
  const library=project.production_settings.scenorama;
  const saved=library.edits.find(e=>e.id===edit.id);
  if(!saved || saved.source_id!==edit.source_id || saved.segment_id!==edit.segment_id) throw Error('Stale shot');
  const plate=library.plates.some(p=>p.id===edit.source_id);
  const key=plate?'plates':'masters';
  const ids=plate?'plate_ids':'master_ids';
  const source=library[key].find(s=>s.id===edit.source_id);
  if(!source?.image_url) throw Error('Missing source');
  const copy={...source,...fields,id:crypto.randomUUID()};
  if(copy.image_url!==source.image_url) delete copy.face_zones;
  const next=withProduction(project,{
    ...library,
    [key]:[...library[key],copy],
    scenes:library.scenes.map(scene=>scene.id!==saved.scene_id?scene:{...scene,[ids]:[...scene[ids],copy.id]}),
    edits:library.edits.map(e=>e.id!==saved.id?e:{...e,source_id:copy.id})
  });
  return {next,copy};
}
