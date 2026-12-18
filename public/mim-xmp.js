// Lossless metadata editing. Only container headers and the XMP packet change.
// The signature covers the entire container with an empty mim:Proof element.
const encode=s=>new TextEncoder().encode(s);
const decode=b=>new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b);
function join(...buffers) {
  const out=new Uint8Array(buffers.reduce((n,b)=>n+b.length,0));
  let pos=0;
  for(const b of buffers){out.set(b,pos);pos+=b.length;}
  return out;
}
function number(n,size=4,le=false) {
  const buf=new Uint8Array(size);
  for(let i=0;i<size;i++) buf[le?i:size-i-1]=n>>>(8*i);
  return buf;
}
function crc(bytes) {
  let v=-1;
  for(const b of bytes){
    v^=b;
    for(let i=0;i<8;i++) v=(v>>>1)^((v&1)?0xedb88320:0);
  }
  return (~v)>>>0;
}
const pngKey='XML:com.adobe.xmp\0';
const jpegKey='http://ns.adobe.com/xap/1.0/\0';
const blank='<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"></rdf:RDF></x:xmpmeta>';
const tag='<mim:Proof>';
const close='</mim:Proof>';

function container(bytes) {
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const match=(pos,s)=>pos+s.length<=bytes.length && [...s].every((c,i)=>bytes[pos+i]===c.charCodeAt(0));
  const replace=(a,b,part)=>join(bytes.subarray(0,a),part,bytes.subarray(b));
  let packet;
  function found(value){if(packet)throw Error('Multiple XMP packets');packet=value;}
  if(v.getUint16(0)===0xffd8) {
    let insert=2;
    for(let p=2;p<bytes.length;) {
      const marker=v.getUint16(p);
      if(marker===0xffda||marker===0xffd9)break;
      const size=v.getUint16(p+2),end=p+2+size;
      if(marker<0xff00||size<2||end>bytes.length)throw Error('JPEG');
      if(marker===0xffe1&&match(p+4,jpegKey))found([p,end,p+4+jpegKey.length,end]);
      if(marker===0xffe0||marker===0xffe1)insert=end;
      p=end;
    }
    const [start,end,a,b]=packet||[insert,insert];
    return {format:'jpeg',xml:packet?decode(bytes.subarray(a,b)):blank,write(xml){
      const data=encode(jpegKey+xml);
      if(data.length>65533)throw Error('JPEG XMP too large');
      return replace(start,end,join(number(0xffe1,2),number(data.length+2,2),data));
    }};
  }
  if(match(0,'\x89PNG\r\n\x1a\n')&&match(12,'IHDR')) {
    for(let p=8;p<bytes.length;) {
      const end=p+12+v.getUint32(p);
      if(end>bytes.length)throw Error('PNG');
      if(match(p+4,'tEXt')&&match(p+8,pngKey)){
        found([p,end,p+8+pngKey.length,end-4]);
      }
      if(match(p+4,'iTXt')&&match(p+8,pngKey)){
        if(!match(p+8,pngKey+'\0\0\0\0')||v.getUint32(end-4)!==crc(bytes.subarray(p+4,end-4)))throw Error('PNG XMP');
        found([p,end,p+8+pngKey.length+4,end-4]);
      }
      p=end;
    }
    const [start,end,a,b]=packet||[33,33];
    return {format:'png',xml:packet?decode(bytes.subarray(a,b)):blank,write(xml){
      const part=encode('iTXt'+pngKey+'\0\0\0\0'+xml);
      return replace(start,end,join(number(part.length-4),part,number(crc(part))));
    }};
  }
  if(match(0,'RIFF')&&match(8,'WEBP')&&v.getUint32(4,true)===bytes.length-8) {
    for(let p=12;p<bytes.length;) {
      const size=v.getUint32(p+4,true),end=p+8+size+(size%2);
      if(end>bytes.length)throw Error('WebP');
      if(match(p,'XMP '))found([p,end,p+8,p+8+size]);
      p=end;
    }
    const [start,end,a,b]=packet||[bytes.length,bytes.length];
    return {format:'webp',xml:packet?decode(bytes.subarray(a,b)):blank,write(xml){
      const data=encode(xml);
      let out=replace(start,end,join(encode('XMP '),number(data.length,4,true),data,new Uint8Array(data.length%2)));
      if(!match(12,'VP8X')) {
        let w,h,flags=4;
        if(match(12,'VP8 ')){
          w=(v.getUint16(26,true)&16383)-1;h=(v.getUint16(28,true)&16383)-1;
        } else if(match(12,'VP8L')){
          const packed=v.getUint32(21,true);
          w=packed&16383;h=(packed>>>14)&16383;flags|=(packed>>>28&1)*16;
        } else throw Error('WebP header');
        out=join(out.subarray(0,12),encode('VP8X'),number(10,4,true),number(flags,4,true),number(w,3,true),number(h,3,true),out.subarray(12));
      } else out[20]|=4;
      out.set(number(out.length-8,4,true),4);
      return out;
    }};
  }
  throw Error('Unsupported image container');
}

export function prepareXmp(bytes,id,date,tool='Actor') {
  const file=container(bytes);
  if(!/^[a-zA-Z0-9_-]{1,48}$/.test(tool)||!/^[a-f0-9]{24}$/.test(id)||!/^[-0-9TZ:.]+$/.test(date)||file.xml.includes(tag))throw Error('Invalid or existing MIM metadata');
  const end=file.xml.lastIndexOf('</rdf:RDF>');
  if(end<0)throw Error('Unsupported XMP');
  const description='<rdf:Description rdf:about="" xmlns:mim="https://aistage.one/ns/mim/1.0/">'+
    '<mim:Identifier>'+id+'</mim:Identifier><mim:Issuer>AISTAGE.ONE</mim:Issuer>'+
    '<mim:Tool>'+tool+'</mim:Tool><mim:RegisteredAt>'+date+'</mim:RegisteredAt>'+tag+close+'</rdf:Description>';
  const xml=file.xml.slice(0,end)+description+file.xml.slice(end);
  return {format:file.format,write:proof=>file.write(xml.replace(tag+close,tag+proof+close))};
}

export function readXmp(bytes) {
  const file=container(bytes);
  const start=file.xml.indexOf(tag);
  if(start<0)return null;
  const end=file.xml.indexOf(close,start);
  const proof=file.xml.slice(start+tag.length,end);
  if(end<0||proof.length>8192||!/^[\w-]+\.[\w-]+$/.test(proof))throw Error('Invalid proof');
  const normalized=file.write(file.xml.slice(0,start+tag.length)+file.xml.slice(end));
  return {proof,normalized};
}
