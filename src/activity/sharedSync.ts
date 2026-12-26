import { checkProcessDocument, diagramCheckOptions } from '../conversion/processDocument';
import type { DataProjection } from './semanticData';
import { checkProcess, type ProcessDefinition } from '../conversion/processCompatibility';
import { checkLibraryGraph, libraryContext, exportProcessBindings } from './libraryBindings';
import { contextIdentity } from './semanticDocument';
import { bindProcess, type PickedReference } from '../shared/libraries/process';
import { readLibrary, libraryIssues, type Library, type RecordData } from '../shared/libraries/model';
import type { ActivityEditorInput } from './semanticIntegration';

export function projectInput(library:Library, id:string) {
  const snapshot = readLibrary(library);
  const p = snapshot.processes.find(p=>p.id===id);
  if (!p) throw Error('Missing process '+id);
  const context = p.context && typeof p.context === 'object' && !Array.isArray(p.context) ? p.context : {};
  return {source:String(p.expression),context:{interactions:{},...context,library:snapshot,processId:id}};
}

export function proposeReferences(input:ActivityEditorInput, base:ReturnType<typeof projectInput>['context'], current:Library) {
  if (contextIdentity(base.library)!==contextIdentity(current)) throw Error('Library changed. Reload before publishing.');
  const next = exportProcessBindings(input,base);
  const updated=projectInput(next,base.processId);
  const options=libraryContext(updated.context);
  const checked=checkProcess(updated.source,'AD',{definitions:options.definitions as Record<string,{kind:'AD';source:string}>});
  if (!checked.compatible) throw Error(checked.diagnostics.map(d=>d.message).join(', '));
  const issues = libraryIssues(next);
  if (issues.length) throw Error(issues.join(', '));
  if (contextIdentity(next)===contextIdentity(current)) throw Error('No process reference changes');
  return next;
}

type Context = Record<string, unknown>;

type Definitions = Record<string, ProcessDefinition>;

// Ask the document checker for unresolved names, including refs in attributes and
// reachable local equations. Each shared definition goes on the work list once.
function resolveDependencies(sources: string[], local: Definitions, library: Library, scope: unknown,
  saved = new Map<string, string>()) {
  const definitions: Definitions = Object.assign(Object.create(null), local);
  const reached = new Set<string>();
  const pending = [...sources];
  while (pending.length) {
    const checked = checkProcessDocument(pending.pop()!, 'AD', { definitions: local });
    for (const diagnostic of checked.diagnostics) {
      if (diagnostic.severity || diagnostic.code !== 'PROCESS_UNDEFINED_REFERENCE') continue;
      const name = diagnostic.text;
      if (Object.hasOwn(definitions, name)) continue;
      const matches = library.processes.filter(p => p.name === name && (p.scope ?? '') === scope);
      if (matches.length > 1) throw Error('Ambiguous process reference: ' + name);
      const [target] = matches;
      if (saved.has(name) && target?.id !== saved.get(name))
        throw Error('Reload renamed or deleted process: ' + name);
      if (!target) continue; // The final checker supplies the source location and name.
      const body = String(target.expression);
      definitions[name] = { kind: 'AD', source: body, origin: target.id };
      reached.add(target.id);
      pending.push(body);
    }
  }
  // Name discovery alone cannot validate a stored call. A PA/IOD link may
  // legally cross scopes, but this AD projection can only follow its own scope.
  for (const record of library.processes) {
    if (!reached.has(record.id)) continue;
    for (const ref of record.references as RecordData[]) {
      const target = library.processes.find(p => p.id === ref.targetProcessId);
      if (!target || target.name !== ref.token || (target.scope ?? '') !== scope ||
          definitions[String(ref.token)]?.origin !== target.id)
        throw Error('Invalid process reference in ' + record.name + ': ' + ref.token);
    }
  }
  return { definitions, reached };
}

// A blank editor has no owner or IUT sites. Only unscoped library names are visible.
export function resolveActivityReferences(source:string, context:Context, library?:Library, ownerId?:string): Context {
  if (context.library !== undefined) {
    if (context.processId !== undefined) return libraryContext(context);
    library = readLibrary(context.library);
    ownerId = undefined;
  }
  if (!library?.processes.length) return context;
  const owner = library.processes.find(p=>p.id===ownerId);
  if (owner?.expression === source) return libraryContext({...context,library,processId:owner.id});
  if (!source.includes('ref')) return context;
  const local = diagramCheckOptions({source,context,name:'Activity'}).definitions ?? {};
  const { definitions, reached } = resolveDependencies([source], local, library, '');
  // The checker projects only kind/source/origin. Keep richer document-local fields.
  if (!reached.size) return context;
  // Looking up a ref in the project library does not adopt the previous drawing's sites.
  return {
    ...context, definitions: {...definitions, ...context.definitions as Context}, library,
    ...(context.library === undefined ? { libraryReferencesOnly: true } : {}),
  };
}

