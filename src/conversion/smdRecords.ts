import { openExternalGraph } from '../editor/session';
import type { DiagramProcessAlgebra } from '../shared/diagramContract';
import { readInteractionLibrary } from '../shared/interaction/library';
import type { ExternalEdgeInput, ExternalNodeInput, ExternalRegionInput, StateMachineDocument, TransitionEdge } from '../types/graph';
import { behaviorExpression, type Behavior } from './behavior';
import { record } from './source';

type StateRecord = Pick<ExternalNodeInput, 'label' | 'umlKind' | 'pseudostateKind' | 'behaviors' | 'submachine' | 'internalTransitions' | 'anonymous'> & { compositeRegion?: string };
type TransitionRecord = Pick<TransitionEdge, 'label' | 'triggers' | 'triggerEvents' | 'guard' | 'effect' | 'sourceText' | 'sourceInteractionId' | 'interaction' | 'protocolContract' | 'transitionKind'>;
interface UsageRecord {
  state: string;
  interaction?: string;
  condition?: string;
  kind?: 'external' | 'local' | 'internal' | 'state';
  transition?: TransitionRecord;
  /** Complete per-occurrence override, including intentionally cleared fields. */
  overrideTransition?: boolean;
  clearedTransitionFields?: (keyof TransitionRecord)[];
}
interface SmdRecords {
  version: 1;
  states: Record<string, StateRecord>;
  usages: Record<string, UsageRecord>;
  conditions?: Record<string, { guard?: string }>;
  completionState?: string;
  regions?: Record<string, Pick<ExternalRegionInput, 'label' | 'behaviors' | 'internalTransitions' | 'anonymous' | 'role'> & { completionState?: string }>;
}
interface Binding { path: string; usage: string; }
interface Bindings {
  states: Record<string, string>;
  edges: Record<string, Binding>;
  regions: Record<string, string>;
}
const own = <T>(map: Record<string, T> | undefined, key: string): T | undefined =>
  map && Object.hasOwn(map, key) ? map[key] : undefined;

function readRecords(context: Record<string, unknown>): SmdRecords | undefined {
  if (context.smdRecords === undefined) return;
  const r = record(context.smdRecords);
  const table = (value: unknown) => value !== null && typeof value === 'object' && !Array.isArray(value);
  if (r.version !== 1 || !table(r.states) || !table(r.usages))
    throw new Error('Expected smdRecords version 1 with states and usages tables.');
  return r as unknown as SmdRecords;
}

const stateFields = ['label', 'umlKind', 'pseudostateKind', 'behaviors', 'submachine', 'internalTransitions', 'anonymous'] as const;
const edgeFields = ['label', 'triggers', 'triggerEvents', 'guard', 'effect', 'sourceText', 'sourceInteractionId', 'interaction', 'protocolContract', 'transitionKind'] as const;
const regionFields = ['label', 'behaviors', 'internalTransitions', 'anonymous', 'role'] as const;

function pick<T extends object, K extends keyof T>(value: T, keys: readonly K[]): Pick<T, K> {
  return Object.fromEntries(keys.map((key) => [key, value[key]])) as Pick<T, K>;
}

/**
 * PA determines topology and location of each successor, including shared entry
 * states. The usage table supplies state identities and interaction bindings,
 * never drawing coordinates or a preconstructed transition graph.
 */
