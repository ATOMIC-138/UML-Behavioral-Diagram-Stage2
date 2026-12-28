import { parseProcess, type ProcessNode } from '../../conversion/processLanguage';
import { readLibrary, type Library, type RecordData } from './model';

export function referenceTokens(node: ProcessNode): NonNullable<ProcessNode['reference']>[] {
  return [
    ...(node.kind === 'ref' && node.reference ? [node.reference] : []),
    ...node.children.flatMap(referenceTokens),
    ...(node.attributes ?? []).flatMap(attribute => attribute.bodies.flatMap(referenceTokens)),
  ];
}

export class AmbiguousReferences extends Error {}

export type PickedReference = RecordData & {
  token: string; start: number; end: number; targetProcessId: string;
};

export function insertProcessReference(source: string, target: RecordData) {
  const prefix = (source.trim() ? source + ' >> ' : '') + 'ref ';
  const token = target.name!;
  const pick: PickedReference = { id: crypto.randomUUID(), token, targetProcessId: target.id,
    start: prefix.length, end: prefix.length + token.length };
  return { source: prefix + token, pick };
}

// Move draft anchors with surrounding edits. Never transfer a changed token's ID.
export function movePicks(before: string, after: string, picks: PickedReference[]) {
  if (!picks.length || before === after) return picks;
  const offset = after.indexOf(before);
  if (offset >= 0 && offset === after.lastIndexOf(before))
    return picks.map(p => ({ ...p, start: p.start + offset, end: p.end + offset }));
  let start = 0;
  while (start < before.length && before[start] === after[start]) start++;
  let end = before.length;
  const delta = after.length - before.length;
  while (end > start && end + delta > start && before[end - 1] === after[end + delta - 1]) end--;
  return picks.flatMap(p => p.end <= start ? [p] : p.start >= end
    ? [{ ...p, start: p.start + delta, end: p.end + delta }] : []);
}

export function resolveProcessReference(library: Library, ownerId: string, occurrenceId: string, targetId: string) {
  const owner = library.processes.find(row => row.id === ownerId);
  const target = library.processes.find(row => row.id === targetId);
  const refs = owner?.references as RecordData[] | undefined;
  const ref = refs?.find(r => r.id === occurrenceId);
  if (!owner || !refs || !ref || ref.targetProcessId !== null || !target || target.name !== ref.token)
    throw Error('Choose a matching process for the unresolved reference.');
  const resolved: RecordData = { ...ref, targetProcessId: target.id };
  delete resolved.blocked;
  return readLibrary({ ...library, processes: library.processes.map(row => row !== owner ? row :
    { ...row, references: refs.map(r => r === ref ? resolved : r) }) });
}

export function bindProcess(library: Library, record: RecordData, edited = false, reset = false,
  picks: PickedReference[] = []) {
  const parsed = parseProcess(String(record.expression));
  if (!parsed.ast) throw new Error(parsed.diagnostics.map(item => item.message).join('\n'));
  const old = Array.isArray(record.references) ? record.references as RecordData[] : [];
  const ordinals = new Map<string, number>();
  const tokens = referenceTokens(parsed.ast).sort((a,b) => a.span.start.offset - b.span.start.offset);
  const selected = new Map(picks.map(p => [p.start, p]));
  if (selected.size !== picks.length || picks.some(p => !tokens.some(t => t.text === p.token && t.span.start.offset === p.start &&
      t.span.end.offset === p.end))) throw Error('The selected reference changed. Reinsert it before saving.');
  const ordinary = tokens.filter(t => !selected.has(t.span.start.offset));
  for (const ref of old) {
    if (ref.targetProcessId === null &&
        ordinary.filter(t => t.text === ref.token).length !== old.filter(r => r.token === ref.token).length)
      throw Error('Resolve the pending reference to ' + ref.token + ' before replacing or removing it.');
  }
  const references: RecordData[] = tokens.map(token => {
    const start = token.span.start.offset;
    const end = token.span.end.offset;
    const picked = selected.get(start);
    const ordinal = ordinals.get(token.text) ?? 0;
    if (!picked) ordinals.set(token.text, ordinal + 1);
    const prior = old.filter(ref => ref.token === token.text).sort((a,b) => Number(a.start) - Number(b.start));
    const count = ordinary.filter(item => item.text === token.text).length;
    const distinct = new Set(prior.map(ref => ref.targetProcessId));
    if (!picked && distinct.size > 1 && count !== prior.length)
      throw Error('Ambiguous scope for ' + token.text + '. Keep the original calls or use Insert reference.');
    // An ordinal is a position within one revision, never proof of identity across edits.
    const ambiguous = !picked && edited && distinct.size === 1 && !distinct.has(null) &&
      (prior.length > 1 || count > 1) && !(picks.length && prior.length === count);
    if (ambiguous && prior.length > 1 && !reset)
      throw new AmbiguousReferences('Cannot identify surviving references to ' + token.text +
        '. Saving will assign new IDs to ambiguous uses and discard their per-use bindings.');
    const previous = picked ?? (ambiguous ? undefined : prior[ordinal]);
    if (previous?.targetProcessId === null) return { ...previous, start, end };
    const bound = previous?.targetProcessId ?? prior[0]?.targetProcessId;
    const target = bound ? library.processes.find(row => row.id === bound && row.name === token.text)
      : library.processes.find(row => row.name === token.text && (row.scope ?? '') === (record.scope ?? ''));
    if (!target) throw new Error('Unknown process reference: ' + token.text);
    return { ...previous, id: previous?.id ?? crypto.randomUUID(), token: token.text,
      targetProcessId: target.id, start: token.span.start.offset, end: token.span.end.offset };
  });
  return { ...record, references };
}

