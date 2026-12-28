import { activityLibrary, activityNodeDefinition, sequenceLibrary, sequenceMessageDefinition, stateMachineLibrary,
  type ActivityDocLike, type SequenceModelLike } from '../interaction/diagrams';
import { actionInput } from '../../activity/semanticActionParameters';
import type { ActivitySemanticDocument } from '../../activity/semanticDocument';
import { transitionLabelFields } from '../../model/transitionLabelFields';
import { fromSmdTransition } from '../interaction/adapters';
import type { DiagramKind, InteractionDefinition } from '../interaction/types';
import type { TransitionEdge } from '../../types/graph';
import { publishInteraction, siteIdentity } from './interaction';
import { triggerLabels } from './condition';
import type { Library, RecordData } from './model';
import { captureSequenceConstraints } from './sequenceConstraints';

type Snapshot = Record<string, unknown>;
type Drawings = Partial<Record<'sequence' | 'activity' | 'state-machine', Snapshot>>;

// Keep the native snapshots (including named-view geometry and labels) intact.
// A migrated site can be found by its original address before the first edit.
export function locateSite(library: Library, local: InteractionDefinition, diagram: DiagramKind,
  element?: string, diagramId?: string): InteractionDefinition {
  if (!element) return local;
  const id = siteIdentity(local);
  const sites = library.usages.flatMap(row => row.sites as RecordData[]);
  const existing = sites.find(s => s.id === id);
  if (existing && !existing.diagram) return local;
  const matches = sites.filter(s => String(s.diagram).toLowerCase() === diagram &&
    (!s.diagramId || !diagramId || s.diagramId === diagramId) &&
    (s.element === element || (s.id === id && String(s.element).endsWith(' ' + element))) &&
    (s.id === id || (s.legacy && (!local.id || s.localId === local.id))));
  if (matches.length === 1) return { ...local, extra: { ...local.extra, librarySiteId: matches[0].id } };
  if (!existing) return local;
  // Older files sometimes put a sibling's site on the shared definition.
  const extra = { ...local.extra };
  delete extra.librarySiteId;
  if (extra.attributes) {
    const { librarySiteId: _id, ...rest } = extra.attributes as Snapshot;
    extra.attributes = rest;
  }
  return { ...local, extra };
}

export function migrateInteractions(initial: Library, drawings: Drawings) {
  let library = initial;
  const known = new Map<string, { id: string; definition: InteractionDefinition }>();
  const warnings: string[] = [];
  const addresses = new Set(initial.usages.flatMap(u => (u.sites as RecordData[]).map(s =>
    JSON.stringify([s.diagram, s.diagramId, s.element]))));
  function add(kind: DiagramKind, element: string, local: InteractionDefinition, original?: InteractionDefinition,
    diagramId?: string, typed?: unknown[], explicitId?: string) {
    const address = JSON.stringify([kind.toUpperCase(),diagramId,element]);
    if (addresses.has(address)) return;
    const effective = { ...original, ...local, smd: { ...original?.smd, ...local.smd } };
    if (typed?.length) effective.smd.triggers = triggerLabels(typed);
    const key = JSON.stringify([kind,diagramId,explicitId || element]);
    const previous = explicitId ? known.get(key) : undefined;
    const conflict = (['name','signature','operationRefId','behavior'] as const).some(field => {
      const base = previous?.definition[field] ?? original?.[field];
      return base !== undefined && effective[field] !== undefined && JSON.stringify(base) !== JSON.stringify(effective[field]);
    });
    const published = publishInteraction(library,effective,kind,element,conflict ? undefined : previous?.id,undefined,{diagramId});
    library = published.library;
    const usage = library.usages.find(u => u.id === published.usageId)!;
    const site = (usage.sites as RecordData[])[0];
    site.legacy = true;
    addresses.add(address);
    if (typed?.length) library.conditions.find(c => c.id === usage.conditionId)!.triggers = structuredClone(typed);
    if (!previous && explicitId) known.set(key,{id:String(usage.interactionId),definition:effective});
    if (conflict || (original?.guard && original.guard !== effective.guard)) {
      site.legacyConflict = { original: original ?? previous?.definition, effective };
      warnings.push(kind + ' ' + element);
    }
  }
  const sd = drawings.sequence as (SequenceModelLike & { diagramId?: string }) | undefined;
  if (Array.isArray(sd?.messages)) {
    const definitions = sequenceLibrary(sd);
    for (const message of sd.messages) {
      if (message.siteId) continue;
      const local = sequenceMessageDefinition(sd,message);
      add('sd',message.id,local,definitions[local.id],sd.diagramId,undefined,message.interaction);
    }
  }
  const ad = drawings.activity as (ActivityDocLike & {edges?: RecordData[]}) | undefined;
  if (Array.isArray(ad?.nodes)) {
    const definitions = activityLibrary(ad);
    // The Activity editor serializes guards in edge.label, with or without brackets.
    const isEditorSnapshot = drawings.activity?.format === 'activity-diagram-layout';
    const semantic = (drawings.activity?.activitySemantic as {document?: ActivitySemanticDocument} | undefined)?.document;
    for (const node of ad.nodes) {
      if (node.libraryBinding || (!node.interaction && !['action','call','send','accept','acceptTime'].includes(String(node.type)))) continue;
      const local = activityNodeDefinition(ad,node);
      const incoming = ad.edges?.filter(e => e.to === node.id);
      if (incoming?.length === 1) {
        const { guard, label } = incoming[0];
        const explicit = typeof guard === 'string' ? guard.trim() : '';
        const text = explicit || (typeof label === 'string' ? label.trim() : '');
        const expression = text.startsWith('[') && text.endsWith(']')
          ? text.slice(1, -1).trim()
          : isEditorSnapshot ? text : explicit;
        if (expression) local.guard = expression;
      }
      if (semantic?.nodes.some(item => item.id === node.id && item.kind === 'action')) {
        // A saved semantic edit supersedes the original PA import context.
        const current = actionInput(semantic,node.id);
        Object.assign(local,current.definition,{ guard:current.guard, arguments:current.arguments,
          returnValue:current.returnValue });
        add('ad',node.id,local,current.definition,undefined,undefined,current.definition.id);
      } else add('ad',node.id,local,definitions[local.id],undefined,undefined,node.interaction);
    }
  }
  const sm = drawings['state-machine'];
  if (Array.isArray(sm?.edges)) {
    const definitions = stateMachineLibrary(sm);
    const modelId = (sm.metadata as Snapshot | undefined)?.modelId;
    for (const edge of sm.edges as TransitionEdge[]) {
      const raw = edge as unknown as Snapshot;
      if (!(raw.augmentedInteraction || edge.sourceInteractionId || edge.interaction || edge.guard || edge.effect || edge.triggers?.length || edge.triggerEvents?.length)) continue;
      const local = fromSmdTransition({ ...edge, ...transitionLabelFields(raw) },edge.sourceInteractionId || edge.id);
      add('smd',edge.id,local,definitions[local.id],typeof modelId === 'string' ? modelId : undefined,edge.triggerEvents,edge.sourceInteractionId);
    }
  }
  if (drawings.sequence) {
    const captured = captureSequenceConstraints(library, drawings.sequence);
    library = captured.library;
    warnings.push(...captured.warnings);
  }
  return { library, warnings };
}
