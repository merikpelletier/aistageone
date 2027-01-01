// Inspect actual alpha samples before completing the credit charge. Read only
// the alpha channel of non-interlaced RGBA / grayscale-alpha PNG rows.
export async function checkActorPng(blob) {
  const invalid = () => { throw new Error('PNG transparent invalide / Invalid transparent PNG'); };
  if (!blob.size || blob.size > 32 * 1024 * 1024) invalid();
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer);
  if (bytes.length < 45 || view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a ||
      view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452) invalid();
  const w = view.getUint32(16), h = view.getUint32(20), depth = bytes[24], color = bytes[25];
  if (!w || !h || w > 4096 || h > 4096 || w*h > 8_400_000 || ![8,16].includes(depth) ||
      ![4,6].includes(color) || bytes[26] || bytes[27] || bytes[28]) invalid();
  const blocks = [];
  let end = false;
  for (let i=33; i+12<=bytes.length;) {
    const size = view.getUint32(i), type = view.getUint32(i+4);
    if (i+12+size > bytes.length) invalid();
    if (type === 0x49444154) blocks.push(bytes.subarray(i+8,i+8+size));
    if (type === 0x49454e44) { end = size === 0; break; }
    i += size+12;
  }
  if (!end || !blocks.length) invalid();
  const step = (color === 6 ? 4 : 2) * depth / 8;
  const row = new Uint8Array(w*step+1), above = new Uint8Array(w);
  let used=0, y=0, clear=0, solid=0, edge=0;
  const stream = new Blob(blocks).stream().pipeThrough(new DecompressionStream('deflate'));
  for await (const chunk of stream) {
    for (let pos=0; pos<chunk.length;) {
      if (y >= h) invalid();
      const take = Math.min(row.length-used, chunk.length-pos);
      row.set(chunk.subarray(pos,pos+take),used);
      pos+=take;
      used+=take;
      if (used !== row.length) continue;
      const filter = row[0];
      if (filter>4) invalid();
      let left=0, diagonal=0;
      for (let x=0; x<w; x++) {
        const up = above[x];
        let predict = 0;
        if (filter===1) predict=left;
        if (filter===2) predict=up;
        if (filter===3) predict=(left+up)>>1;
        if (filter===4) {
          const a=Math.abs(up-diagonal), b=Math.abs(left-diagonal), c=Math.abs(left+up-2*diagonal);
          predict = a<=b && a<=c ? left : b<=c ? up : diagonal;
        }
        const alpha = (row[1+(x+1)*step-depth/8]+predict)&255;
        above[x]=left=alpha;
        diagonal=up;
        if (alpha<=8) {
          clear++;
          if (!x || !y || x===w-1 || y===h-1) edge++;
        }
        if (alpha>=240) solid++;
      }
      y++;
      used=0;
    }
  }
  if (used || y!==h || clear<w*h*0.01 || solid<w*h*0.01 || edge<(w+h)*0.1) invalid();
}
