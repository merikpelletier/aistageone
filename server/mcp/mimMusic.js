import {registry} from '../../api/mim.js';
import {registryKeys,checked} from '../mim.js';
import {rightsContent} from '../../src/lib/mimRights.js';

export async function appendMusic({db,user},args,asset,runRegistry=registry,keys=registryKeys(process.env.MIM_REGISTRY_KEY)) {
  const {id,expected_revision,fields:{mim_music_append:request}}=args;
  const owner=user.id;
  const owned=q=>q.eq('id',id).eq('created_by_id',owner).eq('status','published').eq('mobile_enabled',true).eq('updated_date',expected_revision);
  const book=await checked(owned(db.from('dossier').select('*')).maybeSingle());
  if(!book?.mobile_public_id || (book.publish_until && Date.parse(book.publish_until)<=Date.now()))
    throw Error('Active published MIM and current owner revision required');
  if(asset.media_type!=='audio'||typeof asset.url!=='string'||!/^https:\/\//i.test(asset.url)||!asset.name?.trim())
    throw Error('Choose a named HTTPS audio track from your Vault');
  const settings=book.appearance?.mimMusic ?? {builtins:true,tracks:[]};
  if(!Array.isArray(settings.tracks)) throw Error('Check playlist in Studio');
  const track={title:asset.name.trim(),url:asset.url.trim(),composer:'',credits:''};
  const present=settings.tracks.some(t=>t?.url===track.url);
  const appearance={...book.appearance,mimMusic:{...settings,tracks:present?settings.tracks:[...settings.tracks,track]}};
  const run=body=>runRegistry(db,owner,{id,...body},keys);
  const report=await run({action:'check',form:rightsContent({...book,appearance})});
  if(report.checks.some(c=>c.state==='inactive')) throw Error('Inactive license');
  const summary={id,track:track.title,already_present:present,review:report.review,rights_scope:report.rightsScope};
  if(!request.confirm_rights) return {...summary,preview:true};
  if(request.rights_scope!==report.rightsScope || (report.review && request.confirm_review!==true))
    throw Error('Review current MIM resources and confirm rights before publishing');
  let saved=book;
  if(!present){
    saved=await checked(owned(db.from('dossier').update({appearance})).select('id,updated_date').maybeSingle());
    if(!saved) throw Error('MIM changed during review. Read again.');
  }
  // An interrupted registration can be retried with the latest revision without adding a duplicate.
  try {
    const certificate=await run({action:'issue',rightsScope:report.rightsScope,confirmRights:true});
    return {...summary,updated_date:saved.updated_date,edition:certificate.record.edition,registered:true};
  } catch {
    return {...summary,updated_date:saved.updated_date,registered:false,warning:'Track present. Refresh revision and retry registration.'};
  }
}
