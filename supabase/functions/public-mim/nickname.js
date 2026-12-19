export function guestName(value) {
  const name=typeof value==='string' ? value.normalize('NFC').trim().replace(/ +/g,' ') : '';
  return /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._'-]{0,29}$/u.test(name) ? name : '';
}