export function projectSmdRecords(project: DiagramProcessAlgebra, body: Behavior) {
  const records = readRecords(project.context);
  if (!records) return undefined;
  const library = readInteractionLibrary(project.context);
  const nodes = new Map<string, ExternalNodeInput>();
  const edges: ExternalEdgeInput[] = [];
  const regions: ExternalRegionInput[] = [];
  const bindings: Bindings = { states: {}, edges: {}, regions: {} };
  const protocol = typeof project.context.protocol === 'boolean' ? project.context.protocol : project.context.protocolMode === true || project.context.machineKind === 'protocol';
  const unique = (ids: string[]) => [...new Set(ids)];

  function vertex(id: string, scope: string | null, fields: StateRecord): string {
    const existing = nodes.get(id);
    if (existing && existing.regionId !== scope) throw new Error(`State ${id} is used in incompatible regions.`);
    if (!existing) nodes.set(id, { id, regionId: scope, ...fields });
    return id;
  }
  function state(key: string, scope: string | null): string {
    const fields = own(records!.states, key);
    if (!fields) throw new Error(`Missing SMD state record ${key}.`);
    if (fields.compositeRegion) {
      const id = 'region:' + fields.compositeRegion;
      const region = regions.find((item) => item.id === id);
      if (!region || region.parentId !== scope) throw new Error(`Missing or incompatible composite region ${fields.compositeRegion} for state ${key}.`);
      bindings.states[id] = key;
      return id;
    }
    const id = 'state:' + key;
    vertex(id, scope, { umlKind: 'state', ...pick(fields, stateFields), ...(fields.umlKind ? {} : { umlKind: 'state' as const }) });
    bindings.states[id] = key;
    return id;
  }
  function pseudo(path: string, scope: string | null, kind: NonNullable<ExternalNodeInput['pseudostateKind']>) {
    return vertex('pseudo:' + path, scope, { umlKind: 'pseudostate', pseudostateKind: kind });
  }
  function connect(from: string, to: string, id: string, fields: TransitionRecord = {}) {
    edges.push({ ...fields, id, source: from, target: to });
  }
  function entry(ids: string[], path: string, scope: string | null): string {
    const entries = unique(ids);
    if (entries.length === 1) return entries[0];
    if (!entries.length) throw new Error(`No continuation at ${path}.`);
    // Only use an inferred choice when the continuation has genuinely different entries.
    const branch = pseudo(path + '/choice', scope, 'choice');
    entries.forEach((id, i) => connect(branch, id, 'link:' + path + '/' + i));
    return branch;
  }
  function use(node: Extract<Behavior, { kind: 'action' | 'reference' }>, path: string, scope: string | null, next: string[]): string[] {
    const key = node.kind === 'action' ? node.name : node.target;
    const usage = own(records!.usages, path) ?? own(records!.usages, key);
    if (!usage) throw new Error(`Missing SMD usage for ${key} at ${path}.`);
    const id = state(usage.state, scope);
    if (usage.kind === 'state') {
      if (node.kind === 'reference' && !nodes.get(id)?.submachine)
        throw new Error(`Reference ${key} lacks a submachine binding.`);
      if (next.length && nodes.get(id)?.umlKind !== 'final') connect(id, entry(next, path, scope), 'link:' + path);
      return [id];
    }
    const interactionId = usage.interaction ?? key;
    const def = own(library, interactionId);
    if (!def) throw new Error(`Missing interaction definition ${interactionId}.`);
    const condition = usage.condition ? own(records!.conditions, usage.condition) : undefined;
    if (usage.condition && !condition) throw new Error(`Missing condition ${usage.condition}.`);
    const triggers = def.smd?.triggers;
    const guard = node.metadata?.condition?.guard ?? condition?.guard ?? def.guard;
    const fields: TransitionRecord = usage.overrideTransition ? { ...usage.transition, sourceInteractionId: interactionId } : {
      sourceInteractionId: interactionId,
      label: def.smd?.smdName ?? def.name ?? def.operation ?? key,
      guard,
      triggers,
      effect: [node.metadata?.wrapper?.pre ?? def.pre, def.behavior?.specification, node.metadata?.wrapper?.post ?? def.post].filter(Boolean).join('; ') || undefined,
      ...((def.operationRefId || def.signalRefId) ? { triggerEvents: [
        ...(def.operationRefId ? [{ kind: 'call' as const, name: def.operation ?? def.name, operationRefId: def.operationRefId, arguments: def.arguments }] : []),
        ...(def.signalRefId ? [{ kind: 'signal' as const, name: def.operation ?? def.name, signalRefId: def.signalRefId, arguments: def.arguments }] : []),
      ] } : {}),
      ...usage.transition,
    };
    // Keep the Group L display representations independent from typed event identity.
    if (!fields.interaction && !usage.overrideTransition && (def.signature || def.behavior?.reference || def.behavior?.expression || def.smd?.inheritedGuards?.length)) {
      fields.interaction = {
        condition: { triggers: fields.triggers ?? [], localGuard: fields.guard, inheritedGuards: def.smd?.inheritedGuards, inheritedSources: def.smd?.inheritedSources },
        wrapper: { precode: def.pre, postcode: def.post },
        behavior: { name: fields.effect ?? def.name, smdName: def.smd?.smdName, signature: def.signature, paRef: def.behavior?.reference, paExpression: def.behavior?.expression },
      };
    }
    for (const field of usage.clearedTransitionFields ?? []) if (field !== 'sourceInteractionId') delete fields[field];
    const edgeId = 'transition:' + path;
    if (usage.kind === 'internal') {
      if (next.length && next.some((target) => target !== id)) throw new Error(`Internal transition at ${path} must continue at its owning state.`);
      const owner = nodes.get(id) ?? regions.find((item) => item.id === id)!;
      const { triggers, triggerEvents, guard, effect, sourceText, sourceInteractionId } = fields;
      if (records!.states[usage.state].internalTransitions === undefined)
        owner.internalTransitions = [...(owner.internalTransitions ?? []), { id: edgeId, triggers, triggerEvents, guard, effect, sourceText, sourceInteractionId }];
      return [id];
    }
    connect(id, entry(next, path, scope), edgeId, { ...fields, transitionKind: fields.transitionKind ?? usage.kind ?? 'external' });
    bindings.edges[edgeId] = { path, usage: key };
    return [id];
  }
  function build(node: Behavior, path: string, scope: string | null, next: string[]): string[] {
    switch (node.kind) {
      case 'continue': return next;
      case 'terminate': return [pseudo(path, scope, 'terminate')];
      case 'sequence': return node.items.reduceRight((tail, item, i) => build(item, path + '/' + i, scope, tail), next);
      case 'alternative': return unique(node.items.flatMap((item, i) => build(item, path + '/' + i, scope, next)));
      case 'action':
      case 'reference': return use(node, path, scope, next);
      case 'pseudostate': {
        const id = pseudo(path, scope, node.pseudostateKind);
        if (node.pseudostateKind !== 'terminate') {
          const successors = node.branches.length ? node.branches.flatMap((item, i) => build(item, path + '/' + i, scope, next)) : next;
          unique(successors).forEach((target, i) => connect(id, target, 'link:' + path + '/' + i));
        }
        return [id];
      }
      case 'region': {
        const id = 'region:' + path;
        const regionRecord = own(records!.regions, path);
        const owner = Object.entries(records!.states).find(([, value]) => value.compositeRegion === path);
        const ownerFields = owner ? pick(owner[1], ['label', 'anonymous', 'behaviors', 'internalTransitions'] as const) : {};
        regions.push({ id, parentId: scope, role: 'composite', label: node.name, anonymous: !node.name, behaviors: { defer: node.defer, invariant: node.invariant }, ...regionRecord, ...ownerFields });
        bindings.regions[id] = path;
        if (owner) bindings.states[id] = owner[0];
        if (regionRecord?.completionState) {
          const final = state(regionRecord.completionState, id);
          if (nodes.get(final)?.umlKind !== 'final') throw new Error('Regional completion must reference a final state.');
          const children = build(node.body, path + '/body', id, [final]);
          if (!children.every((child) => nodes.get(child)?.pseudostateKind === 'initial')) {
            const initial = pseudo(path + '/initial', id, 'initial');
            connect(initial, entry(children, path + '/entry', id), 'link:' + path + '/initial');
          }
          if (next.length) connect(id, entry(next, path, scope), 'link:' + path + '/completion');
          return [id];
        }
        return build(node.body, path + '/body', id, next);
      }
      case 'parallel': {
        const fork = pseudo(path + '/fork', scope, 'fork');
        const join = pseudo(path + '/join', scope, 'join');
        const composite = 'region:' + path + '/parallel';
        regions.push({ id: composite, parentId: scope, role: 'composite', label: 'Parallel', ...own(records!.regions, path + '/parallel') });
        bindings.regions[composite] = path + '/parallel';
        node.items.forEach((item, i) => {
          const branchPath = path + '/' + i;
          const lane = 'region:' + branchPath + '/lane';
          regions.push({ id: lane, parentId: composite, role: 'orthogonal-region', label: 'Branch ' + (i + 1), ...own(records!.regions, branchPath + '/lane') });
          bindings.regions[lane] = branchPath + '/lane';
          const branch = build(item, branchPath, lane, [join]);
          unique(branch).forEach((target, j) => connect(fork, target, 'link:' + path + '/fork/' + i + '/' + j));
        });
        unique(next).forEach((target, i) => connect(join, target, 'link:' + path + '/join/' + i));
        return [fork];
      }
      case 'stateContent': {
        const ownerKey = node.owner.kind === 'action' ? node.owner.name : node.owner.kind === 'reference' ? node.owner.target : undefined;
        const usage = ownerKey ? own(records!.usages, ownerKey) : undefined;
        if (!usage) throw new Error(`Missing state-content owner usage at ${path}.`);
        const id = state(usage.state, scope);
        const owner = nodes.get(id) ?? regions.find((item) => item.id === id)!;
        // Explicit state record content takes precedence over the original source text,
        // so a compartment edit is not duplicated during reprojection.
        if (records!.states[usage.state].behaviors?.[node.phase] === undefined) {
          const value = behaviorExpression(node.expression);
          const current = owner.behaviors?.[node.phase] ?? [];
          owner.behaviors = { ...owner.behaviors, [node.phase]: [...new Set([...current, value])] };
        }
        if (next.length && !next.includes(id)) connect(id, entry(next, path, scope), 'link:' + path);
        return [id];
      }
    }
  }
  const last = records.completionState
    ? state(records.completionState, null)
    : vertex('final:root', null, { umlKind: 'final' });
  const starts = build(body, 'root', null, [last]);
  // Terminating processes do not reach an artificial final vertex.
  if (!starts.includes(last) && !edges.some(({ target }) => target === last)) {
    nodes.delete(last);
    delete bindings.states[last];
  }
  if (!starts.every((id) => nodes.get(id)?.pseudostateKind === 'initial')) {
    const start = pseudo('root/initial', null, 'initial');
    connect(start, entry(starts, 'root/start', null), 'link:initial');
  }
  // Keep the original process library and every unrelated context record.
  const meta = { name: project.name, source: project.source, context: project.context, ...(protocol ? { protocol: true } : {}) };
  return { ...openExternalGraph({ nodes: [...nodes.values()], edges, regions, meta, metadata: { smdRecordBindings: bindings } }).doc, format: 'state-machine-diagram' };
}

