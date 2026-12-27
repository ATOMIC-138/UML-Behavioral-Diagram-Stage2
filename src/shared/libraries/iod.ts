import { lex } from '../../conversion/core/language/lexer';
import type { Drawing, Node } from '../interactionOverview';
import type { Library, RecordData } from './model';

export function iodCompatible(row: RecordData) {
  return !row.kind || row.kind === 'SD' || row.kind === 'interaction';
}

export function linkedProcess(library: Library, node: Node) {
  return node.kind === 'Interaction Use'
    ? library.processes.find(p => p.id === node.targetProcessId && iodCompatible(p))
    : undefined;
}

export function selectProcess(node: Node, process?: RecordData): Partial<Node> {
  if (process && !iodCompatible(process)) throw Error('Choose an SD or interaction process.');
  if (process && node.targetProcessId === process.id) return {};
  return {
    targetProcessId: process?.id,
    referenceId: process ? crypto.randomUUID() : undefined,
    label: process?.name ?? node.label,
    target: undefined, expanded: false,
  };
}

// Only attach identities supplied by the project. A same-named local SD wins.
export function iodBinder(library: Library, source: string, owner: RecordData | undefined,
  local: object, previous?: Drawing) {
  const ordinals = new Map<string, number>();
  const saved = owner?.expression === source ? owner.references as RecordData[] : [];
  return (name: string): Partial<Node> => {
    const prior = previous?.nodes.filter(n => n.targetProcessId && (n.target === name ||
      (n.target?.startsWith('@process:') && linkedProcess(library, n)?.name === name))) ?? [];
    const index = ordinals.get(name) ?? 0;
    ordinals.set(name, index + 1);
    const calls = saved.filter(r => r.token === name).sort((a,b) => Number(a.start) - Number(b.start));
    const occurrence = calls[index];
    if (occurrence && !occurrence.targetProcessId) throw Error('Resolve ref ' + name + ' before generation.');
    if (Object.hasOwn(local, name) && !prior.length && !occurrence) return {};
    const priorNode = prior[index] ?? prior[0];
    const target = occurrence ? library.processes.find(p => p.id === occurrence.targetProcessId && iodCompatible(p))
      : priorNode ? linkedProcess(library, priorNode) :
      library.processes.find(p => p.name === name && (p.scope ?? '') === (owner?.scope ?? '') && iodCompatible(p));
    if (occurrence && (!target || target.name !== name)) throw Error('Unavailable linked process: ' + name);
    if (!target) return {};
    const key = new Set(calls.map(r => r.targetProcessId)).size > 1 ? '@process:' + target.id : priorNode?.target;
    const previousId = previous?.source === source ? prior[index]?.referenceId : undefined;
    return { ...(key ? { target: key } : {}), targetProcessId: target.id,
      referenceId: occurrence?.id ?? previousId ?? crypto.randomUUID() };
  };
}

export function renameTokens(source: string, names: Map<string, string>) {
  const { tokens } = lex(source);
  for (let i = tokens.length - 1; i > 0; i--) {
    const token = tokens[i];
    const name = names.get(token.lexeme);
    if (name && tokens[i - 1].type === 'ref' && token.type === 'identifier')
      source = source.slice(0, token.span.start.offset) + name + source.slice(token.span.end.offset);
  }
  return source;
}

export function refreshOverview(doc: Drawing, before: Library, after: Library): Drawing {
  if (before.libraryId !== after.libraryId) return doc;
  const names = new Map<string, string>();
  const definitions = { ...doc.definitions };
  let changed = false;
  let stale = doc.stale;
  const nodes = doc.nodes.map(node => {
    if (!node.targetProcessId) return node;
    const old = linkedProcess(before, node);
    const next = linkedProcess(after, node);
    if (!old?.name || !next?.name) return node;
    if (old.expression !== next.expression && node.target) stale = true;
    if (old.name === next.name) return node;
    changed = true;
    let target = node.target;
    if (target === old.name) {
      if (!Object.hasOwn(doc.definitions ?? {}, next.name)) {
        definitions[next.name] = doc.definitions![target];
        target = next.name;
        names.set(old.name, next.name);
      } else stale = true;
    }
    return { ...node, target, label: node.label === old.name ? next.name : node.label };
  });
  if (!changed) return stale === doc.stale ? doc : { ...doc, stale };
  let context = doc.context;
  if (names.size && context) {
    try {
      const data = JSON.parse(context);
      for (const [from, to] of names) {
        if (!Object.hasOwn(data.definitions ?? {}, from)) continue;
        if (Object.hasOwn(data.definitions, to)) { stale = true; continue; }
        data.definitions[to] = data.definitions[from];
        delete data.definitions[from];
      }
      context = JSON.stringify(data, null, 2);
    } catch { stale = true; }
  }
  for (const from of names.keys()) {
    // Keep keys still used by local or nested SD navigation.
    if (!nodes.some(n => n.target === from) && !Object.values(definitions).some(sd =>
      sd.references?.some(ref => ref.targetDiagramId === from)))
      delete definitions[from];
  }
  const owner = before.processes.find(p => p.expression === doc.source &&
    (p.references as RecordData[]).some(r => doc.nodes.some(n => n.referenceId === r.id)));
  const updated = owner && after.processes.find(p => p.id === owner.id);
  return { ...doc, nodes, stale, context, definitions: doc.definitions && definitions,
    source: updated && updated.expression !== owner?.expression ? String(updated.expression)
      : doc.source && renameTokens(doc.source, names) };
}
