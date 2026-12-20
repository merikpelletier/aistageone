import { guestName } from './nickname.js';

const encoder=new TextEncoder();
const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
const random=n=>hex(crypto.getRandomValues(new Uint8Array(n)));
const digest=async text=>hex(await crypto.subtle.digest('SHA-256',encoder.encode(text)));
const derive=async (password,salt)=>{
  const key=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
  return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',
    iterations:600000,salt:encoder.encode(salt)},key,256));
};
async function checked(query) {
  const {data,error}=await query;
  if(error) throw error;
  return data;
}
const info=row=>({serial:row.serial,nickname:row.nickname});
const fail=(error,status=400)=>({error,status});
const fields='serial,nickname,generation';
const lifetime=90*86400;
export async function readerCopy(db,book,body) {
  const {action,token,password}=body;
  const copies=()=>db.from('mim_reader_copy');
  const sessions=()=>db.from('mim_reader_session');
  const scoped=columns=>copies().select(columns).eq('dossier_id',book);
  if(action==='open'||action==='logout') {
    if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token)) return {copy:null};
    const hash=await digest(token);
    const session=await checked(sessions().select('serial,generation').eq('token_hash',hash)
      .gt('expires_at',new Date().toISOString()).maybeSingle());
    if(!session) return {copy:null};
    const row=await checked(scoped(fields).eq('serial',session.serial).eq('generation',session.generation).maybeSingle());
    if(row && action==='logout') await checked(sessions().delete().eq('token_hash',hash));
    return {copy:row && action==='open' ? info(row) : null};
  }
  if(!['register','login','recover'].includes(action)) return fail('invalid');
  const nickname=guestName(body.nickname);
  const key=nickname.normalize('NFKC').toLowerCase();
  const code=typeof body.code==='string' ? body.code.replace(/[ -]/g,'').toLowerCase() : '';
  if(action==='recover' ? !/^[a-f0-9]{32}$/.test(code) : !nickname) return fail('invalid');
  if(typeof password!=='string'||password.length<10||password.length>128||!password.trim()) return fail('password');
  const rate=async (label,max)=>checked(db.rpc('mim_reader_attempt',{
    p_bucket:await digest(JSON.stringify([book,label])),p_max:max}));
  if(!await rate('all',600) || !await rate(action==='recover'?'recovery':'name:'+key,action==='recover'?60:12))
    return fail('limit',429);
  const salt=random(16);
  const recovery=action==='login'?null:random(16);
  let row;
  if(action==='register') {
    const {data,error}=await copies().insert({dossier_id:book,nickname,name_key:key,salt,
      password_hash:await derive(password,salt),recovery_hash:await digest(recovery)})
      .select(fields).single();
    if(error?.code==='23505') return fail('taken',409);
    if(error) throw error;
    row=data;
  } else if(action==='recover') {
    const hash=await digest(code);
    const old=await checked(scoped(fields).eq('recovery_hash',hash).maybeSingle());
    if(!old) return fail('credentials',401);
    row=await checked(copies().update({salt,password_hash:await derive(password,salt),
      recovery_hash:await digest(recovery),generation:old.generation+1})
      .eq('dossier_id',book).eq('serial',old.serial).eq('recovery_hash',hash).select(fields).maybeSingle());
    if(!row) return fail('credentials',401);
  } else {
    row=await checked(scoped(fields+',salt,password_hash').eq('name_key',key).maybeSingle());
    const hash=await derive(password,row?.salt||salt);
    if(!row || row.password_hash!==hash) return fail('credentials',401);
  }
  const secret=random(32);
  await checked(sessions().insert({serial:row.serial,token_hash:await digest(secret),
    generation:row.generation,expires_at:new Date(Date.now()+lifetime*1000).toISOString()}));
  return {copy:info(row),token:secret,maxAge:lifetime,recovery:recovery?.match(/.{4}/g).join('-')};
}
