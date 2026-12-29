// Shared storage slots are also read by existing pilots and the connector.
export const roles=['Hero / Establishing','Wide','Reverse','Left','Right','Detail','Day','Night'];
export const wallSlots=[0,3,4,2];
export const extraSlots=[1,5,6,7];

export function wallName(label,t){
  const names={
    Hero:['Plan principal','Main view'],Left:['Mur gauche','Left wall'],
    Right:['Mur droit','Right wall'],Reverse:['Contrechamp','Reverse']
  };
  const [fr,en]=names[label];
  return t('setdesigner.walls.'+label,{fr,en});
}

export function addSetImage(images,url){
  const index=[...wallSlots,...extraSlots].find(i=>!images[i]);
  if(index===undefined)return images;
  const next=[...images];
  while(next.length<=index)next.push(null);
  next[index]=url;
  return next;
}

export function wallCount(images){
  return wallSlots.filter(i=>images[i]).length;
}

export function savedViews(images){
  return roles.flatMap((role,i)=>images[i]?[{role,url:images[i]}]:[]);
}

export function updateWall(variants,label,time,url,previous){
  const old=variants[label]||{};
  const archive=old.previous||[];
  const prior=previous&&previous!==url&&!archive.some(entry=>entry.url===previous&&entry.time===time)
    ? [...archive,{time,url:previous}]:archive;
  return {...variants,[label]:{...old,[time]:url,previous:prior}};
}
