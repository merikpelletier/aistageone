// Offsets use the same UTF-16 units as textarea selections. Never store labels in the script.
export const cues = {
  neutral:['Neutre','Neutral'], irritated:['Irritation','Irritated'], angry:['Colère','Angry'],
  sad:['Tristesse','Sad'], happy:['Joie','Happy'], scared:['Peur','Scared'],
  surprised:['Surprise','Surprised'], sarcastic:['Sarcasme','Sarcastic'],
  whispers:['Chuchoter','Whisper'], shouts:['Crier','Shout'], laughs:['Rire','Laugh'],
  sighs:['Soupirer','Sigh'], hesitates:['Hésiter','Hesitate'], crying:['Pleurer','Cry'],
  inhales:['Inspirer','Inhale'], 'short pause':['Pause courte','Short pause'],
  'long pause':['Pause longue','Long pause'],
  french_accent:['Accent français','French accent'], english_accent:['Accent anglais','English accent'],
  quebec_accent:['Accent québécois','Quebec French accent'], parisian_accent:['Accent parisien','Parisian French accent'],
  british_accent:['Accent britannique','British accent'], american_accent:['Accent américain','American accent']
};
const accentTags={
  french_accent:'strong French accent', english_accent:'strong English accent',
  quebec_accent:'Quebec French accent', parisian_accent:'Parisian French accent',
  british_accent:'British accent', american_accent:'American accent'
};
export const controls = {
  speed:['Vitesse','Speed',0.7,1.2,1],
  stability:['Stabilité','Stability',0,1,0.5],
  style:['Style','Style',0,1,0],
  similarity_boost:['Similarité','Similarity',0,1,0.75]
};
function marks(box){
  return (box.tts_cues || []).filter(c=>Object.hasOwn(cues,c.key) && Number.isInteger(c.at) &&
    c.at>=0 && c.at<=box.text.length).sort((a,b)=>a.at-b.at);
}
export function directionInput(box,custom){
  const values={};
  if(!custom)for(const [key,[,,min,max]] of Object.entries(controls)){
    const n=box.tts_settings?.[key];
    if(Number.isFinite(n))values[key]=Math.max(min,Math.min(max,n));
  }
  const list=marks(box);
  if(list.length){
    let text=box.text;
    for(const {at,key} of list.reverse()){
      const left=text.slice(0,at),right=text.slice(at);
      text=left+(/\S$/.test(left)?' ':'')+'['+(accentTags[key]??key)+']'+(/^\S/.test(right)?' ':'')+right;
    }
    values.text=text;
  }
  return values;
}
export function directionStamp(box,custom){
  const input=directionInput(box,custom);
  return Object.keys(input).length?JSON.stringify(input):'';
}

export function projectText(rows,value,L){
  const tokens=[];
  let display='',last=0;
  for(const row of rows){
    for(const cue of marks(row.box)){
      const pos=row.start+cue.at;
      display+=value.slice(last,pos);
      const start=display.length;
      display+='⟦'+L('cue.'+cue.key.replace(' ','_'),...cues[cue.key])+'⟧';
      tokens.push({start,end:display.length,pos,key:cue.key,row:row.index});
      last=pos;
    }
  }
  display+=value.slice(last);
  const plain=i=>i-tokens.reduce((n,t)=>n+Math.max(0,Math.min(i,t.end)-t.start),0);
  const visual=(i,after=true)=>i+tokens.reduce((n,t)=>n+(t.pos<i||(after&&t.pos===i)?t.end-t.start:0),0);
  return {display,tokens,plain,visual};
}

// Expand edits touching a label to the entire label. Keep adjacent script text intact.
export function editProjection(view,next,caret){
  const {display,tokens,plain}=view;
  let a=0,b=display.length,z=next.length;
  while(z>caret && b>0 && display[b-1]===next[z-1]){b--;z--;}
  while(a<Math.min(b,z)&&display[a]===next[a])a++;
  const inserted=next.slice(a,z);
  const from=plain(a),to=plain(b);
  const keep=tokens.filter(t=>t.end<=a||t.start>=b).map(t=>({
    ...t,pos:t.start>=b?t.pos+inserted.length-(to-from):t.pos
  }));
  return {from,to,inserted,keep,caret:from+inserted.length};
}
