// Heights are measured from the finished floor. Image coordinates start at the top.
export const bands={ceiling:0,floor:14};
export function validGeometry(g){
  const levels=['rail','door','crown','height'].map(k=>g[k]).filter(v=>v!=null);
  return Object.entries(g).every(([key,v])=>Number.isFinite(v)&&(key==='ceiling'?v>=0:v>0))&&
    [g.ceiling,g.floor].every(v=>v==null||v<=30)&&
    levels.every((v,i)=>!i||v>levels[i-1]);
}

export function wallLevels(g){
  const top=(g.ceiling??bands.ceiling)*10,bottom=1000-(g.floor??bands.floor)*10;
  const levels={ceiling:Math.round(top),floor:Math.round(bottom)};
  for(const k of ['rail','door','crown']){
    if(g.height&&g[k])levels[k]=Math.round(bottom-(bottom-top)*g[k]/g.height);
  }
  return levels;
}

export function elevation(g={},label,reverse='interior',existing=false){
  if(!['Left','Right','Reverse'].includes(label)||label==='Reverse'&&!['auto','interior'].includes(reverse))return '';
  const names={rail:'wainscot top',door:'door head',crown:'crown moulding bottom',ceiling:'wall/ceiling seam',floor:'wall/floor seam'};
  const levels=wallLevels(g);
  const measures=[g[label]&&'width '+g[label]+' cm',g.height&&'height '+g.height+' cm',
    g.Hero&&'main reference wall width for scale '+g.Hero+' cm',
    ...['rail','door','crown'].map(k=>g[k]&&names[k]+' '+g[k]+' cm above floor')].filter(Boolean);
  const lines=Object.entries(levels).map(([k,y])=>names[k]+' y='+y);
  return '\nINTERIOR WALL ONLY (skip for exteriors). '+(existing?
    'Match the approved wall geometry and seams exactly. Only apply dimensions within editable regions.':
    'Single flat frontal elevation. Both physical corners coincide with the outermost pixel columns x=0 and x=1000. Zero visible width of either adjacent wall. No receding side planes, vertical corner shadows or wrapping trim. Extend horizontal seams across the full width. Keep the floor visible. '+(levels.ceiling===0?
      'Zero visible ceiling. Start at the upper wall moulding, with no ceiling surface, coffers or beams above it. ':
      'Show the specified ceiling band. ')+lines.join(', ')+' (top y=0, bottom y=1000).')+
    (measures.length?' Physical dimensions: '+measures.join(', ')+'.':'')+
    ' Keep planned furniture placement. Match trim levels across views. Never add fixtures just to illustrate heights. No printed measurements, guides or annotations.';
}

export function edgeInstruction(left,right){
  return 'Edit image 1 in place. Remove side wall returns ONLY in '+[
    left&&'the leftmost '+left+'%',right&&'the rightmost '+right+'%'
  ].filter(Boolean).join(' and ')+'. Extend the front wall into those strips, continuing the exact wallpaper pattern, horizontal mouldings, ceiling and floor in perfect alignment. Preserve all objects, exposure, shadows, colour and perspective of the central image. Do not recenter, crop, relight, add furniture or text.';
}

export function compositeEdges(ctx,original,changed,left,right){
  const {width,height}=ctx.canvas;
  ctx.drawImage(original,0,0,width,height);
  ctx.save();
  ctx.beginPath();
  const l=Math.round(width*left/100),r=Math.round(width*right/100);
  if(l)ctx.rect(0,0,l,height);
  if(r)ctx.rect(width-r,0,r,height);
  ctx.clip();
  ctx.drawImage(changed,0,0,width,height);
  ctx.restore();
}
