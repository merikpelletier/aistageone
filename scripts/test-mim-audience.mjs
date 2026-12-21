import test from 'node:test';
import assert from 'node:assert/strict';
import {readingClock,readingPoint} from '../src/lib/mimAudience.js';
import handler from '../api/mim-reader.js';

test('Only actual reading locations count, including individual sheets',()=>{
  const pages=['a','a','b'].map((chapter,i)=>({chapter,key:String(i)}));
  assert.equal(readingPoint(pages,null),null);
  assert.equal(readingPoint(pages,{key:'cover'}),null);
  assert.deepEqual(pages.map(p=>readingPoint(pages,p).percent),[33,66,100]);
});

test('Reading clock retains the furthest page, skips inactive periods and stops after two minutes',()=>{
  let time=0;
  const pulses=[],clock=readingClock(d=>pulses.push(d),()=>time);
  const move=percent=>clock.move({chapter:'one',percent});
  clock.move(null);
  clock.flush();
  assert.equal(pulses.length,0);
  move(10);
  time+=5000;move(80);move(50);
  time+=15000;clock.flush();
  assert.equal(pulses[1].percent,80);
  time+=1000;clock.pause();
  time+=400000;clock.flush();
  assert.equal(pulses.length,3);
  move(70);
  for(let i=0;i<10;i++){time+=20000;clock.flush();}
  assert.equal(pulses.reduce((s,p)=>s+p.ms,0),141000);
  clock.activity();
  time+=1000;clock.move(null);
  assert.equal(pulses.at(-1).ms,1000);
});

test('Pulse uses scoped session, strips raw IP, coordinates, private data and client geography',async t=>{
  process.env.VITE_SUPABASE_URL='https://example.invalid';
  const serial='01234567-1234-4123-abcd-0123456789ab';
  const req={method:'POST',query:{id:'MOB-1'},headers:{'content-type':'application/json',
    'x-vercel-ip-country':'CA','x-vercel-ip-country-region':'QC','x-forwarded-for':'192.0.2.1',
    'x-vercel-ip-latitude':'45.5'},body:{action:'pulse',serial,data:{chapter:'a',ms:100,percent:50,
    area:'US-NY',note:'private',token:'client'}}};
  const res={setHeader(){},status(s){this.code=s;return this;},json(v){this.result=v;}};
  const sent=[];
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    assert.equal(url.pathname,'/rest/v1/rpc/mim_reading_pulse');
    sent.push(JSON.parse(opts.body));
    return Response.json(true);
  });
  await handler(req,res);
  assert.equal(res.code,403);
  req.cookies={'__Secure-mim-reader-MOB-1':'a'.repeat(64)};
  await handler(req,res);
  assert.equal(sent.length,1);
  const {p_hash,...safe}=sent[0];
  assert.match(p_hash,/^[a-f0-9]{64}$/);
  assert.notEqual(p_hash,req.cookies['__Secure-mim-reader-MOB-1']);
  assert.deepEqual(safe,{p_mobile:'MOB-1',p_serial:serial,p_area:'CA-QC',p_chapter:'a',p_ms:100,p_percent:50});
  req.body.data.ms=30001;await handler(req,res);
  assert.equal(res.code,400);
  req.body.data={cover:true};await handler(req,res);
  assert.equal(sent.length,2);
  assert.equal(sent[1].p_chapter,null);
  assert.equal(sent[1].p_area,null);
});
