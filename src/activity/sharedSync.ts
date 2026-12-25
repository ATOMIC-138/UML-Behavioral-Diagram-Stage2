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
  return {source:String(p.expression),context:{interactions:{},library:snapshot,processId:id}};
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
