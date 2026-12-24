import { parseProcess, type ProcessNode } from '../../conversion/processLanguage';
import { readLibrary, type Library, type RecordData } from './model';

function referenceTokens(node: ProcessNode): NonNullable<ProcessNode['reference']>[] {
  return [
    ...(node.kind === 'ref' && node.reference ? [node.reference] : []),
    ...node.children.flatMap(referenceTokens),
    ...(node.attributes ?? []).flatMap(attribute => attribute.bodies.flatMap(referenceTokens)),
  ];
}

export function bindProcess(library: Library, record: RecordData) {
  const parsed = parseProcess(String(record.expression));
  if (!parsed.ast) throw new Error(parsed.diagnostics.map(item => item.message).join('\n'));
  const old = Array.isArray(record.references) ? record.references as RecordData[] : [];
  const ordinals = new Map<string, number>();
  const references = referenceTokens(parsed.ast).map(token => {
    const target = library.processes.find(row => row.name === token.text && (row.scope ?? '') === (record.scope ?? ''))
      ?? (token.text === record.name ? record : undefined);
    if (!target) throw new Error('Unknown process reference: ' + token.text);
    const ordinal = ordinals.get(target.id) ?? 0;
    ordinals.set(target.id, ordinal + 1);
    const previous = old.filter(ref => ref.targetProcessId === target.id)[ordinal];
    return { ...previous, id: previous?.id ?? crypto.randomUUID(), token: token.text,
      targetProcessId: target.id, start: token.span.start.offset, end: token.span.end.offset };
  });
  return { ...record, references };
}

export function saveProcessRecord(library: Library, row: RecordData) {
  if (!row.name || !/^[A-Za-z_]\w*$/.test(row.name)) throw new Error('Enter a valid process identifier.');
  if (library.processes.some(other => other.name === row.name && other.id !== row.id &&
    (other.scope ?? '') === (row.scope ?? ''))) throw new Error('The process name is already in use.');
  const previous = library.processes.find(other => other.id === row.id);
  let next: Library = { ...library, processes: previous
    ? library.processes.map(other => other.id === row.id ? row : other) : [...library.processes, row] };
  if (previous?.name && previous.name !== row.name) {
    next = { ...next, processes: next.processes.map(other => {
      const bindings = other.references as RecordData[];
      if (!bindings.some(ref => ref.targetProcessId === row.id)) return other;
      const parsed = parseProcess(String(other.expression));
      if (!parsed.ast) throw new Error('Cannot rename references in ' + other.name);
      let expression = String(other.expression);
      for (const token of referenceTokens(parsed.ast).reverse()) {
        if (token.text !== previous.name || (other.scope ?? '') !== (row.scope ?? '')) continue;
        expression = expression.slice(0, token.span.start.offset) + row.name + expression.slice(token.span.end.offset);
      }
      return { ...other, expression };
    }) };
  }
  next = { ...next, processes: next.processes.map(other => {
    const record = other.id === row.id || (other.references as RecordData[])
      .some(ref => previous?.name !== row.name && ref.targetProcessId === row.id);
    return record ? bindProcess(next, other) : other;
  }) };
  return readLibrary(next);
}

export function migrateProcessRegistry(library: Library, snapshot: Record<string, unknown> | undefined): Library {
  const metadata = snapshot?.metadata as Record<string, unknown> | undefined;
  if (!Array.isArray(metadata?.referenceDefinitions)) return library;
  const scope = String(metadata.modelId ?? 'legacy-smd');
  const processes = [...library.processes];
  for (const raw of metadata.referenceDefinitions) {
    if (!raw || typeof raw.name !== 'string' || typeof raw.processAlgebra !== 'string') continue;
    const id = 'smd-process:' + encodeURIComponent(scope) + ':' + encodeURIComponent(raw.name);
    if (processes.some(row => row.id === id || row.name === raw.name)) continue;
    processes.push({ id, name: raw.name, expression: raw.processAlgebra, references: [],
      legacySource: { scope, modelId: metadata.modelId } });
  }
  const next = { ...library, processes };
  return { ...next, processes: processes.map(row => {
    if (!row.legacySource) return row;
    try {
      return bindProcess(next, row);
    } catch {
      // Older registries accepted plain text and unresolved names. Retain the source.
      return row;
    }
  }) };
}
