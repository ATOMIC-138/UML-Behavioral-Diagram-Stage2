import type { DiagramKind, InteractionDefinition } from '../interaction/types';
import { readLibrary, splitUsage, type Library, type RecordData } from './model';
import { preserveTriggers, triggerLabels } from './condition';

export function siteIdentity(definition: InteractionDefinition) {
  const attrs = definition.extra?.attributes as Record<string, unknown> | undefined;
  const id = definition.extra?.librarySiteId ?? attrs?.librarySiteId;
  return typeof id === 'string' ? id : undefined;
}

export function linkedUsage(library: Library, definition: InteractionDefinition) {
  const id = siteIdentity(definition);
  if (!id) return undefined;
  return library.usages.find(row => (row.sites as RecordData[]).some(site => site.id === id));
}

export function linkedDefinition(library: Library, local: InteractionDefinition): InteractionDefinition {
  const usage = linkedUsage(library, local);
  if (!usage) return local;
  const behavior = library.interactions.find(row => row.id === usage.interactionId);
  if (!behavior) return local;
  const site = (usage.sites as RecordData[]).find(s => s.id === siteIdentity(local))!;
  const bindings = (site.bindings ?? {}) as Partial<InteractionDefinition> & { roleId?: string };
  const condition = library.conditions.find(row => row.id === usage.conditionId);
  const wrapper = usage.wrapper as { pre?: string; post?: string } | null;
  const result: InteractionDefinition = {
    ...local, ...behavior, id: local.id, caller: local.caller, callee: local.callee,
    guard: typeof condition?.guard === 'string' ? condition.guard : undefined,
    pre: wrapper?.pre, post: wrapper?.post, extra: { ...behavior.extra as InteractionDefinition['extra'], ...local.extra },
    smd: { ...local.smd, ...behavior.smd as InteractionDefinition['smd'],
      triggers: triggerLabels(condition?.triggers),
      inheritedGuards: local.smd?.inheritedGuards ?? site.inheritedGuards as string[] | undefined,
      inheritedSources: local.smd?.inheritedSources ?? site.inheritedSources as string[] | undefined },
  };
  if (bindings.roleId) result.receiverRoleId = bindings.roleId;
  for (const key of ['name','caller','callee','arguments','returnValue','receiverRoleId'] as const) {
    if (Object.hasOwn(bindings,key)) Object.assign(result, { [key]: bindings[key] });
  }
  return result;
}

