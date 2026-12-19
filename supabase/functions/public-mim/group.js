import { guestName } from './nickname.js';
import { publication } from './publication.js';
import { authorOptions, publicRoom } from './options.js';

async function checked(query) {
  const {data,error}=await query;
  if (error) throw error;
  return data;
}

// Only the new, explicitly public room may be read here. Never use a caller's
// room name, sender id, or the member-only history.
export async function publicGroup(db,id,body,user,statusDb=db) {
  if (!['group','groupPost'].includes(body?.operation)) return null;
  const name=guestName(body.name);
  if (!user && (!name || typeof body.token!=='string' || !/^[a-f0-9]{64}$/.test(body.token))) return null;
  const book=await checked(publication(db,id,'id,created_by_id,appearance'));
  const settings=authorOptions(book?.appearance?.mimAuthor,id);
  if (!book?.created_by_id || !settings.enabled || !settings.group || !settings.guestGroup) return null;
  const room=publicRoom(book.id);
  if (await checked(statusDb.from('salon_status').select('id').in('salon',['mim_'+book.id,room])
    .eq('is_open',false).limit(1).maybeSingle())) return null;
  let session=null;
  if (!user) {
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(room+':'+body.token));
    session='guest_'+Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
  }
  if (body.operation==='group') {
    const rows=await checked(db.from('mim_public_message')
      .select('id,created_by_id,sender_identifier,session_id,content,created_date')
      .eq('salon',room).order('created_date',{ascending:false}).limit(50));
    return {messages:rows.reverse().map(row=>({
      id:row.id, name:row.sender_identifier, content:row.content, guest:!row.created_by_id,
      mine:user ? row.created_by_id===user.id : row.session_id===session,
      author:row.created_by_id===book.created_by_id,
    }))};
  }
  const content=typeof body.content==='string' ? body.content.trim() : '';
  if (!content || content.length>(user?4000:1000)) return null;
  let sender=name;
  if (user) {
    const profile=await checked(db.from('member_profile').select('display_name')
      .eq('auth_user_id',user.id).maybeSingle());
    sender=profile?.display_name || 'MIM';
  } else {
    const now=Date.now();
    const recent=await checked(db.from('mim_public_message').select('session_id,created_date')
      .eq('salon',room).gte('created_date',new Date(now-60000).toISOString()).limit(60));
    const own=recent.filter(row=>row.session_id===session);
    if (recent.length>=60 || own.length>=10 || own.some(row=>now-Date.parse(row.created_date)<3000))
      return {slowDown:true};
  }
  await checked(db.from('mim_public_message').insert({salon:room,created_by_id:user?.id||null,
    session_id:session,sender_identifier:sender,content}));
  return {sent:true};
}
