import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readerCopy} from '../supabase/functions/public-mim/copies.js';
import {readPublication} from '../supabase/functions/public-mim/publication.js';
import handler from '../api/mim-reader.js';

function fixture(){
  const records={mim_reader_copy:[],mim_reader_session:[]};
  const db={rpc:()=>({data:true}),from(table){
    const target=records[table];
    let rows=target.slice(),error,mode,patch;
    const q={
      eq(k,v){rows=rows.filter(r=>r[k]===v);return q;},
      gt(k,v){rows=rows.filter(r=>r[k]>v);return q;},
      select(){return q;},
      insert(row){
        if(table==='mim_reader_copy'){
          if(target.some(r=>r.name_key===row.name_key&&r.dossier_id===row.dossier_id))error={code:'23505'};
          row={serial:crypto.randomUUID(),generation:1,...row};
        }
        if(!error)target.push(row);
        rows=[row];return q;
      },
      update(values){mode='update';patch=values;return q;},
      delete(){mode='delete';return q;},
      maybeSingle(){if(mode==='update')rows.forEach(r=>Object.assign(r,patch));return {data:rows[0],error};},
      single(){return q.maybeSingle();},
      then(resolve){if(mode==='delete')rows.forEach(r=>target.splice(target.indexOf(r),1));resolve({data:rows,error});},
    };return q;
  }};
  return {db,records};
}

test('same nickname across editions, sessions, recovery and stable serials',async()=>{
  const {db,records}=fixture();
  const request=(book,action,extra={})=>readerCopy(db,book,{action,nickname:'Zoé',password:'example one test',...extra});
  const a=await request('a','register');
  const b=await request('b','register',{password:'example two test'});
  assert.notEqual(a.copy.serial,b.copy.serial);
  assert.equal((await request('a','register',{nickname:' ZOÉ '})).error,'taken');
  assert.equal((await request('b','login')).error,'credentials');
  const other=await request('a','login');
  assert.deepEqual(other.copy,a.copy);
  assert.equal((await request('b','open',{token:a.token})).copy,null);
  assert.equal((await request('b','recover',{code:a.recovery})).error,'credentials');
  const reset=await request('a','recover',{code:a.recovery,password:'new example password'});
  assert.deepEqual(reset.copy,a.copy);
  assert.notEqual(a.recovery,reset.recovery);
  assert.equal((await request('a','recover',{code:a.recovery})).error,'credentials');
  assert.equal((await request('a','login')).error,'credentials');
  assert.deepEqual((await request('a','login',{password:'new example password'})).copy,a.copy);
  for(const t of [a,other])assert.equal((await request('a','open',{token:t.token})).copy,null);
  assert.deepEqual((await request('b','open',{token:b.token})).copy,b.copy);
  await request('a','logout',{token:reset.token});
  assert.equal((await request('a','open',{token:reset.token})).copy,null);
  for(const value of [a.token,b.token,b.recovery.replaceAll('-',''),'example one test','new example password'])
    assert.ok(!JSON.stringify(records).includes(value));
  assert.equal(records.mim_reader_copy.length,2);
  db.rpc=()=>({data:false});
  assert.equal((await request('a','login')).status,429);
});
test('preview never returns a reading page',async()=>{
  const db={from(){return {select(){return this;},eq(){return this;},neq(){return this;},or(){return this;},
    order(){return this;},maybeSingle:()=>({data:{id:'one'}}),range:()=>({data:[
      {page_type:'text',content:'private'},{page_type:'editorial_presentation',content:'preview'}]})};}};
  assert.deepEqual((await readPublication(db,'MOB-1',false,true)).pages,[{page_type:'editorial_presentation',content:'preview'}]);
});
test('only scoped HttpOnly cookie carries the token, foreign origin refused',async t=>{
  process.env.VITE_SUPABASE_URL='https://example.invalid';
  const req={method:'POST',query:{id:'MOB-1'},headers:{host:'example.org',origin:'https://example.org','content-type':'application/json'},body:{action:'login',token:'spoof'}};
  const res={setHeader(k,v){this[k]=v;},status(s){this.code=s;return this;},end(){},json(v){this.result=v;}};
  t.mock.method(globalThis,'fetch',async (_,opts)=>{
    assert.equal(JSON.parse(opts.body).token,undefined);
    return Response.json({token:'secret',maxAge:120,copy:{nickname:'Z'}});
  });
  await handler(req,res);
  assert.match(res['Set-Cookie'],/Path=\/api\/mim-reader\/MOB-1; Secure; HttpOnly; SameSite=Lax/);
  assert.deepEqual(res.result,{copy:{nickname:'Z'}});
  req.headers.origin='https://other.invalid';
  await handler(req,res);
  assert.equal(res.code,403);
});
