// Versioned encoding in the existing private note fields. Legacy text is preserved verbatim.
const marker='@aistage:writer-notes:v1\n';
export const writerNoteStatuses=['discussion','validated','integrated','archived'];
const valid=n=>n&&typeof n.id==='string'&&typeof n.content==='string'&&writerNoteStatuses.includes(n.status)&&[n.created_at,n.updated_at].every(v=>v===null||typeof v==='string');
function parsed(raw){
 if(typeof raw!=='string'||!raw.startsWith(marker))return null;
 try{const a=JSON.parse(raw.slice(marker.length));return Array.isArray(a)&&a.every(valid)&&new Set(a.map(n=>n.id)).size===a.length?a:null;}catch{return null;}
}
export const hasStructuredWriterNotes=raw=>parsed(raw)!==null;
export function writerNotes(raw){
 return parsed(raw)??(raw?[{id:'legacy',content:raw,status:'discussion',created_at:null,updated_at:null}]:[]);
}
export function encodeWriterNotes(notes){
 if(!notes.every(valid)||new Set(notes.map(n=>n.id)).size!==notes.length)throw Error('Invalid note entries');
 const raw=marker+JSON.stringify(notes);
 if(raw.length>20000)throw Error('Note field limit exceeded');
 return raw;
}
export function addWriterNote(raw,{id,content,status='discussion',now}){
 if(typeof content!=='string'||!content.trim())throw Error('Note content is required');
 return encodeWriterNotes([...writerNotes(raw),{id,content,status,created_at:now,updated_at:now}]);
}
export function editWriterNote(raw,id,changes,now){
 const notes=writerNotes(raw);
 if(!notes.some(n=>n.id===id))throw Error('Note not found');
 if(Object.hasOwn(changes,'content')&&(!changes.content||!changes.content.trim()))throw Error('Note content is required');
 return encodeWriterNotes(notes.map(n=>n.id===id?{...n,...changes,updated_at:now}:n));
}
