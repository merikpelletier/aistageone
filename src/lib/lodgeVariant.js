const changes = {
  makeup: ['actor', 'makeup'], hair: ['actor', 'hairstyle and hair color'],
  beard: ['actor', 'facial hair'], brows: ['actor', 'eyebrows'],
  build: ['actor', 'body proportions and build'],
  costume: ['costume', 'clothing'], shoes: ['costume', 'footwear'],
  jewelry: ['accessory', 'jewelry'], accessory: ['accessory', 'accessories'],
};

export function variantTool(kind) {
  return Object.hasOwn(changes,kind) ? changes[kind][0] : null;
}

export function variantPrompt(kind,description) {
  if (!variantTool(kind) || !description.trim()) return '';
  return 'Edit the supplied character reference. Change only the '+changes[kind][1]+
    ' consistently across all existing views. Preserve the identity, pose, framing, background, lighting and all unrelated details. Keep the original number and arrangement of views. No added text. Direction: '+description.trim();
}

export function attachVariant(room,target,name,image) {
  if (!room || room.projectId!==target.projectId || !image || !variantTool(target.kind)) return null;
  const role=room.roles.find(r=>r.id===target.roleId);
  if (!role || role.portrait!==target.portrait || !role.portrait) return null;
  if (role.options.some(o=>o.id===target.id)) return room;
  const item={id:target.id,kind:target.kind,name:name.trim(),image};
  return {...room,roles:room.roles.map(r=>r===role ? {...r,options:[...r.options,item]} : r)};
}
