import {prepareXmp,readXmp} from './mim-xmp.js';
import {mediaInfo} from './mim-media.js';

// The private key stays on the server. Reconstruct only the bytes covered by
// the receipt, locally, and refuse to attach it to a changed original.
export async function markedBlob(original,{record,proof}){
  if(original.size>52428800||!['MIM/Media/1','MIM/Actor/1'].includes(record.schema))throw Error('Unsupported receipt');
  const input=new Uint8Array(await original.arrayBuffer());
  const media=mediaInfo(input);
  const editor=media||prepareXmp(input,record.id,record.recordedAt,record.tool||'Actor');
  if(editor.proof||editor.format!==record.format)throw Error('Unexpected container');
  const bytes=editor.write(proof);
  const check=media?mediaInfo(bytes):readXmp(bytes);
  if(check?.proof!==proof)throw Error('Invalid metadata');
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',check.normalized));
  if(Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')!==record.sha256)throw Error('Original changed');
  return new Blob([bytes],{type:editor.mime||'image/'+editor.format});
}
