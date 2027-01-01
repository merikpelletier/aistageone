import {wordsOf} from './scenoramaLineShots.js';

export function sceneRows(boxes) {
  let offset=0;
  return boxes.map((box,index)=>{
    const start=offset, end=start+box.text.length;
    offset=end+2;
    return {box,index,start,end,words:wordsOf(box.text)};
  });
}

// Cuts are word boundaries on one continuous voice take. Only validation in
// Montage creates an edit. Also expose boundaries already owned by the edit.
export function passages(rows,edits) {
  return rows.flatMap(row=>{
    const {box,words,start}=row, n=words.length;
    if(!n) return [];
    const linked=edits.filter(e=>e.timing.line_id===box.id);
    const pinned=new Set(linked.flatMap(({timing:t})=>[Math.round(t.from*n),Math.round(t.to*n)]));
    const edges=[...new Set([0,...pinned,...(box.shot_breaks??[]),n])]
      .filter(i=>Number.isInteger(i)&&i>=0&&i<=n).sort((a,b)=>a-b);
    return edges.slice(1).map((last,i)=>{
      const first=edges[i], a=words[first].start,b=words[last-1].end;
      const edit=linked.find(({timing:t})=>t.from===first/n&&t.to===last/n);
      return {row,first,last,edit,merge:first>0&&!pinned.has(first),start:start+a,end:start+b,text:box.text.slice(a,b)};
    });
  });
}

export function boundary(row,caret){
  const pos=caret-row.start;
  const i=row.words.findIndex(w=>w.start>=pos);
  return i>0 && row.words[i-1].end<=pos ? i : null;
}

// Translate pending cuts after a local edit, keeping the first unchanged word
// on the right of each cut as the anchor.
export function reviseLine(box,text){
  const old=box.text;
  if(text===old)return box;
  let left=0, right=0;
  while(left<Math.min(old.length,text.length)&&old[left]===text[left])left++;
  while(right<Math.min(old.length,text.length)-left&&old.at(-1-right)===text.at(-1-right))right++;
  const prev=wordsOf(old),next=wordsOf(text);
  const cuts=(box.shot_breaks??[]).map(i=>{
    const at=prev[i]?.start;
    if(at==null)return -1;
    const pos=at>=old.length-right ? at+text.length-old.length : at<=left ? at : left;
    return next.findIndex(w=>w.start>=pos);
  }).filter(i=>i>0);
  return {...box,text,shot_breaks:[...new Set(cuts)],audio_stale:true};
}

export function qualify(row,first,last,type) {
  const {box,words}=row;
  if(first===0 && last===words.length){
    if(box.type===type)return [box];
    return [{...box,type,speaker_id:'',voice:'',audio_stale:true}];
  }
  const ranges=[[0,first],[first,last],[last,words.length]].filter(([a,b])=>a<b);
  return ranges.map(([a,b],i)=>{
    const kind=a===first ? type : box.type;
    const same=box.type===kind;
    const start=words[a].start,end=words[b-1].end;
    const cues=(box.tts_cues??[]).filter(c=>(!a||c.at>words[a-1].end)&&(b===words.length||c.at<=end))
      .map(c=>({...c,at:Math.max(0,Math.min(end-start,c.at-start))}));
    return {...(i===0?box:{id:crypto.randomUUID()}),type:kind,
      ...(box.tts_cues?{tts_cues:cues}:{}),...(box.tts_settings?{tts_settings:box.tts_settings}:{}),
      speaker_id:same?box.speaker_id:'',voice:same?box.voice:'',
      text:box.text.slice(words[a].start,words[b-1].end),audio_stale:true,
      shot_breaks:(box.shot_breaks??[]).filter(k=>k>a&&k<b).map(k=>k-a)};
  });
}
