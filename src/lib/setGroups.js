import {validBox} from './setInventory.js';

export function letter(index) {
  let code='';
  for(let i=index+1;i>0;i=Math.floor((i-1)/26))code=String.fromCharCode(65+(i-1)%26)+code;
  return code;
}

export function groupBox(start,end){
  const [x,y]=start,[u,v]=end;
  return [Math.min(x,u),Math.min(y,v),Math.max(x,u),Math.max(y,v)];
}

export function inside(rect,box) {
  if(!validBox(box))return false;
  const x=(box[0]+box[2])/2,y=(box[1]+box[3])/2;
  return x>=rect[0]&&x<=rect[2]&&y>=rect[1]&&y<=rect[3];
}

// Use the actual image layout, not just the desired format of the next generation.
export function viewCells(item,split){
  const fraction=split?split/100:null;
  const full={key:'full',rect:[0,0,1,1]};
  if(!item.board?.url||item.board.url!==item.image_url)return [full];
  if(item.board.type==='texture'){
    const x=fraction||2/3;
    return [{key:'pattern',rect:[0,0,x,1]},{key:'detail',rect:[x,0,1-x,1]},full];
  }
  if(item.profile?.type==='texture')return [full];
  const y=fraction||.5;
  return [...['front','left','back','right','three','macro'].map((key,i)=>({
    key,rect:[(i%3)/3,i<3?0:y,1/3,i<3?y:1-y]
  })),full];
}

export function boxesFor(group,row){
  if(group.boxes?.[row.id])return group.boxes[row.id].filter(validBox);
  return row.source_image_url===group.source&&validBox(row.bbox)?[row.bbox]:[];
}

export function compileGroup(group,items){
  const inventory=new Map(items.map(row=>[row.id,row]));
  const zones=new Map(),missing=[];
  for(const id of group.ids){
    const row=inventory.get(id);
    if(!row?.image_url){missing.push(id);continue;}
    const cells=viewCells(row,group.splits?.[row.id]);
    const key=JSON.stringify([row.image_url,cells.map(c=>c.key),row.profile?.type||'object']);
    if(!zones.has(key)){
      const selected=cells.filter(cell=>group.views?.[id]?.includes(cell.key));
      zones.set(key,{number:zones.size+1,code:letter(zones.size),cells,
        views:selected.length?selected:[cells[0]],rows:[],entries:[]});
    }
    const zone=zones.get(key);
    zone.rows.push(row);
    zone.entries.push({row,boxes:boxesFor(group,row)});
  }
  return {zones:[...zones.values()],missing};
}

export function createGroup(name,source,ids=[]){
  return {id:crypto.randomUUID(),name,source,ids,boxes:{},views:{},splits:{},directions:{},notes:''};
}

// These are editable suggestions only. Never change the reference cards.
export function suggestGroups(rows,source,labels){
  const bins=labels.map(()=>[]);
  for(const row of rows){
    if(!row.id||!row.image_url||row.source_image_url!==source||!validBox(row.bbox))continue;
    const name=(row.name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    let i=4;
    if(row.profile?.type==='texture'||/papier peint|wallpaper|rev[eê]tement|flooring/.test(name))i=0;
    else if(/porte\b|fenetre|door\b|window|draperie|curtain/.test(name))i=1;
    else if(/cheminee|foyer|fireplace|mantel|pendule|horloge|clock|portrait|chandelier|vase|ornement|element decoratif/.test(name))i=2;
    else if(row.role==='furniture'||/tapis|rug\b|carpet/.test(name))i=3;
    bins[i].push(row.id);
  }
  return bins.flatMap((ids,i)=>ids.length?[createGroup(labels[i],source,ids)]:[]);
}

export function groupInstructions(group,zones,t){
  const lines=[group.wall?t('placeWall','Place chaque référence dans sa zone numérotée.','Place each reference in its numbered zone.'):t('preserve','Conserve le cadrage, la perspective, les proportions, les orientations, la lumière et tous les éléments hors des zones indiquées. Ne reproduis ni chiffres, ni cadres, ni lettres.','Preserve framing, perspective, proportions, orientations, lighting and everything outside the indicated zones. Do not render numbers, boxes or letters.')];
  for(const zone of zones){
    const row=zone.rows[0],texture=row.profile?.type==='texture';
    const names=zone.rows.map(r=>r.name).join(', ');
    const action=texture?t('cover','Applique la texture','Apply texture'):group.wall?t('insert','Place la référence','Place reference'):t('use','Remplace les éléments indiqués par la référence','Replace the marked items with reference');
    const axes={free:t('free','libre','free'),none:t('none','aucun','none'),horizontal:'horizontal',vertical:'vertical',both:t('both','deux axes','both axes')};
    const settings=texture?[row.profile.scale,t('dir','Sens','Direction')+' '+axes[row.profile.direction],t('seams','Raccords','Repeat')+' '+axes[row.profile.repeat]].filter(Boolean).join(' · '):'';
    lines.push(['Zone '+zone.number+' — '+action+' '+zone.code+' ('+names+').',settings,group.directions[row.id]].filter(Boolean).join(' '));
  }
  return [...lines,group.notes].filter(Boolean).join('\n');
}
