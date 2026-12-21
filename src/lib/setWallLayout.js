// Store IDs only, so a changed reference sheet supplies the latest image.
export function wallInventory(guides,composition){
  const entries=new Map();
  for(const [source,list] of [['ref',guides],['composition',composition||[]]]){
    for(const item of list){
      if(!item?.image_url)continue;
      const key=source+':'+(item.id||item.image_url);
      entries.set(key,{...item,key});
    }
  }
  return entries;
}

const normalize=name=>String(name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const surface=item=>item.profile?.type==='texture'||/\b(papier peint|wallpaper)\b/.test(normalize(item.name));
const x=item=>item.bbox?(item.bbox[0]+item.bbox[2])/2:500;

// Suggestions are opt-in. Screen X in the master is only an initial ordering.
export function suggestWall(inventory,label){
  const side=label==='Left'?/\b(gauche|left)\b/:label==='Right'?/\b(droit[e]?|right)\b/:/\b(contrechamp|reverse|rear wall|mur arriere)\b/;
  const rows=[];
  for(const item of inventory.values()){
    const name=normalize(item.name);
    const material=surface(item);
    const furniture=/\b(canape|sofa|couch|table d.appoint|side table|end table)\b/.test(name);
    if(!material&&(!side.test(name)||(!furniture&&label!=='Reverse'&&!/\b(mur|wall|porte|door|bibliotheque|bookcase)\b/.test(name))))continue;
    const layer=material?'surface':furniture?'front':'wall';
    const rank=material?2:furniture?1:0;
    rows.push({item,layer,rank,name});
  }
  rows.sort((a,b)=>a.rank-b.rank||x(a.item)-x(b.item));
  // A console below a print shares its horizontal position, even if its box is wider.
  for(let i=0;i<rows.length;i++){
    const art=rows[i];
    if(!/\b(tableau|affiche|poster|painting|print)\b/.test(art.name)||!art.item.bbox)continue;
    const j=rows.findIndex((r,k)=>k>i&&/\b(console|meubles? d.appoint|sideboard)\b/.test(r.name)
      &&r.item.bbox&&x(art.item)>=r.item.bbox[0]&&x(art.item)<=r.item.bbox[2]);
    if(j!==-1){
      const [consoleRow]=rows.splice(j,1);
      rows.splice(++i,0,{...consoleRow,layer:'below'});
    }
  }
  return rows.map(({item,layer})=>({key:item.key,layer}));
}

export function resolveWall(inventory,layout){
  const rows=layout.map(row=>({...row,item:inventory.get(row.key)}));
  const invalid=rows.some((row,i)=>!row.item||(row.layer==='below'&&rows[i-1]?.layer!=='wall'));
  return {rows,invalid};
}

export function wallInstructions(rows,locations){
  let column=0;
  const placements=rows.map(({item,layer})=>{
    if(layer==='wall')column++;
    return [locations.get(item.image_url),item.name,layer,
      layer==='wall'||layer==='below'?column:null,layer==='surface'?item.profile:undefined];
  });
  return '\nWALL LAYOUT (takes precedence over generic continuity). Input 1 supplies geometry, scale, light and palette. Never transfer features of perpendicular or opposite walls onto this wall. Only include the listed reference objects. Keep existing architectural finishes. Do not copy the reference sheet, labels or grid. Each row is one instance even when images repeat.'
    +'\n[image ID, name, layer, column, material settings] '+JSON.stringify(placements)
    +'\nFacing the new wall, wall columns run strictly from viewer left to right in ascending order. Below means directly beneath the previous object, centered in its column. Front items stand in front of the wall in their own left-to-right order, retaining depth and orientation. Show the seating face of any sofa against this wall. Surface samples cover the corresponding material at the original scale and are never framed objects.';
}
