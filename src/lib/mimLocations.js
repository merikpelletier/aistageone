import {parseNovelBookContent,usesNovelReader} from './novelBookContent.js';

export function mimLocations(pages,dossier,pageLabel) {
  const novel=usesNovelReader(dossier);
  let number=0;
  return pages.flatMap((p,i)=>{
    if(p.is_hidden_from_public||p.page_type==='index')return [];
    const text=novel&&p.page_type==='text';
    const count=text?Math.max(1,parseNovelBookContent(p.content||'').length):1;
    return Array.from({length:count},(_,sheet)=>{
      const page=text?++number:i+1;
      const title=p.title||p.episode_title;
      return {key:JSON.stringify([p.id,sheet]),chapter:p.id,sheet,page,title,
        label:[title,pageLabel+' '+page].filter(Boolean).join(' · ')};
    });
  });
}

export function findPosition(locations,position) {
  if(!position)return null;
  return locations.find(l=>l.chapter===position.chapter&&l.sheet===position.sheet)||null;
}
