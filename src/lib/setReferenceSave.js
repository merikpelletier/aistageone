// A saved project may contain only variants and zone shots, without a version.
export function updatedSheet(previous,entries,pending) {
  return {...previous,version:previous?.version??1,extracted_elements:entries,
    pending_elements:pending,updated_at:new Date().toISOString()};
}

// Postgres JSONB may reorder object keys. Compare the serialized fields, including boards.
function stable(value) {
  if(Array.isArray(value))return value.map(stable);
  if(value && typeof value==='object')
    return Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])]));
  return value;
}

export function confirmedReferences(expected,returned) {
  return !!returned && ['extracted_elements','pending_elements'].every(key=>
    Array.isArray(returned[key]) &&
    JSON.stringify(stable(expected[key]))===JSON.stringify(stable(returned[key])));
}