/**
 * Rebase stable IUT site IDs after an insertion-only PA edit. Compare parser
 * interaction tokens (not string matches). The earliest and latest possible
 * subsequence embeddings must agree for every linked occurrence; otherwise
 * the user must explicitly rebind instead of silently changing an interrupt.
 */
export function rebaseInteractionSites(library: Library, ownerId: string, before: string, after: string): Library {
  const sites = library.usages.flatMap(u => (u.sites as RecordData[]).filter(site => site.processId === ownerId));
  if (!sites.length || before === after) return library;
  function operands(source: string) {
    const parsed = parseProcess(source);
    if (!parsed.ast) throw Error('Cannot refresh interaction sites in invalid PA.');
    const tokens: ProcessNode['operator'][] = [];
    function visit(node: ProcessNode) {
      if (node.kind === 'interaction') tokens.push(node.operator);
      node.children.forEach(visit);
      node.attributes?.forEach(a => a.bodies.forEach(visit));
    }
    visit(parsed.ast);
    return tokens.sort((a,b) => a.span.start.offset - b.span.start.offset);
  }
  const old = operands(before), next = operands(after);
  const earliest: number[] = [], latest: number[] = [];
  let cursor = 0;
  for (const token of old) {
    while (cursor < next.length && next[cursor].text !== token.text) cursor++;
    if (cursor === next.length) throw Error('Existing PA interactions changed or were removed. Rebind their occurrences before saving.');
    earliest.push(cursor++);
  }
  cursor = next.length - 1;
  for (let i = old.length - 1; i >= 0; i--) {
    while (cursor >= 0 && next[cursor].text !== old[i].text) cursor--;
    latest[i] = cursor--;
  }
  const mapped = new Map<string, RecordData>();
  const used = new Set<number>();
  for (const site of sites) {
    const index = old.findIndex(t => t.text === site.token && t.span.start.offset === site.start && t.span.end.offset === site.end);
    if (index < 0 || used.has(index) || old.slice(0,index).filter(t=>t.text===site.token).length!==site.ordinal)
      throw Error('Missing or stale PA interaction anchor: '+site.id);
    used.add(index);
    if (earliest[index] !== latest[index]) throw Error('Ambiguous PA interaction occurrence '+site.id+'. Rebind it before saving.');
    const token = next[earliest[index]];
    mapped.set(site.id,{...site,start:token.span.start.offset,end:token.span.end.offset,
      ordinal:next.slice(0,earliest[index]).filter(t=>t.text===site.token).length});
  }
  return {...library,usages:library.usages.map(u=>({...u,sites:(u.sites as RecordData[]).map(site=>mapped.get(site.id)??site)}))};
}

