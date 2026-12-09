export const THEMES = {
  children: {label:'Children',background:'#FFF2E4',secondary:'#CDEEE6',text:'#263E45',accent:'#A83E35',titleFont:'rounded',bodyFont:'rounded',indexStyle:'cards',radius:24},
  story: {label:'Illustrated story',background:'#F4E9DC',secondary:'#FFF9F1',text:'#45352D',accent:'#8B4B3B',titleFont:'serif',bodyFont:'serif',indexStyle:'cards',radius:14},
  magazine: {label:'Premium magazine',background:'#F5F4EF',secondary:'#E9E4DA',text:'#272727',accent:'#555045',titleFont:'serif',bodyFont:'sans',indexStyle:'mosaic',radius:4},
  cinema: {label:'Cinema',background:'#10151C',secondary:'#222B38',text:'#F5F6F8',accent:'#D5E8F5',titleFont:'sans',bodyFont:'sans',indexStyle:'cards',radius:8},
  scifi: {label:'Science fiction',background:'#081B23',secondary:'#15343F',text:'#DEF8FA',accent:'#64D6D4',titleFont:'mono',bodyFont:'sans',indexStyle:'mosaic',radius:6},
  minimal: {label:'Minimal',background:'#FFFFFF',secondary:'#F0F2F3',text:'#202326',accent:'#354D60',titleFont:'sans',bodyFont:'sans',indexStyle:'list',radius:8},
  novel_midnight: {label:'Novel — Midnight',background:'#0B1015',secondary:'#121B23',text:'#EEEAE2',accent:'#8ECBD4',titleFont:'serif',bodyFont:'serif',indexStyle:'list',radius:4,readerFontSize:19,readerLineHeight:1.88,readerMaxWidth:820,paragraphSpacing:1.18,dropCaps:true,sceneSeparator:'ornament'},
  novel_classic: {label:'Novel — Classic',background:'#171411',secondary:'#211C17',text:'#F1E8D9',accent:'#C49A6C',titleFont:'serif',bodyFont:'serif',indexStyle:'list',radius:2,readerFontSize:19,readerLineHeight:1.9,readerMaxWidth:780,paragraphSpacing:1.2,dropCaps:true,sceneSeparator:'minimal'},
  novel_paper: {label:'Novel — Paper',background:'#F4EFE6',secondary:'#E9E0D4',text:'#2B2723',accent:'#8B6148',titleFont:'serif',bodyFont:'serif',indexStyle:'list',radius:2,readerFontSize:19,readerLineHeight:1.9,readerMaxWidth:760,paragraphSpacing:1.18,dropCaps:true,sceneSeparator:'ornament'}
};
export const FONTS={rounded:{label:'Rounded',family:'"Trebuchet MS", "Arial Rounded MT Bold", system-ui, sans-serif'},sans:{label:'Sans serif',family:'Arial, Helvetica, sans-serif'},serif:{label:'Serif',family:'Georgia, "Times New Roman", serif'},mono:{label:'Monospace',family:'"Courier New", monospace'}};
export const INDEX_STYLES={cards:'Illustrated cards',mosaic:'Mosaic',list:'Classic list'};
const hex=(value,fallback)=>/^#[0-9a-f]{6}$/i.test(value||'')?value:fallback;
const boundedNumber=(value,fallback,min,max)=>Number.isFinite(Number(value))?Math.min(max,Math.max(min,Number(value))):fallback;
export function resolveAppearance(value){
  if(!value || !Object.hasOwn(THEMES,value.preset))return null;
  const base=THEMES[value.preset];
  return {
    ...base,
    preset:value.preset,
    background:hex(value.background,base.background),
    secondary:hex(value.secondary,base.secondary),
    text:hex(value.text,base.text),
    accent:hex(value.accent,base.accent),
    titleFont:Object.hasOwn(FONTS,value.titleFont)?value.titleFont:base.titleFont,
    bodyFont:Object.hasOwn(FONTS,value.bodyFont)?value.bodyFont:base.bodyFont,
    indexStyle:Object.hasOwn(INDEX_STYLES,value.indexStyle)?value.indexStyle:base.indexStyle,
    readerFontSize:boundedNumber(value.readerFontSize,base.readerFontSize||19,15,28),
    readerLineHeight:boundedNumber(value.readerLineHeight,base.readerLineHeight||1.88,1.5,2.2),
    readerMaxWidth:boundedNumber(value.readerMaxWidth,base.readerMaxWidth||820,560,1100),
    paragraphSpacing:boundedNumber(value.paragraphSpacing,base.paragraphSpacing||1.18,0.6,2),
    dropCaps:typeof value.dropCaps==='boolean'?value.dropCaps:Boolean(base.dropCaps),
    sceneSeparator:['ornament','minimal','none'].includes(value.sceneSeparator)?value.sceneSeparator:(base.sceneSeparator||'ornament'),
    backgroundImage:typeof value.backgroundImage==='string' && /^https:\/\//i.test(value.backgroundImage)?value.backgroundImage:''
  };
}
export function appearanceStyle(a){
  if(!a)return {};
  return {'--dossier-bg':a.background,'--dossier-secondary':a.secondary,'--dossier-text':a.text,'--dossier-accent':a.accent,'--dossier-accent-text':contrastText(a.accent),'--dossier-radius':a.radius+'px','--dossier-title-font':FONTS[a.titleFont].family,'--dossier-body-font':FONTS[a.bodyFont].family,backgroundColor:a.background,color:a.text,fontFamily:FONTS[a.bodyFont].family,...(a.backgroundImage?{backgroundImage:'url('+JSON.stringify(a.backgroundImage)+')',backgroundSize:'cover',backgroundPosition:'center'}:{})};
}
function contrastText(hex){
  const rgb=hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4));
  return (0.2126*rgb[0]+0.7152*rgb[1]+0.0722*rgb[2])>0.179?'#111111':'#FFFFFF';
}
