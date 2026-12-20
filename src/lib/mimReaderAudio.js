// Private recordings stay in this browser. Include both edition and copy in every key.
export function recordings(scope, action, key, blob) {
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('mim-reader-audio',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('takes');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      const tx=db.transaction('takes',action==='list'||action==='get'?'readonly':'readwrite');
      const store=tx.objectStore('takes');
      const id=[scope,key];
      let request;
      if(action==='list') request=store.getAllKeys(IDBKeyRange.bound([scope],[scope,[]]));
      if(action==='get') request=store.get(id);
      if(action==='save') request=store.put(blob,id);
      if(action==='delete') request=store.delete(id);
      tx.oncomplete=()=>{db.close();resolve(action==='list'?request.result.map(pair=>pair[1]):request.result);};
      tx.onabort=()=>{db.close();reject(tx.error);};
    };
  });
}

const themes=[
  {bpm:58,roots:[50,46,53,48],notes:[0,7,12,16,19,16,12,7],tone:'sine'},
  {bpm:76,roots:[48,53,45,50],notes:[12,19,24,26,19,24,16,19],tone:'triangle'},
  {bpm:48,roots:[45,41,43,40],notes:[0,12,15,19,22,19,15,12],tone:'sine'},
];

// Render a seamless four-bar loop locally, independent from author and reader voices.
export async function ambience(index,volume) {
  const {bpm,roots,notes,tone}=themes[index]||themes[0];
  const ctx=new AudioContext();
  try {
    await ctx.resume();
    const beat=60/bpm;
    const offline=new OfflineAudioContext(2,Math.ceil(beat*16*24000),24000);
    function voice(pitch,start,duration,level,pan,type='sine'){
      const osc=offline.createOscillator(),env=offline.createGain(),stereo=offline.createStereoPanner();
      osc.type=type;
      osc.frequency.value=440*2**((pitch-69)/12);
      stereo.pan.value=pan;
      env.gain.setValueAtTime(0,start);
      env.gain.linearRampToValueAtTime(level,start+duration*.18);
      env.gain.exponentialRampToValueAtTime(.0001,start+duration);
      osc.connect(env).connect(stereo).connect(offline.destination);
      osc.start(start);osc.stop(start+duration);
    }
    roots.forEach((root,bar)=>{
      const start=bar*4*beat;
      voice(root-12,start,4*beat,.22,0);
      voice(root+7,start,4*beat,.12,-.25);
      notes.forEach((n,i)=>{
        const minor=index===2||[45,50].includes(root);
        voice(root+n-(minor&&n===16?1:0),start+i*beat/2,Math.min(2,4-i/2)*beat,.085,i%2?.35:-.35,tone);
      });
    });
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    source.buffer=await offline.startRendering();
    source.loop=true;
    gain.gain.value=volume;
    source.connect(gain).connect(ctx.destination);
    source.start();
    return {volume:v=>gain.gain.setTargetAtTime(v,ctx.currentTime,.04),stop:()=>ctx.close()};
  } catch(error) {ctx.close();throw error;}
}
