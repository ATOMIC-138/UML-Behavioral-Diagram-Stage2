import { readLibrary, libraryIssues, type RecordData } from '../shared/libraries/model';
import type { ActivityEditorInput } from './semanticIntegration';

type Context = Record<string, unknown>;
export function bindLibrary(input: ActivityEditorInput, context: Context, source: string) {
  if (context.library === undefined) return;
  const lib = readLibrary(context.library);
  const issues = libraryIssues(lib);
  if (issues.length) throw Error(issues.join(', '));
  const process = lib.processes.find(p => p.id === context.processId);
  if (context.processId !== undefined && process?.expression !== source) throw Error('Invalid library process');
  for (const usage of lib.usages) {
    for (const site of usage.sites as RecordData[]) {
      const native = process && site.processId === process.id;
      if (!native && (site.diagram !== 'AD' || site.processId !== undefined)) continue;
      const node = native ? input.nodes.filter(n => n.interaction === site.token)[Number(site.ordinal)]
        : input.nodes.find(n => n.id === site.element);
      if (!node || node.libraryBinding || native && (!Number.isInteger(site.ordinal) ||
          source.slice(Number(site.start), Number(site.end)) !== site.token)) throw Error('Invalid library site ' + site.id);
      node.usageId = site.id;
      node.libraryBinding = { libraryId: lib.libraryId, usageId: usage.id, siteId: site.id,
        interactionId: usage.interactionId, conditionId: usage.conditionId, bindings: site.bindings ?? null };
    }
  }
  for (const edge of input.edges) {
    const h = edge.handler as Context | undefined;
    if (!h) continue;
    const target = h.kind === 'region' ? lib.conditions.find(c => c.id === h.conditionId)
      : h.kind === 'catch' ? lib.structure.find(c => c.id === edge.name && c.recordFamily === 'definitions')
      : lib.interactions.find(i => i.id === h.event);
    if (!target) throw Error('Invalid library handler ' + edge.id);
    h.libraryId = lib.libraryId;
    h.targetId = target.id;
  }
}
