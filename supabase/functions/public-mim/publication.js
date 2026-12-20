import { authorOptions, webUrl } from './options.js';
import { readerProfile } from './profile.js';

// Only reader fields may leave the function. Never forward caller-supplied filters.
const metadata = 'title,mobile_app_name,mobile_icon_192,mobile_icon_512,default_language';
const reader = 'id,category,class,subtitle,description,author_name,cover_image,cover_image_landscape,cover_video,cover_video_landscape,hide_text_on_cover,content_rating,access_level,access_model,original_language,product_placements,appearance';
const fields = ('id dossier_id page_type title content media_url media_url_landscape audio_url images order image_layout text_position text_color hide_title is_product price product_options episode_title episode_description episode_role episode_tools_hint series_presentation series_characters series_sets series_costumes kit_description kit_sets kit_characters kit_costumes kit_reference_media block_player_episode_page_id block_player_block_ids show_studio_banner index_thumbnail_url contest_category contest_deadline contest_reward contest_rules contest_submission_types contest_status contest_cta_label').split(' ');

export const publication = (db,id,columns) => db.from('dossier').select(columns)
    .eq('mobile_public_id',id).eq('mobile_enabled',true).eq('status','published')
    .eq('access_level','public').eq('access_model','free').eq('commercial_access_required',false)
    .eq('adult_age_gate_required',false).eq('adult_warning_page_required',false).neq('content_rating','18+')
    .or('publish_until.is.null,publish_until.gt.'+new Date().toISOString()).maybeSingle();
export async function readPublicAuthor(db,id,language) {
  const lookup = () => publication(db,id,'id,created_by_id,appearance,author_name');
  const {data:book,error} = await lookup();
  if (error) throw error;
  const options = authorOptions(book?.appearance?.mimAuthor,id);
  if (!book?.created_by_id || !options.enabled) return null;
  const {data:profile,error:failure} = await db.from('member_profile')
    .select('id,display_name,avatar_url,user_email,title,images,bio,profile_translations,links')
    .eq('auth_user_id',book.created_by_id).maybeSingle();
  if (failure) throw failure;
  const result = readerProfile(profile || {},options,language);
  if (!result.name) result.name = book.author_name || '';
  result.showProfileLinks = options.links;
  if (profile) {
    result.group = options.group;
    result.guestGroup = options.group && options.guestGroup;
    for (const key of ['message','salon','follow']) result[key] = !!profile.user_email && options[key];
    if (profile.user_email && options.support) result.supportProfileId = profile.id;
  }
  if (options.posters.length) {
    const {data:rows,error} = await db.from('dossier').select('id,title,cover_image')
      .eq('created_by_id',book.created_by_id).neq('id',book.id).eq('access_level','public')
      .eq('status','published').or('publish_until.is.null,publish_until.gt.'+new Date().toISOString())
      .in('id',options.posters.map(item=>item.id));
    if (error) throw error;
    result.posters = options.posters.flatMap(item=>{
      const work = rows.find(row=>row.id===item.id);
      const image = item.image || webUrl(work?.cover_image);
      return work && image ? [{title:work.title,image}] : [];
    });
  }
  const check = await lookup();
  if (check.error) throw check.error;
  return check.data?.id === book.id && check.data.created_by_id === book.created_by_id &&
    JSON.stringify(check.data.appearance?.mimAuthor) === JSON.stringify(book.appearance.mimAuthor) ? result : null;
}

export async function readPublication(db,id,metadataOnly=false,preview=false) {
  const lookup = () => publication(db,id,metadataOnly ? metadata : metadata+','+reader);
  const {data:dossier,error} = await lookup();
  if (error) throw error;
  if (!dossier || metadataOnly) return dossier;
  const pages = [];
  for (let start=0; ; ) {
    let query = db.from('dossier_page').select('*').eq('dossier_id',dossier.id)
      .or('is_hidden_from_public.is.null,is_hidden_from_public.eq.false')
      .or('is_locked.is.null,is_locked.eq.false').order('order').order('id');
    if (preview) query=query.eq('page_type','editorial_presentation');
    const {data,error}=await query.range(start,start+99);
    if (error) throw error;
    for (const page of data) {
      if (preview && page.page_type!=='editorial_presentation') continue;
      if (page.is_locked || page.is_hidden_from_public || (page.page_type==='cast' && page.cast_members_only)) continue;
      pages.push(Object.fromEntries(fields.filter(k=>Object.hasOwn(page,k)).map(k=>[k,page[k]])));
    }
    if (data.length<100) break;
    start+=data.length;
  }
  const check=await lookup();
  if (check.error) throw check.error;
  return check.data?.id===dossier.id ? {dossier,pages} : null;
}