export function saveProcessRecord(library: Library, row: RecordData, reset = false, picks: PickedReference[] = []) {
  if (!row.name || !/^[A-Za-z_]\w*$/.test(row.name)) throw new Error('Enter a valid process identifier.');
  if (library.processes.some(other => other.name === row.name && other.id !== row.id &&
    (other.scope ?? '') === (row.scope ?? ''))) throw new Error('The process name is already in use.');
  const previous = library.processes.find(other => other.id === row.id);
  const edited = !!previous && previous.expression !== row.expression;
  if (previous && edited) library = rebaseInteractionSites(library,row.id,String(previous.expression),String(row.expression));
  const stored = previous?.references as RecordData[] | undefined;
  if (stored && (edited || stored.some(r => r.targetProcessId === null))) row = { ...row, references: stored };
  if (previous && previous.name !== row.name && edited)
    row = bindProcess(library, row, true, reset, picks);
  let next: Library = { ...library, processes: previous
    ? library.processes.map(other => other.id === row.id ? row : other) : [...library.processes, row] };
  if (previous?.name && previous.name !== row.name) {
    const newName = row.name!;
    let usages = next.usages;
    const processes = next.processes.map(other => {
      const bindings = other.references as RecordData[];
      if (!bindings.some(ref => ref.targetProcessId === row.id)) return other;
      const parsed = parseProcess(String(other.expression));
      if (!parsed.ast) throw new Error('Cannot rename references in ' + other.name);
      let expression = String(other.expression);
      const tokens = referenceTokens(parsed.ast).sort((a,b) => a.span.start.offset - b.span.start.offset);
      const refs = [...bindings].sort((a,b) => Number(a.start) - Number(b.start));
      if (tokens.length !== refs.length) throw Error('Refresh reference bindings before renaming.');
      const rewritten = refs.map(ref => ref.targetProcessId === row.id ? { ...ref, token: newName } : ref);
      for (let i = tokens.length - 1; i >= 0; i--) {
        const token = tokens[i];
        if (refs[i].targetProcessId !== row.id) continue;
        if (token.text !== previous.name) throw Error('Stale process reference in ' + other.name);
        const start = token.span.start.offset;
        const end = token.span.end.offset;
        const delta = newName.length - (end - start);
        expression = expression.slice(0, start) + newName + expression.slice(end);
        if (delta !== 0) {
          usages = usages.map(usage => ({
            ...usage,
            sites: (usage.sites as RecordData[]).map(site =>
              site.processId === other.id && typeof site.start === 'number' && typeof site.end === 'number' && site.start >= end
                ? { ...site, start: site.start + delta, end: site.end + delta }
                : site),
          }));
        }
      }
      return { ...other, expression, references: rewritten };
    });
    next = { ...next, processes, usages };
  }
  next = { ...next, processes: next.processes.map(other => {
    const record = other.id === row.id || (other.references as RecordData[])
      .some(ref => previous?.name !== row.name && ref.targetProcessId === row.id);
    const direct = other.id === row.id && (!previous || previous.name === row.name);
    return record ? bindProcess(next, other, direct && edited, reset, direct ? picks : []) : other;
  }) };
  return readLibrary(next);
}

export { migrateProcessRegistry } from './processMigration';

/** Allocate the whole graph before rewriting any calls, including back edges. */
export function copyProcessGraph(library: Library, rootId: string) {
  const originals = new Map(library.processes.map(p => [p.id, p]));
  const copies = new Map<string, RecordData>();
  const names = new Set(library.processes.map(p => p.name));
  const pending = [rootId];
  while (pending.length) {
    const id = pending.pop()!;
    if (copies.has(id)) continue;
    const row = originals.get(id);
    if (!row) throw Error('Resolve all process references before copying.');
    let name = row.name + '_copy';
    for (let i = 2; names.has(name); i++) name = row.name + '_copy' + i;
    names.add(name);
    const copy: RecordData = { ...structuredClone(row), name, id: crypto.randomUUID() };
    delete copy.legacySource;
    delete copy.legacyOrigins;
    copies.set(id, copy);
    for (const ref of row.references as RecordData[]) {
      if (typeof ref.targetProcessId !== 'string') throw Error('Resolve all process references before copying.');
      pending.push(ref.targetProcessId);
    }
  }
  const result = { ...library, processes: [...library.processes, ...copies.values()] };
  for (const copy of copies.values()) {
    let text = String(copy.expression);
    const parsed = parseProcess(text);
    if (!parsed.ast) throw Error('Cannot copy invalid PA.');
    const refs = copy.references as RecordData[];
    const tokens = referenceTokens(parsed.ast);
    if (tokens.length !== refs.length) throw Error('Save the process to refresh its bindings before copying.');
    const replacements = tokens.map(token => {
      const ref = refs.find(r => originals.get(String(r.targetProcessId))?.name === token.text);
      const target = ref && copies.get(String(ref.targetProcessId));
      if (!target) throw Error('Stale process binding. Save before copying.');
      ref.id = crypto.randomUUID();
      ref.targetProcessId = target.id;
      ref.token = target.name;
      return { token, name: target.name! };
    });
    for (const { token, name } of replacements.sort((a,b) => b.token.span.start.offset - a.token.span.start.offset))
      text = text.slice(0, token.span.start.offset) + name + text.slice(token.span.end.offset);
    Object.assign(copy, bindProcess(result, { ...copy, expression: text }));
  }
  return { library: readLibrary(result), root: copies.get(rootId)! };
}
