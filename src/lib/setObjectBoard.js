// Mirror the generate-image function's fixed 2K Replicate request and tariff.
export function boardInput(item,notes) {
  const subject={
    name:item.name,category:item.role,materials:item.appearance,proportions:item.dimensions,
    location:item.anchor||item.placement,orientation:item.orientation,box:item.bbox,
    constructionNotes:notes.trim()
  };
  return {
    aspect_ratio:'3:2',resolution:'2K',
    prompt:`Create ONE high-resolution photoreal studio turnaround sheet of ONE physical set object.
Image 1 is the target crop. If provided, image 2 is the original scene for identification and missing context only. The box is [left,top,right,bottom] in thousandths of the original image. Isolate the named object, not nearby or overlapping props. Subject data: ${JSON.stringify(subject)}
Reconstruct a single coherent 3D design before rendering. Preserve the exact silhouette, proportions, number and spacing of parts, asymmetries, colors, material grain, seams, patina and hardware. Use construction notes for hidden features. Infer only necessary unseen surfaces conservatively. Do not upscale or repeat the source photograph.
Landscape 3 columns by 2 rows, six equal cells, left to right:
TOP: straight front elevation, true left profile, straight rear elevation.
BOTTOM: true right profile, front three-quarter product portrait, macro of a distinctive joint or finish.
Rotate the SAME object around its vertical axis. First five views show the entire object at consistent scale with clear margins, no clipping, long lens, aligned baselines. Final cell shows fine material texture of the same object. Soft neutral studio lighting, subtle contact shadows, seamless light grey background, clean gutters. No room, people, extra accessories, writing, labels, measurements, borders, logos or watermarks.`
  };
}

export function boardGuides(sheet,hero) {
  return (sheet?.extracted_elements||[]).filter(item=>item.continuity && item.source_image_url===hero &&
    item.board?.url && item.image_url===item.board.url);
}

export function viewReferences(hero,composition,guides) {
  const refs=[hero,...composition];
  const labels=guides.map(item=>{
    if(!refs.includes(item.image_url))refs.push(item.image_url);
    return [refs.indexOf(item.image_url)+1,item.name,item.bbox];
  });
  const instruction=labels.length
    ? '\nObject turnarounds [image number, name, original box]: '+JSON.stringify(labels)+'. Each sheet depicts ONE existing object from several angles. Render only its physically visible side in the room. Never reproduce the sheet, grid, background or additional copies.'
    : '';
  return {refs,instruction};
}
