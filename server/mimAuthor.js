import { checked } from './mim.js';
import { authorOptions, publicLinks, webUrl } from '../src/lib/mimAuthor.js';
import { publicProfile } from '../src/lib/memberProfileTranslations.js';

const published = query => query.eq('status','published')
  .or('publish_until.is.null,publish_until.gt.' + new Date().toISOString());

export function readerProfile(row, options, language) {
  const profile = publicProfile(row, language === 'fr' ? 'fr' : 'en');
  return {
    name: profile.display_name || '', avatar: webUrl(profile.avatar_url),
    title: options.bio ? profile.title : undefined,
    images: options.gallery && Array.isArray(profile.images) ? profile.images.map(webUrl).filter(Boolean).slice(0,6) : [],
    bio: options.bio ? profile.bio : undefined,
    links: options.links ? publicLinks(profile.links) : [],
    publicationLinks: publicLinks(options.publicationLinks),
  };
}

// Salons identifies a member by member_<email>. Its existing read and
// mark-as-read policies require a session owned by the recipient. An inactive
// mapping grants no presence in the public room or guest directory.
async function ensureMailbox(db,user) {
  const session_id = 'member_'+user.email;
  const existing = await checked(db.from('temporary_user').select('id')
    .eq('created_by_id',user.id).eq('session_id',session_id).limit(1).maybeSingle());
  if (!existing) {
    await checked(db.from('temporary_user').upsert({
      id:'mim-mailbox-'+user.id, created_by_id:user.id, session_id, is_active:false,
    },{onConflict:'id'}));
  }
}

