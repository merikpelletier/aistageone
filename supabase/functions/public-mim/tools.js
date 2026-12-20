import { readerCopy } from './copies.js';
import { authorOptions,publicRoom } from './options.js';
import { guestName } from './nickname.js';

export async function readerTools(db,statusDb,book,mobileId,body,member) {
  const access=await readerCopy(db,book.id,{action:'open',token:body.token});
  if (!access.copy || access.copy.serial!==body.serial) return {error:'session',status:401};
  const data=body.data;
  if (!data || typeof data.op!=='string') return {error:'invalid',status:400};
  if (data.op==='note' && data.visibility==='selected') {
    if(!Array.isArray(data.names) || data.names.length>20) return {error:'recipient',status:400};
    data.names=data.names.map(name=>guestName(name).normalize('NFKC').toLowerCase());
  }
  const opts=authorOptions(book.appearance?.mimAuthor,mobileId);
  let open=opts.enabled && opts.group && (member || opts.guestGroup);
  if(open) {
    const closed=await statusDb.from('salon_status').select('id').in('salon',['mim_'+book.id,publicRoom(book.id)])
      .eq('is_open',false).limit(1).maybeSingle();
    open=!closed.error && !closed.data;
  }
  if(!['list','count','seen'].includes(data.op)) {
    const rate=await db.rpc('mim_reader_attempt',{p_bucket:'tools:'+access.copy.serial,p_max:100});
    if(rate.error) throw rate.error;
    if(!rate.data) return {error:'limit',status:429};
  }
  const result=await db.rpc('mim_reader_tools',{p_book:book.id,p_copy:access.copy.serial,p_group:open,p_data:data});
  if(result.error) throw result.error;
  if(!result.data) return {error:'denied',status:403};
  return result.data.error?{error:result.data.error,status:400}:result.data;
}
