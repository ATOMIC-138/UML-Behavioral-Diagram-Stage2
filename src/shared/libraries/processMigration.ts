import { parseProcess } from '../../conversion/processLanguage';
import { ReferenceRegistry, type ProcessDefinition } from '../../references/referenceRegistry';
import { readLibrary, type Library, type RecordData } from './model';
import { referenceTokens } from './process';

type Origin = { modelId: string; from: 'snapshot' | 'browser'; name: string; source: string };
type Reader = (modelId: string) => readonly ProcessDefinition[];
export const browserDefinitions: Reader = id => new ReferenceRegistry(id).list();

/** Read only the active model. No writes to the input library or browser storage. */
export function migrateProcesses(library: Library, snapshot?: Record<string, unknown>, read?: Reader) {
  const metadata = snapshot?.metadata as Record<string, unknown> | undefined;
  const model = typeof metadata?.modelId === 'string' ? metadata.modelId.trim() : '';
  const modelId = model || 'legacy-smd';
  const issues = new Set<string>();
  const origins: Origin[] = [];
  function collect(entries: unknown, from: Origin['from']) {
    if (!Array.isArray(entries)) throw Error('Invalid legacy reference definitions.');
    for (const entry of entries) {
      const [item] = ReferenceRegistry.validateDefinitions([entry]);
      origins.push({ modelId, from, name: item.name, source: item.processAlgebra });
    }
  }
  if (metadata?.referenceDefinitions !== undefined) collect(metadata.referenceDefinitions, 'snapshot');
  if (read && model) {
    try { collect(read(model), 'browser'); }
    catch (error) { issues.add('Registry ' + model + ': ' + String(error)); }
  }
  const processes = [...library.processes];
  const blocked = new Set<string>();
  const imported = new Set<string>();
  for (const origin of origins) {
    const { name, source } = origin;
    const id = 'smd-process:' + encodeURIComponent(modelId) + ':' + encodeURIComponent(name);
    const existing = processes.find(p => p.id === id || (p.name === name && !p.scope));
    const header = /^\s*([A-Za-z_]\w*)[ \t]*=(?!=)/.exec(source);
    const expression = header?.[1] === name ? source.slice(header[0].length) : source;
    const history = (existing?.legacyOrigins as Origin[] | undefined) ?? [];
    if (!Array.isArray(history)) throw Error('Invalid legacy process provenance.');
    if (existing && (existing.name !== name || existing.expression !== expression)) {
      blocked.add(name);
      issues.add('Conflict for ' + name + ' in ' + modelId + ' (' + origin.from +
        '). Kept ' + existing.id + '. Incoming source: ' + JSON.stringify(source));
      continue;
    }
    const record: RecordData = existing ? { ...existing } : {
      id, name, expression, references: [], legacySource: { scope: modelId, modelId, source },
    };
    if (!history.some(o => o.modelId === modelId && o.from === origin.from && o.source === source && o.name === name))
      record.legacyOrigins = [...history, origin];
    if (existing) processes[processes.indexOf(existing)] = record;
    else processes.push(record);
    if (!existing || existing.legacySource || !(existing.references as RecordData[]).length) imported.add(record.id);
  }
  // Pass two resolves forward calls and cycles without recursively expanding them.
  for (const row of processes) {
    if (!imported.has(row.id)) continue;
    const parsed = parseProcess(String(row.expression));
    if (!parsed.ast) {
      issues.add('Unsupported PA in ' + row.name + '. Original source retained.');
      continue;
    }
    const previous = row.references as RecordData[];
    const ordinals = new Map<string, number>();
    row.references = referenceTokens(parsed.ast).map(token => {
      const ordinal = ordinals.get(token.text) ?? 0;
      ordinals.set(token.text, ordinal + 1);
      const old = previous.filter(r => r.token === token.text ||
        (!r.token && processes.some(p => p.id === r.targetProcessId && p.name === token.text)))[ordinal];
      // Older projects had no flag. A null link despite an existing candidate
      // must not be treated like a previously missing definition arriving now.
      const legacyBlock = old?.targetProcessId === null && library.processes.some(p => p.name === token.text && !p.scope);
      const conflict = !old?.targetProcessId && (blocked.has(token.text) || old?.blocked === true || legacyBlock);
      const target = old?.targetProcessId ?? (conflict ? null :
        processes.find(p => p.name === token.text && !p.scope)?.id ?? null);
      if (!target || !processes.some(p => p.id === target))
        issues.add('Unresolved ref ' + token.text + ' in ' + row.name + ' (' + modelId + ').');
      return { ...old, id: old?.id ?? row.id + ':ref:' + token.span.start.offset,
        ...(conflict ? { blocked: true } : {}),
        token: token.text, targetProcessId: target, start: token.span.start.offset, end: token.span.end.offset };
    });
  }
  return { library: origins.length ? readLibrary({ ...library, processes }) : library, issues: [...issues] };
}

export function migrateProcessRegistry(library: Library, snapshot?: Record<string, unknown>) {
  return migrateProcesses(library, snapshot).library;
}