// Use the caller's existing permissions. Never accept an author ID, recipient or
// profile fields from the reader, and never return a member session or email.
export async function authorAction(db,user,{id,operation='read',language,content,active,postId,amountCents}) {
  if (operation === 'prepare' && user?.email) {
    await ensureMailbox(db,user);
    return {ready:true};
  }
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return null;
  const dossier = await checked(published(db.from('dossier').select('id,created_by_id,appearance'))
    .eq('mobile_enabled',true).eq('id',id).maybeSingle());
  const options = authorOptions(dossier?.appearance?.mimAuthor);
  if (!options.enabled || !dossier?.created_by_id ||
      !await checked(db.rpc('can_access_dossier',{target_dossier_id:id}))) return null;

  const profile = await checked(db.from('member_profile')
    .select('id,display_name,avatar_url,user_email,title,images,bio,profile_translations,links')
    .eq('auth_user_id',dossier.created_by_id).maybeSingle());
  if (!profile) return null;
  const self = user?.id === dossier.created_by_id;
  let target = profile.user_email;
  const interactive = !self && !!target;
  const subscription = () => checked(db.from('profile_fan_subscription').select('id,status')
    .eq('created_by_id',user.id).eq('target_profile_id',target).eq('email',user.email)
    .order('created_date',{ascending:false}).limit(1).maybeSingle());

  if (operation === 'read') {
    const result = readerProfile(profile,options,language);
    if (options.works) {
      // An author's public catalogue predates MIM. Keep access checks on
      // the destination, and never expose disabled mobile identifiers.
      const rows = await checked(published(db.from('dossier')
        .select('id,title,cover_image,mobile_enabled,mobile_public_id,default_language,original_language')
        .eq('created_by_id',dossier.created_by_id).neq('id',id).eq('access_level','public'))
        .order('created_date',{ascending:false}));
      result.works = rows.map(row=>({
        id:row.id, title:row.title, cover:webUrl(row.cover_image),
        language:row.default_language || row.original_language || '',
        mobile_public_id:row.mobile_enabled && /^MOB-[A-F0-9]+$/.test(row.mobile_public_id) ? row.mobile_public_id : null,
      }));
    }
    // Readers and the owner see the same enabled actions. The owner may
    // preview them, but the write and thread checks below remain in force.
    if (options.support && target && profile.id) result.supportProfileId = profile.id;
    result.group = options.group;
    result.ownerPreview = self;
    result.showProfileLinks = options.links;
    result.message = !!target && options.message;
    result.salon = !!target && options.salon;
    result.follow = !!target && options.follow;
    if (result.follow && user?.email) {
      const {count,error} = await db.from('profile_fan_subscription').select('id',{count:'exact',head:true})
        .eq('target_profile_id',target).eq('status','active');
      if (!error && Number.isInteger(count)) result.fanCount=count;
    }
    if (interactive && result.follow && user?.email) result.following = (await subscription())?.status === 'active';
    return result;
  }

  if (!user?.email) return null;
  if (operation==='donate' && interactive && options.support && Number.isSafeInteger(amountCents) && amountCents>0) {
    const checkout = await checked(db.functions.invoke('fan-donations',{body:{
      action:'checkout',creator_email:target,amount_cents:amountCents,
    }}));
    const url = webUrl(checkout?.url);
    return url.startsWith('https://') ? {url} : null;
  }
  const room = 'mim_'+dossier.id;
  if (operation === 'group' || operation === 'groupPost') {
    if (!options.group) return null;
    const closed = await checked(db.from('salon_status').select('id')
      .eq('salon',room).eq('is_open',false).limit(1).maybeSingle());
    if (closed) return null;
    if (operation === 'group') {
      const rows = await checked(db.from('chat_message')
        .select('id,created_by_id,sender_identifier,content,created_date')
        .eq('salon',room).order('created_date',{ascending:false}).limit(50));
      return {messages:rows.reverse().map(row=>({
        id:row.id, name:row.sender_identifier, content:row.content,
        mine:row.created_by_id===user.id, author:row.created_by_id===dossier.created_by_id,
      }))};
    }
    if (typeof content!=='string' || !content.trim() || content.length>4000) return null;
    const sender = await checked(db.from('member_profile').select('display_name')
      .eq('auth_user_id',user.id).maybeSingle());
    if (options.salon) await ensureMailbox(db,user);
    await checked(db.from('chat_message').insert({salon:room,created_by_id:user.id,
      sender_identifier:sender?.display_name || 'MIM',content:content.trim()}).select('id').single());
    return {sent:true};
  }

  // A private reply starts from a verified post in this room. Never use a
  // recipient, session or email supplied by the browser.
  let recipientName = profile.display_name;
  if (self && options.group && options.salon && ['thread','chat'].includes(operation)
      && typeof postId==='string' && /^[a-zA-Z0-9_-]{1,128}$/.test(postId)) {
    const post = await checked(db.from('chat_message').select('created_by_id')
      .eq('salon',room).eq('id',postId).maybeSingle());
    if (!post?.created_by_id || post.created_by_id===user.id) return null;
    const recipient = await checked(db.from('member_profile').select('display_name,user_email')
      .eq('auth_user_id',post.created_by_id).maybeSingle());
    if (!recipient?.user_email || recipient.user_email===user.email) return null;
    target = recipient.user_email;
    recipientName = recipient.display_name;
  } else if (!interactive) return null;
  if (operation === 'follow' && options.follow && typeof active === 'boolean') {
    const saved = await subscription();
    const table = db.from('profile_fan_subscription');
    if (saved) {
      await checked(table.update({status:active?'active':'unsubscribed',unsubscribed_at:active?null:new Date().toISOString()})
        .eq('id',saved.id).eq('created_by_id',user.id).select('id').single());
    } else if (active) {
      await checked(table.insert({created_by_id:user.id,target_profile_id:target,email:user.email,
        created_at:new Date().toISOString(),status:'active'}).select('id').single());
    }
    return {following:active};
  }

  const from = 'member_'+user.email, to = 'member_'+target;
  if (operation === 'thread' && options.salon) {
    const messages = (sender,receiver) => checked(db.from('private_message')
      .select('content,created_date').eq('from_session_id',sender).eq('to_session_id',receiver)
      .order('created_date',{ascending:false}).limit(50));
    const [sent,received] = await Promise.all([messages(from,to),messages(to,from)]);
    return {messages:[...sent.map(row=>({...row,mine:true})),...received]
      .sort((a,b)=>Date.parse(a.created_date)-Date.parse(b.created_date)).slice(-50)};
  }
  if (((operation === 'message' && options.message) || (operation === 'chat' && options.salon)) &&
      typeof content === 'string' && content.trim() && content.length <= 4000) {
    await ensureMailbox(db,user);
    const sender = await checked(db.from('member_profile').select('display_name').eq('auth_user_id',user.id).maybeSingle());
    await checked(db.from('private_message').insert({created_by_id:user.id,from_session_id:from,to_session_id:to,
      from_identifier:sender?.display_name || 'MIM',to_identifier:recipientName || 'MIM',
      content:content.trim(),read:false}).select('id').single());
    return {sent:true};
  }
  return null;
}
