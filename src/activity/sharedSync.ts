import { checkProcessDocument, diagramCheckOptions } from '../conversion/processDocument';
import type { DataProjection } from './semanticData';
import { checkProcess } from '../conversion/processCompatibility';
import { libraryContext } from './libraryBindings';
import { contextIdentity } from './semanticDocument';
import { exportProcessBindings } from './libraryBindings';
import { readLibrary, libraryIssues, type Library } from '../shared/libraries/model';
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

// A blank editor has no owner or IUT sites. Resolve only reached, unscoped
// definitions and keep the IDs, without creating a synthetic process record.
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
  const options = diagramCheckOptions({source,context,name:'Activity'});
  const definitions = Object.assign(Object.create(null), options.definitions);
  let changed = false;
  for (;;) {
    const checked = checkProcessDocument(source,'AD',{definitions});
    const missing = checked.diagnostics.filter(d=>!d.severity && d.code==='PROCESS_UNDEFINED_REFERENCE');
    let added = false;
    for (const {text} of missing) {
      if (Object.hasOwn(definitions,text)) continue;
      const matches = library.processes.filter(p=>p.name===text && (p.scope ?? '')==='');
      if (matches.length>1) throw Error('Ambiguous process reference: '+text);
      const [target] = matches;
      if (!target) continue;
      definitions[text] = {kind:'AD',source:target.expression,origin:target.id};
      added = changed = true;
    }
    if (!added) break;
  }
  return changed ? {...context,definitions,library} : context;
}

// Resolve saved call sites by ID against the current project. Do not replace
// locally edited nodes or publish anything back into the process library.
export function refreshActivityReferences(previous:DataProjection, current?:Library): DataProjection {
  const context = JSON.parse(previous.contextKey);
  if (!current || !context.library || current.libraryId!==context.library.libraryId ||
      !previous.graph.nodes.some(n=>n.targetProcessId) || contextIdentity(current)===contextIdentity(context.library))
    return previous;
  const library = readLibrary(current);
  const issues = libraryIssues(library);
  if (issues.length) throw Error(issues.join(', '));
  const next = structuredClone(previous);
  const owner = library.processes.find(p=>p.id===context.processId);
  if (context.processId && owner?.expression !== previous.source)
    throw Error('The calling process changed. Reload it from the Process Library.');
  const definitions = context.definitions;
  for (const [name,definition] of Object.entries(definitions) as [string,{origin?:string;source:unknown}][]) {
    const id = definition.origin ?? (owner && context.library.processes.find((p:Library['processes'][number])=>
      p.name===name && (p.scope ?? '')===(owner.scope ?? ''))?.id);
    if (!id) continue;
    const target = library.processes.find(p=>p.id===id);
    if (!target || target.name!==name) throw Error('Reload renamed or deleted process: '+name);
    definition.source = target.expression;
  }
  for (const node of next.graph.nodes) {
    if (!node.targetProcessId) continue;
    const target = library.processes.find(p=>p.id===node.targetProcessId);
    if (!target || target.name!==node.ref) throw Error('Unresolved process target '+node.ref);
    const check = checkProcessDocument('ref '+target.name, 'AD', {definitions});
    if (!check.compatible) throw Error(check.diagnostics.map(d=>d.message).join(' '));
  }
  next.contextKey = contextIdentity({...context,library,definitions});
  return next;
}
