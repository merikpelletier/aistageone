// Reversible metadata for MP3 (ID3 PRIV), WAV (RIFF) and MP4 (UUID).
// Existing codec data and offsets are preserved. Unsupported streams get a separate receipt.
const enc=s=>new TextEncoder().encode(s);
const str=b=>new TextDecoder().decode(b);
const size=(n,little=false)=>{const b=new Uint8Array(4);new DataView(b.buffer).setUint32(0,n,little);return b;};
const cat=(...items)=>{
  const out=new Uint8Array(items.reduce((n,b)=>n+b.length,0));
  let p=0; for(const b of items){out.set(b,p);p+=b.length;}return out;
};
const sync=n=>Uint8Array.of(n>>>21&127,n>>>14&127,n>>>7&127,n&127);
const unsync=b=>b.reduce((n,v)=>128*n+v,0);
const uuid=Uint8Array.from([0x1c,0xbf,0x87,0x34,0xe7,0x4d,0x47,0x21,0xac,0x95,0x59,0xda,0x43,0x3f,0xbd,0x76]);
const owner=enc('aistage.one/mim/v1\0');
const valid=proof=>/^[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+$/.test(proof)&&proof.length<8192;
function riff(bytes){
  bytes.set(size(bytes.length-8,true),4);return bytes;
}
export function mediaInfo(input){
  const b=new Uint8Array(input.buffer,input.byteOffset,input.byteLength);
  const view=new DataView(b.buffer,b.byteOffset,b.length);
  const type=i=>str(b.subarray(i,i+4));
  if(type(0)==='RIFF'&&type(8)==='WAVE'){
    if(view.getUint32(4,true)!==b.length-8) return null;
    for(let i=12;i<b.length;){
      const n=view.getUint32(i+4,true),end=i+8+n+(n&1);
      if(end>b.length)return null;
      if(type(i)==='MIM '){
        const proof=str(b.subarray(i+8,i+8+n));
        return end===b.length&&valid(proof)?{proof,normalized:riff(b.slice(0,i))}:null;
      }
      i=end;
    }
    return {format:'wav',mime:'audio/wav',write:proof=>riff(cat(b,enc('MIM '),size(proof.length,true),enc(proof),new Uint8Array(proof.length&1)))};
  }
  if(type(4)==='ftyp'){
    for(let i=0;i<b.length;){
      const n=view.getUint32(i),end=i+n;
      if(n<8||end>b.length)return null;
      if(type(i+4)==='uuid'&&uuid.every((v,k)=>b[i+8+k]===v)){
        const proof=str(b.subarray(i+24,end));
        return end===b.length&&valid(proof)?{proof,normalized:b.subarray(0,i)}:null;
      }
      i=end;
    }
    return {format:'mp4',mime:'video/mp4',write:proof=>cat(b,size(24+proof.length),enc('uuid'),uuid,enc(proof))};
  }
  const tag=str(b.subarray(0,3))==='ID3';
  if(!tag&&!(b[0]===255&&(b[1]&0xe0)===0xe0&&(b[1]&6)===2))return null;
  if(tag&&(![3,4].includes(b[3])||b[5]!==0))return null;
  const version=tag?b[3]:4;
  const old=tag?unsync(b.subarray(6,10)):0;
  if(old+10>b.length)return null;
  if(tag&&type(10)==='PRIV'&&owner.every((v,i)=>b[20+i]===v)){
    const len=version===4?unsync(b.subarray(14,18)):view.getUint32(14);
    const end=20+len, prior=old-len-10;
    if(prior<0)return null;
    const proof=str(b.subarray(21+owner.length,end));
    if(!valid(proof))return null;
    const normalized=b[20+owner.length]===1?cat(b.subarray(0,6),sync(prior),b.subarray(end)):b.subarray(end);
    return {proof,normalized};
  }
  return {format:'mp3',mime:'audio/mpeg',write:proof=>{
    const payload=cat(owner,Uint8Array.of(tag?1:0),enc(proof));
    const frame=cat(enc('PRIV'),version===4?sync(payload.length):size(payload.length),Uint8Array.of(0,0),payload);
    if(frame.length+old>=2**28)throw Error('ID3 size');
    return cat(tag?b.subarray(0,6):Uint8Array.of(73,68,51,4,0,0),sync(frame.length+old),frame,b.subarray(tag?10:0));
  }};
}
