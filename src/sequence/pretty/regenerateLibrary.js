import { project } from '../contracts/foundation.js';
import { covered, regions } from '../shared/coregion.js';
import { validateExecutions } from '../features/occurrences/model.js';
import { validateAnnotations } from '../features/annotations/model.js';

// External PA regeneration uses the official stable site/ref IDs. Retain prior
// annotations and relations only when every target still resolves in the new graph.
// Do not silently guess frame IDs or discard scoped annotations.
export function preserveLibraryLinks(previous, next) {
  const oldLink=previous?.meta?.context?.libraryLink, newLink=next.meta?.context?.libraryLink;
  if (!oldLink || !newLink || oldLink.libraryId!==newLink.libraryId || oldLink.processId!==newLink.processId) return next;
  const raw=structuredClone(next);
  const prior=previous.meta.afo?.records??[];
  const already=new Set(raw.meta.afo.records.map(r=>JSON.stringify([r.kind,r.id])));
  const generated=new Set(['interactionDefinition','messageProperties','operand','interactionOrder']);
  const extensions=prior.filter(r=>!generated.has(r.kind)&&!already.has(JSON.stringify([r.kind,r.id])));
  raw.meta.afo.records.push(...structuredClone(extensions));
  const executionIds=new Set(extensions.filter(r=>r.kind==='executionSpan').map(r=>r.id));
  const noteIds=new Set(extensions.filter(r=>r.kind==='noteAttachment').map(r=>r.id));
  raw.activations.push(...structuredClone((previous.activations??[]).filter(a=>executionIds.has(a.id)&&!raw.activations.some(b=>a.id===b.id))));
  raw.notes.push(...structuredClone((previous.notes??[]).filter(a=>noteIds.has(a.id)&&!raw.notes.some(b=>a.id===b.id))));
  if (regions(previous).length) {
    raw.meta.context.coregions=structuredClone(regions(previous));
    for (const region of regions(raw)) covered(raw,region);
  }
  return validateAnnotations(validateExecutions(project(raw,{})));
}
