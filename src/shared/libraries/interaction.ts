import type { DiagramKind, InteractionDefinition } from '../interaction/types';
import { readLibrary, type Library, type RecordData } from './model';

export function linkedUsage(library: Library, definition: InteractionDefinition) {
  const attrs = definition.extra?.attributes as Record<string, unknown> | undefined;
  const siteId = definition.extra?.librarySiteId ?? attrs?.librarySiteId;
  if (typeof siteId !== 'string') return undefined;
  return library.usages.find(row => (row.sites as RecordData[]).some(site => site.id === siteId));
}

export function linkedDefinition(library: Library, local: InteractionDefinition): InteractionDefinition {
  const usage = linkedUsage(library, local);
  if (!usage) return local;
  const behavior = library.interactions.find(row => row.id === usage.interactionId);
  if (!behavior) return local;
  const condition = library.conditions.find(row => row.id === usage.conditionId);
  const wrapper = usage.wrapper as { pre?: string; post?: string } | null;
  return {
    ...local, ...behavior, id: local.id, caller: local.caller, callee: local.callee,
    guard: typeof condition?.guard === 'string' ? condition.guard : undefined,
    pre: wrapper?.pre, post: wrapper?.post, extra: { ...behavior.extra as InteractionDefinition['extra'], ...local.extra },
    smd: { ...local.smd, ...behavior.smd as InteractionDefinition['smd'],
      triggers: (condition?.triggers as unknown[] | undefined)?.filter((value): value is string => typeof value === 'string'),
      inheritedGuards: local.smd?.inheritedGuards, inheritedSources: local.smd?.inheritedSources },
  };
}

export function publishInteraction(library: Library, definition: InteractionDefinition,
  diagram: DiagramKind, element: string, selectedInteraction?: string, selectedCondition?: string,
  options?: { updateInteraction?: boolean; updateCondition?: boolean }) {
  const { id: localId, pre, post, guard, caller, callee, ...details } = definition;
  const { triggers = [], inheritedGuards, inheritedSources, ...smd } = details.smd ?? {};
  const previous = linkedUsage(library, definition);
  const attrs = definition.extra?.attributes as Record<string, unknown> | undefined;
  const requestedSiteId = definition.extra?.librarySiteId ?? attrs?.librarySiteId;
  const siteId = previous && typeof requestedSiteId === 'string' ? requestedSiteId : crypto.randomUUID();
  const interactionId = selectedInteraction ?? crypto.randomUUID();
  const conditionId = selectedCondition || (triggers.length || guard ? crypto.randomUUID() : null);
  const usageId = previous && (previous.sites as RecordData[]).length === 1 ? previous.id : crypto.randomUUID();
  const usages = library.usages.flatMap(usage => {
    if (usage !== previous) return [usage];
    const sites = (usage.sites as RecordData[]).filter(site => site.id !== siteId);
    return sites.length ? [{ ...usage, sites }] : [];
  });
  const extra = { ...details.extra };
  delete extra.librarySiteId;
  if (attrs) {
    extra.attributes = Object.fromEntries(Object.entries(attrs).filter(([field]) => field !== 'librarySiteId'));
  }
  const wrapper = pre || post ? { ...(pre ? { pre } : {}), ...(post ? { post } : {}) } : null;
  const interactions = selectedInteraction
    ? (options?.updateInteraction
      ? library.interactions.map(row => row.id === selectedInteraction ? { ...row, ...details, extra, id: interactionId, smd } : row)
      : library.interactions)
    : [...library.interactions, { ...details, extra, id: interactionId, smd }];
  const conditions = !conditionId
    ? library.conditions
    : selectedCondition
      ? (options?.updateCondition
        ? library.conditions.map(row => row.id === selectedCondition ? { ...row, id: conditionId, triggers, guard: guard ?? null } : row)
        : library.conditions)
      : [...library.conditions, { id: conditionId, triggers, guard: guard ?? null }];
  const next = readLibrary({
    ...library,
    interactions,
    conditions,
    usages: [...usages, {
      id: usageId, interactionId, conditionId, wrapper,
      sites: [{ id: siteId, diagram, element, localId, bindings: { caller, callee }, inheritedGuards, inheritedSources }],
    }],
  });
  return { library: next, usageId, siteId };
}
