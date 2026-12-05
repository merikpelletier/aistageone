// Only navigation identifiers, never manuscript content. Scoped to this browser tab and user.
const key=(userId,field)=>'aistage:creative-workspace:v1:'+userId+':'+field;
export function readCreativeWorkspace(userId,field,fallback=null,storage){
 if(!userId)return fallback;
 try{const value=(storage??globalThis.sessionStorage).getItem(key(userId,field));return value===null?fallback:JSON.parse(value);}catch{return fallback;}
}
export function writeCreativeWorkspace(userId,field,value,storage){
 if(!userId)return;
 try{(storage??globalThis.sessionStorage).setItem(key(userId,field),JSON.stringify(value));}catch{/* Navigation works even when storage is unavailable. */}
}