export function publishInteraction(library: Library, definition: InteractionDefinition,
  diagram: DiagramKind, element: string, selectedInteraction?: string, selectedCondition?: string,
  options?: { updateInteraction?: boolean; updateCondition?: boolean; diagramId?: string; conditionSource?: string; typedEvents?: unknown[]; replaceBindings?: boolean; resolveLegacyConflict?: boolean }) {
  const { id: localId, pre, post, guard, caller, callee, arguments: args, receiverRoleId, returnValue, ...details } = definition;
  const { triggers = [], inheritedGuards, inheritedSources, ...smd } = details.smd ?? {};
  const previous = linkedUsage(library, definition);
  const prior = (previous?.sites as RecordData[] | undefined)?.find(s => s.id === siteIdentity(definition));
  if (prior?.legacyConflict && !options?.resolveLegacyConflict)
    throw Error("Confirm the legacy conflict before replacing the saved binding.");
  const siteId = prior?.id ?? crypto.randomUUID();
  const interactionId = selectedInteraction || crypto.randomUUID();
  const conditionId = selectedCondition || (triggers.length || guard ? crypto.randomUUID() : null);
  const extra = { ...details.extra };
  delete extra.librarySiteId;
  if (extra.attributes) {
    extra.attributes = Object.fromEntries(Object.entries(extra.attributes).filter(([field]) => field !== 'librarySiteId'));
  }
  const wrapper = pre || post ? { ...(pre ? { pre } : {}), ...(post ? { post } : {}) } : null;
  if (selectedInteraction && !library.interactions.some(row => row.id === selectedInteraction))
    throw Error('The selected interaction no longer exists.');
  if (selectedCondition && !library.conditions.some(row => row.id === selectedCondition))
    throw Error('The selected condition no longer exists.');
  const interactions = selectedInteraction
    ? (options?.updateInteraction
      ? library.interactions.map(row => row.id === selectedInteraction ? { ...row, ...details, extra: { ...row.extra as object, ...extra }, id: interactionId, smd: { ...row.smd as object, ...smd } } : row)
      : library.interactions)
    : [...library.interactions, { ...details, extra, id: interactionId, smd }];
  const source = library.conditions.find(row => row.id === (selectedCondition || options?.conditionSource || previous?.conditionId));
  const condition = { ...source, id: conditionId ?? '',
    triggers: preserveTriggers(triggers, source?.triggers ?? options?.typedEvents), guard: guard ?? null };
  const conditions = !conditionId ? library.conditions : !selectedCondition ? [...library.conditions, condition]
    : options?.updateCondition ? library.conditions.map(row => row.id === conditionId ? condition : row) : library.conditions;

  const bindings: Record<string,unknown> = { ...prior?.bindings as Record<string,unknown> };
  // Keep a local label only while it differs from the linked behavior.
  const sharedName = interactions.find(row => row.id === interactionId)?.name;
  if (!selectedInteraction || options?.updateInteraction || definition.name === sharedName) delete bindings.name;
  else if (definition.name !== undefined) bindings.name = definition.name;
  for (const [key,value] of Object.entries({caller, callee, arguments: args, returnValue, receiverRoleId})) {
    if (value !== undefined) bindings[key] = value;
    else if (options?.replaceBindings || Object.hasOwn(definition,key)) delete bindings[key];
  }
  if (receiverRoleId && Object.hasOwn(bindings,'roleId')) bindings.roleId = receiverRoleId;
  else if (options?.replaceBindings && !receiverRoleId) delete bindings.roleId;
  const site = { ...prior, id: siteId, diagram: diagram.toUpperCase(), element, localId, bindings,
    ...(options?.diagramId ? {diagramId: options.diagramId} : {}),
    inheritedGuards: inheritedGuards ?? prior?.inheritedGuards, inheritedSources: inheritedSources ?? prior?.inheritedSources };
  let next = { ...library, interactions, conditions };
  if (!previous) {
    const usageId = crypto.randomUUID();
    next.usages = [...next.usages, { id:usageId, interactionId, conditionId, wrapper, sites:[site] }];
    return { library: readLibrary(next), usageId, siteId };
  }
  // Binding edits alone never require another usage or a PA token rewrite.
  if (previous.interactionId !== interactionId || previous.conditionId !== conditionId ||
      JSON.stringify(previous.wrapper) !== JSON.stringify(wrapper)) {
    next = splitUsage(next, previous.id, siteId, { conditionId, wrapper });
  }
  const usage = linkedUsage(next,definition)!;
  next.usages = next.usages.map(row => row.id !== usage.id ? row : { ...row, interactionId,
    sites: (row.sites as RecordData[]).map(current => current.id !== siteId ? current :
      { ...current, diagram:site.diagram, ...(site.diagramId ? {diagramId:site.diagramId} : {}), element, localId, bindings,
        inheritedGuards:site.inheritedGuards, inheritedSources:site.inheritedSources }) });
  if (prior?.legacyConflict && options?.resolveLegacyConflict) {
    next.usages = next.usages.map(row => row.id !== usage.id ? row : { ...row,
      sites: (row.sites as RecordData[]).map(current => {
        if (current.id !== siteId) return current;
        const { legacyConflict: _resolved, ...resolved } = current;
        return resolved;
      }) });
  }
  return { library: readLibrary(next), usageId: usage.id, siteId };
}