/** Synchronize editable semantic fields into definition and per-occurrence records.
 * Topology edits not expressible by the unchanged PA are explicitly marked stale. */
export function synchronizeSmdRecords(previous: StateMachineDocument, next: StateMachineDocument): StateMachineDocument | undefined {
  const records = readRecords(previous.meta?.context ?? {});
  const bindings = previous.metadata?.smdRecordBindings as Bindings | undefined;
  if (!records || !bindings || previous.meta?.sourceStale || previous.meta?.source !== next.meta?.source) return;
  const updated = structuredClone(records);
  const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const sameIds = <T extends { id: string }>(a: T[], b: T[]) => a.length === b.length && a.every(({ id }) => b.some((item) => item.id === id));
  if (!sameIds(previous.nodes, next.nodes) || !sameIds(previous.edges, next.edges) || !sameIds(previous.regions, next.regions)) return;
  for (const node of next.nodes) {
    const old = previous.nodes.find(({ id }) => id === node.id)!;
    if (node.regionId !== old.regionId) return;
    const before = pick(old, stateFields), after = pick(node, stateFields);
    if (equal(before, after)) continue;
    const key = own(bindings.states, node.id);
    if (!key) return;
    const behaviors = after.behaviors ?? {};
    for (const phase of ['entry', 'do', 'exit'] as const)
      if (before.behaviors?.[phase] !== undefined && behaviors[phase] === undefined) behaviors[phase] = [];
    updated.states[key] = { ...updated.states[key], ...after, behaviors };
    if (before.internalTransitions !== undefined && after.internalTransitions === undefined) updated.states[key].internalTransitions = [];
  }
  for (const edge of next.edges) {
    const old = previous.edges.find(({ id }) => id === edge.id)!;
    if (edge.source !== old.source || edge.target !== old.target) return;
    const before = pick(old, edgeFields), after = pick(edge, edgeFields);
    if (equal(before, after)) continue;
    const binding = own(bindings.edges, edge.id);
    if (!binding) return;
    const current = own(updated.usages, binding.path) ?? own(updated.usages, binding.usage);
    if (!current) return;
    // Only the edited occurrence receives overrides; shared definitions remain unchanged.
    if (!after.sourceInteractionId) return; // unlinking requires a new PA usage binding
    const changes = { ...current.transition };
    const cleared = new Set(current.clearedTransitionFields ?? []);
    for (const field of edgeFields) {
      if (equal(before[field], after[field])) continue;
      if (after[field] === undefined) {
        delete changes[field];
        cleared.add(field);
      } else {
        Object.assign(changes, { [field]: after[field] });
        cleared.delete(field);
      }
    }
    updated.usages[binding.path] = { ...current, interaction: after.sourceInteractionId, transition: changes, clearedTransitionFields: [...cleared] };
  }
  for (const region of next.regions) {
    const old = previous.regions.find(({ id }) => id === region.id)!;
    if (region.parentId !== old.parentId) return;
    const before = pick(old, regionFields), after = pick(region, regionFields);
    if (equal(before, after)) continue;
    const key = own(bindings.regions, region.id);
    if (!key) return;
    if (before.label !== undefined && after.label === undefined) after.label = '';
    if (before.behaviors !== undefined && after.behaviors === undefined) after.behaviors = {};
    if (before.internalTransitions !== undefined && after.internalTransitions === undefined) after.internalTransitions = [];
    updated.regions = { ...updated.regions, [key]: { ...updated.regions?.[key], ...after } };
    const stateKey = own(bindings.states, region.id);
    if (stateKey) updated.states[stateKey] = { ...updated.states[stateKey], ...pick(after, ['label', 'anonymous', 'behaviors', 'internalTransitions'] as const) };
  }
  return { ...next, meta: { ...next.meta, sourceStale: false, context: { ...next.meta?.context, smdRecords: updated, protocol: next.meta?.protocol === true } } };
}
