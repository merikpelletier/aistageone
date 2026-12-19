// Shared property scopes for the existing landing CMS. No new database tables.
export const DIGITAL_PROPERTIES = [
  {key:'sckript', name:'SCKRIPT', domains:['sckriptmedia.com','www.sckriptmedia.com'], language:'en', colors:['#111315','#c6d9bd','#e6c991'], title:['Characters for every story.','Des personnages pour chaque histoire.'], body:['Digital characters and costumes for games, film and virtual worlds.','Personnages et costumes numériques pour les jeux, le cinéma et les univers virtuels.'], pillars:[['Historical','Historique'],['Fantasy','Fantastique'],['Science fiction','Science-fiction'],['Character design','Création de personnages']]},
  {key:'thinkdrag', name:'THINKDRAG', domains:['thinkdrag.com','www.thinkdrag.com'], language:'en', colors:['#100c1b','#ff9de0','#ffd3ed'], title:['Welcome to Glamtopia.','Bienvenue à Glamtopia.'], body:['An imaginary world of creativity, performance and self-expression.','Un univers imaginaire de créativité, de performance et d’expression de soi.'], pillars:[['Explore','Explorer'],['Perform','Se produire'],['Connect','Créer des liens'],['Glamtopia','Glamtopia']]},
  {key:'cochon-savant', name:'LE COCHON SAVANT', domains:[], language:'fr', colors:['#142324','#f1c55c','#ffe3a0'], title:['Curiosity opens new worlds.','La curiosité ouvre de nouveaux mondes.'], body:['A place to discover, explore and learn.','Un espace pour découvrir, explorer et apprendre.'], pillars:[['Discover','Découvrir'],['Explore','Explorer'],['Learn','Apprendre'],['Imagine','Imaginer']]},
];
export const getProperty = key => DIGITAL_PROPERTIES.find(p=>p.key===key);
export const propertyForHost = (host = typeof window==='undefined'?'':window.location.hostname) => DIGITAL_PROPERTIES.find(p=>p.domains.includes(host.toLowerCase()));
export const propertyPrefix = key => 'property:'+key+':';
export const scopeLandingQuery = (query, key) => key ? query.like('section_key',propertyPrefix(key)+'%') : query.not('section_key','like','property:%');
export const unScopeLandingRecords = (rows,key) => key ? rows.map(row=>({...row,section_key:row.section_key.slice(propertyPrefix(key).length)})) : rows;
export const scopeSectionKey = (key,section) => key ? propertyPrefix(key)+section : section;
const defaultSection=(section_key,title,sort_order,extra={})=>({section_key,title,sort_order,is_active:true,media_type:'image',...extra});
export function defaultPropertyLanding(key) {
  const p=getProperty(key); if(!p)return {sections:[],items:[]};
  const sections=[
    defaultSection('header',p.name,0,{button_1_label:'Discover',button_1_url:'#vision',button_2_label:'Discover',button_2_url:'#vision',fr_content:{button_1_label:'Découvrir',button_2_label:'Découvrir'}}),
    defaultSection('hero',p.title[0],10,{eyebrow:p.name,body:p.body[0],button_1_label:'Explore',button_1_url:'#vision',fr_content:{title:p.title[1],body:p.body[1],button_1_label:'Explorer'}}),
    defaultSection('pillars_section','Collections',20,{fr_content:{title:'Collections'}}),
    defaultSection('studio','Discover our world',30,{body:p.body[0],fr_content:{title:'Découvrez notre univers',body:p.body[1]}}),
    defaultSection('studio_preview','Watch',31,{fr_content:{title:'Regarder'}}),
    defaultSection('join_cast','Explore more',40,{is_active:false,fr_content:{title:'Explorez davantage'}}),
    defaultSection('hero_note','Discover',11,{is_active:false,fr_content:{title:'Découvrir'}}),
    defaultSection('footer',p.name,100,{body:p.body[0],fr_content:{body:p.body[1]}}),
    defaultSection('brand_theme',p.colors[0],-10,{subtitle:p.colors[1],eyebrow:p.colors[2]}),
    defaultSection('contact','Contact us',90,{body:'Have a question or a project in mind? Get in touch.',button_1_label:'Send message',fr_content:{title:'Contactez-nous',body:'Une question ou un projet en tête? Écrivez-nous.',button_1_label:'Envoyer le message'}}),
  ];
  const items=[...p.pillars.map(([title,fr],i)=>({section_key:'pillars',title,fr_content:{title:fr},sort_order:10*(i+1),is_active:true,media_type:'image'})),
    ...[['header_nav','Collections','Collections','#vision',10],['header_nav','About','À propos','#studio',20],['footer_nav','Collections','Collections','#vision',10],['footer_nav','About','À propos','#studio',20]].map(([section_key,title,fr,link_url,sort_order])=>({section_key,title,link_url,sort_order,is_active:true,media_type:'image',fr_content:{title:fr}}))];
  if(key==='sckript')for(const [i,id,title] of [[1,'48_6VF4K28k','Sckript Spring 25'],[2,'0usQGgN7U2k','Victorian AI'],[3,'yGEXzCUEbCE','Virtual Characters Kits']])items.push({section_key:'studio_tools',title,media_type:'embed',media_url:'https://www.youtube-nocookie.com/embed/'+id,sort_order:i*10,is_active:true});
  if(key==='sckript') for(const [i,title,link_url] of [[3,'Reallusion','https://marketplace.reallusion.com/iclone/author/Sckript'],[4,'FAB','https://www.fab.com/sellers/Sckript'],[5,'CGTrader','https://www.cgtrader.com/designers/sckript']]) items.push({section_key:'footer_nav',title,link_url,sort_order:i*10,is_active:true,media_type:'image'});
  const brandIndex=DIGITAL_PROPERTIES.indexOf(p)+1;
  const identify=(row,index,kind)=>({...row,fr_content:row.fr_content ?? {},id:'00000000-0000-4000-8'+brandIndex+'0'+kind+'-'+String(index+1).padStart(12,'0')});
  return {sections:sections.map((row,i)=>identify(row,i,1)),items:items.map((row,i)=>identify(row,i,2))};
}
export function brandTheme(property,record) {
  const color=(v,fallback)=>/^#[0-9a-f]{6}$/i.test(v||'')?v:fallback;
  return {background:color(record?.title,property.colors[0]),accent:color(record?.subtitle,property.colors[1]),highlight:color(record?.eyebrow,property.colors[2]),logo:record?.media_url||''};
}

// The existing private landing intake is shared; reserved role markers isolate contact messages from applications.
export const CONTACT_PREFIX = 'property-contact:';
export const contactMarker = key => getProperty(key) ? CONTACT_PREFIX+key : null;
export function propertyContactPayload(key, values) {
  const role_interest=contactMarker(key);
  const field=(name,max)=>String(values[name]??'').trim().slice(0,max);
  const name=field('name',200),email=field('email',254),subject=field('subject',200),company=field('company',200),message=field('message',10000);
  if(!role_interest||!name||!subject||!message||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new Error('Invalid contact details');
  return {name,email,role_interest,message:JSON.stringify({subject,company,message})};
}
export function readPropertyContact(row) {
  try { const value=JSON.parse(row.message); return {subject:String(value.subject??''),company:String(value.company??''),message:String(value.message??'')}; }
  catch { return {subject:'',company:'',message:row.message||''}; }
}