// The inspector may have ID-bound calls even before a draft is saved. AD can
// represent an owner's scope, or unscoped references for a standalone draft.
export function resolveActivityDraft(source: string, context: Context, library: Library,
  ownerId: string, picks: PickedReference[]): Context {
  const owner = library.processes.find(p => p.id === ownerId);
  const saved = owner?.expression === source && !picks.length;
  const refs = (owner?.references ?? []) as RecordData[];
  if (refs.some(ref => ref.targetProcessId === null))
    throw Error('Resolve pending process references before generation.');
  const resolved = resolveActivityReferences(source, context, library, saved ? ownerId : undefined);
  if ((refs.length || picks.length) && resolved.library !== undefined &&
      (resolved.library as Library).libraryId !== library.libraryId)
    throw Error('The selected process belongs to a different library.');
  const definitions = resolved.definitions as Definitions | undefined;
  const scope = saved ? owner?.scope ?? '' : '';
  const pending = [...refs, ...picks];
  const seen = new Set<string>();
  while (pending.length) {
    const ref = pending.pop()!;
    const name = String(ref.token);
    const definition = definitions?.[name];
    if (!saved && !definition && refs.includes(ref)) continue; // Removed from the draft.
    const target = library.processes.find(p => p.id === ref.targetProcessId);
    if (!target || target.name !== name || (target.scope ?? '') !== scope ||
        (saved ? resolved.processId !== ownerId : definition?.origin !== target.id) ||
        definition?.source !== target.expression)
      throw Error('Activity cannot preserve the selected scope or target for ref ' + name + '.');
    if (!seen.has(target.id)) {
      seen.add(target.id);
      pending.push(...target.references as RecordData[]);
    }
  }
  return resolved;
}

// Refresh bindings without rebuilding the edited graph from the original PA.
export function refreshActivityReferences(previous:DataProjection, current?:Library): DataProjection {
  const context = JSON.parse(previous.contextKey);
  if (!current || !context.library || current.libraryId !== context.library.libraryId ||
      contextIdentity(current) === contextIdentity(context.library) ||
      !previous.graph.nodes.some(n => n.targetProcessId || (typeof n.ref === 'string' &&
        Object.hasOwn(context.definitions ?? {}, n.ref))))
    return previous;
  const library = readLibrary(current);
  const issues = libraryIssues(library);
  if (issues.length) throw Error(issues.join(', '));
  const before = readLibrary(context.library);
  const owner = library.processes.find(p => p.id === context.processId);
  const oldOwner = before.processes.find(p => p.id === context.processId);
  const scope = owner?.scope ?? '';
  if (context.processId && (!oldOwner || owner?.expression !== previous.source || (oldOwner.scope ?? '') !== scope))
    throw Error('The calling process changed. Reload it from the Process Library.');

  // Separate local overrides from cached library definitions. Older owner-backed
  // diagrams stored same-scope definitions without an explicit origin.
  const saved = new Map<string, string>();
  const cache: Definitions = Object.create(null);
  const local: Definitions = Object.create(null);
  for (const [name, def] of Object.entries(context.definitions ?? {}) as [string, ProcessDefinition][]) {
    const record = before.processes.find(p => p.name === name && (p.scope ?? '') === scope &&
      (def.origin ? p.id === def.origin : owner && p.expression === def.source));
    if (record) {
      saved.set(name, record.id);
      cache[name] = { ...def, origin: record.id };
    } else {
      // A local definition can have its own (non-library) origin and metadata.
      local[name] = def;
    }
  }

  // Edited calls may have been rebound since import. Their ids, not the old
  // expression's order, identify the roots that must resolve now.
  const roots = new Set<string>();
  for (const node of previous.graph.nodes) {
    if (typeof node.ref !== 'string') continue;
    if (node.targetProcessId) {
      const target = library.processes.find(p => p.id === node.targetProcessId);
      if (!target || target.name !== node.ref || (target.scope ?? '') !== scope ||
          (saved.has(node.ref) && saved.get(node.ref) !== target.id))
        throw Error('Reload renamed or deleted process: ' + node.ref);
      if (node.referenceId && !(owner?.references as RecordData[] | undefined)?.some(site => site.id === node.referenceId))
        throw Error('Reload changed process reference: ' + node.ref);
      if (Object.hasOwn(local, node.ref)) throw Error('Conflicting process definition: ' + node.ref);
      saved.set(node.ref, target.id);
    }
    roots.add('ref ' + node.ref);
  }
  const { definitions, reached } = resolveDependencies([...roots], local, library, scope, saved);
  for (const source of roots) {
    const check = checkProcessDocument(source, 'AD', { definitions });
    if (!check.compatible) throw Error(check.diagnostics.map(d => d.message).join(' '));
  }
  // Navigation opens each process by its formal record. Do not accept a
  // name-only match if its stored occurrence points into another namespace.
  for (const record of library.processes) {
    if (!reached.has(record.id) && record !== owner) continue;
    const refs = record.references as RecordData[];
    const bound = bindProcess(library, record);
    if (contextIdentity(bound.references) !== contextIdentity([...refs].sort((a,b) => Number(a.start) - Number(b.start))))
      throw Error('Invalid process reference in ' + record.name);
  }
  const next = { ...context, library, definitions };
  checkLibraryGraph(previous.graph, next);
  // An edit to an unrelated library process must not dirty this diagram.
  const relevant = (lib: Library) => lib.processes.filter(p => reached.has(p.id) || p.id === owner?.id);
  if (contextIdentity(relevant(before)) === contextIdentity(relevant(library)) &&
      Object.entries(definitions).every(([name, def]) => def === local[name] ||
        contextIdentity(def) === contextIdentity(cache[name])))
    return previous;
  return { ...previous, graph: structuredClone(previous.graph), contextKey: contextIdentity(next) };
}
