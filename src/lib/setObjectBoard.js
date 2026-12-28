const angles={
  front:'straight front elevation', left:'true left profile', rear:'straight rear elevation',
  right:'true right profile', three:'front three-quarter product portrait', macro:'macro of a distinctive joint or finish'
};
export const boardViews=Object.keys(angles);

function layoutFor(views) {
  const selected=boardViews.filter(id=>views.includes(id));
  const count=selected.length;
  if(!count)throw new Error('Select at least one view');
  if(count===boardViews.length)return `Landscape 3 columns by 2 rows, six equal cells, left to right:
TOP: straight front elevation, true left profile, straight rear elevation.
BOTTOM: true right profile, front three-quarter product portrait, macro of a distinctive joint or finish.
Rotate the SAME object around its vertical axis. First five views show the entire object at consistent scale with clear margins, no clipping, long lens, aligned baselines. Final cell shows fine material texture of the same object.`;
  const layout=['','one full image without a grid','two equal columns','three equal columns',
    'two rows of two','three cells above and two centered below'][count];
  const framing=selected.some(id=>id!=='macro')
    ? 'Show the entire object in each non-detail view at consistent scale with clear margins and no clipping.'
    : 'Fill the image with the finish detail.';
  return `Render ONLY the following ${count} view(s) once each, in reading order, ${layout}: ${selected.map(id=>angles[id]).join('; ')}. No extra views, repeats or empty panels. ${framing}`;
}

// Mirror the generate-image function's fixed 2K Replicate request and tariff.
export function boardInput(item,notes,context=true,views=boardViews) {
  const subject={
    name:item.name,category:item.role,materials:item.appearance,proportions:item.dimensions,
    location:item.anchor||item.placement,orientation:item.orientation,box:item.bbox,
    constructionNotes:notes.trim()
  };
  return {
    aspect_ratio:'3:2',resolution:'2K',
    prompt:`Create ONE high-resolution photoreal studio reference image of ONE physical set object.
${context?'Image 1 is the target crop. If provided, image 2 is the original scene for identification and missing context only. The box is [left,top,right,bottom] in thousandths of the original image. Isolate the named object, not nearby or overlapping props. ':''}Subject data: ${JSON.stringify(subject)}
Reconstruct a single coherent 3D design before rendering. Preserve the exact silhouette, proportions, number and spacing of parts, asymmetries, colors, material grain, seams, patina and hardware. Use construction notes for hidden features. Infer only necessary unseen surfaces conservatively. Do not upscale or repeat the source photograph.
${layoutFor(views)} Soft neutral studio lighting, subtle contact shadows, seamless light grey background, clean gutters. No room, people, extra accessories, writing, labels, measurements, borders, logos or watermarks.`
  };
}

export function boardGuides(sheet,hero) {
  return (sheet?.extracted_elements||[]).filter(item=>item.continuity && item.source_image_url===hero &&
    item.image_url && (item.image_url===item.board?.url||profileOf(item).type==='texture'));
}

export function viewReferences(hero,composition,guides,locations) {
  const refs=[hero,...composition];
  const surfaces=[];
  const labels=guides.map(item=>{
    if(!refs.includes(item.image_url))refs.push(item.image_url);
    const label=[locations?.get(item.image_url)??refs.indexOf(item.image_url)+1,item.name,item.bbox];
    if(profileOf(item).type==='texture'){
      surfaces.push([...label,profileOf(item)]);
      return null;
    }
    return label;
  }).filter(Boolean);
  const repeated=new Set(labels.map(label=>label[0])).size<labels.length;
  const instruction=labels.length
    ? '\nObject turnarounds [image number, name, original box]: '+JSON.stringify(labels)+'. Each sheet depicts ONE existing object from several angles. Render only its physically visible side in the room. Never reproduce the sheet, grid, background or additional copies.'+(repeated?' A repeated image number describes matching objects at distinct boxes. Keep each listed instance at its own position and orientation.':'')
    : '';
  const textures=surfaces.length?'\nSurface samples [image number, name, sample box, settings]: '+JSON.stringify(surfaces)+'. Apply each material to its indicated surface, respecting scale, direction, repeats and perspective. The box identifies a sample, not the coverage. Never reproduce the sheet or its grid.':'';
  return {refs,instruction:instruction+textures};
}

