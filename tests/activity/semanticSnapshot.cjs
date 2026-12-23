// Compare semantic records by identity. Keep ordering for sequences and non-ID arrays.
function normalized(value) {
  if (Array.isArray(value)) {
    const items = value.map(normalized);
    if (items.every(item => typeof item?.id === 'string')) items.sort((a, b) => a.id.localeCompare(b.id));
    return items;
  }
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().filter(key => value[key] !== undefined)
    .map(key => [key, normalized(value[key])]));
}

function notation(svg) {
  if (!/<svg\b/.test(svg) || /\b(?:NaN|Infinity)\b/.test(svg)) throw Error('Invalid SVG geometry');
  return [...svg.matchAll(/(?:data-(?:edge|kind|source|target|pin|pin-role|region-kind)|marker-end)="([^"]*)"|<text\b[^>]*>([^<]*)<\/text>/g)]
    .map(match => match[2] ?? match[0].replace(/url\(#[^)]+\)/, 'arrow')).sort();
}
module.exports = { normalized, notation };