// Snapshot only the visual identity. The destination owns its frame and placement.
export function copyObjectReference(item) {
  return {
    id:item.id,name:item.name,image_url:item.image_url,profile:profileOf(item),
    role:item.role,appearance:item.appearance,dimensions:item.dimensions,
    board:item.board?.url && item.board.url===item.image_url?{...item.board}:null
  };
}

export function pasteObjectReference(copy,target) {
  if(!copy.image_url || copy.id===target.id)throw Error('Invalid reference copy');
  return {
    image_url:copy.image_url,replacement:true,profile:profileOf(copy),
    board:copy.board?{...copy.board,crop:target.board?.crop||target.image_url||copy.board.crop}:null,
    role:copy.role||target.role,appearance:copy.appearance||target.appearance||'',
    dimensions:copy.dimensions||target.dimensions||''
  };
}

export function profileOf(item) {
  return item.profile || {type:'object',scale:'',direction:'free',repeat:'both'};
}

export function designInput(item,notes,profile,look,visual,adjust,views) {
  const texture=profile.type==='texture';
  const changes=Object.fromEntries(Object.entries(look).filter(([,v])=>v.trim()));
  const selection=texture||adjust?undefined:views;
  const spec=boardInput(item,notes,true,selection);
  if(!texture&&!adjust&&!visual&&!Object.keys(changes).length)return spec;
  const rules=`Image 1 is the identity reference for ${JSON.stringify(item.name)}. ${visual?'Image 2 is a style sample only. Borrow its surface characteristics, never its geometry, layout or surroundings.':''}
Original appearance and dimensions: ${JSON.stringify([item.appearance,item.dimensions])}.
Requested edits override original appearance: ${JSON.stringify(changes)}. Notes: ${JSON.stringify(notes.trim())}.
Apply only the requested changes consistently across the entire sheet. Preserve every unspecified feature. No text, labels, people, logos or watermarks.`;
  const layout=texture
    ? `Create one flat material reference sheet, never a physical object or room. Orthographic front view, neutral diffuse light, no perspective, cast shadows or mockups. Left two thirds: a square full sample with the entire motif. Right third: matching magnified detail showing grain, fibers and relief. Match pattern scale and application direction: ${JSON.stringify(profile)}. ${profile.repeat==='none'?'Preserve natural non-repeating features.':'Match opposite edges of the square sample for seamless tiling along the specified repeat axes.'}`
    : adjust&&item.board?.url&&item.board.url===item.image_url&&item.board?.type!=='texture'
      ? 'Edit the existing object turnaround. Keep its exact grid, camera angles, framing, lighting, silhouette, geometry and proportions in every view.'
      : boardInput({...item,bbox:undefined},notes,false,selection).prompt;
  return {...spec,prompt:layout+'\n'+rules};
}

export function sharesImage(item,other) {
  return !!item.image_url && item.image_url===other.image_url;
}

// Store visual snapshots only. Placement and source crops belong to the instance.
export function snapshot(item) {
  return {image_url:item.image_url,board:item.board||null,profile:profileOf(item),appearance:item.appearance||''};
}

export function applyDesign(rows,target,change,all=false) {
  return rows.map(row=>{
    if(row.id!==target.id&&!(all&&sharesImage(target,row)))return row;
    if(!change.image_url)return {...row,profile:change.profile};
    const board=change.board?{...change.board,crop:row.board?.crop||row.image_url||change.board.crop}:null;
    const variants=(row.variants||[]).filter(v=>v.image_url!==change.image_url&&v.image_url!==row.image_url);
    if(row.image_url&&row.image_url!==change.image_url)variants.unshift(snapshot(row));
    return {...row,...change,variants,board,replacement:true,continuity:row.continuity??true};
  });
}
