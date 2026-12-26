import { openExternalGraph } from '../editor/session';
import type { DiagramProcessAlgebra } from '../shared/diagramContract';
import { readInteractionLibrary } from '../shared/interaction/library';
import type { ExternalEdgeInput, ExternalNodeInput, ExternalRegionInput, StateMachineDocument, TransitionEdge } from '../types/graph';
import { behaviorExpression, readBehavior, stateContentOwner, type Behavior } from './behavior';
import { analyzeSource } from './core/application/workflow';
import { checkProcessDocument, diagramCheckOptions } from './processDocument';
import { record } from './source';

export type StateRecord = Pick<ExternalNodeInput, 'label' | 'umlKind' | 'pseudostateKind' | 'behaviors' | 'submachine' | 'internalTransitions' | 'anonymous' | 'showCompositeIndicator' | 'interaction'> & { compositeRegion?: string; elementId?: string; owner?: string; regionRole?: ExternalRegionInput['role'] };
export type TransitionRecord = Pick<TransitionEdge, 'label' | 'triggers' | 'triggerEvents' | 'guard' | 'effect' | 'sourceText' | 'sourceInteractionId' | 'interaction' | 'protocolContract' | 'transitionKind'>;
export interface UsageRecord {
  state: string;
  /** Stable identity of an editor-authored transition occurrence. */
  elementId?: string;
  unbound?: boolean;
  interaction?: string;
  condition?: string;
  kind?: 'external' | 'local' | 'internal' | 'state';
  transition?: TransitionRecord;
  /** Complete per-occurrence override, including intentionally cleared fields. */
  overrideTransition?: boolean;
  clearedTransitionFields?: (keyof TransitionRecord)[];
}
export interface SmdRecords {
  version: 1;
  /** In this mode the PA is an explicit set of paths, not an inferred execution sequence. */
  mode?: 'authoredPaths';
  original?: { source: string; records: unknown };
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

const stateFields = ['label', 'umlKind', 'pseudostateKind', 'behaviors', 'submachine', 'internalTransitions', 'anonymous', 'showCompositeIndicator', 'interaction'] as const;
const edgeFields = ['label', 'triggers', 'triggerEvents', 'guard', 'effect', 'sourceText', 'sourceInteractionId', 'interaction', 'protocolContract', 'transitionKind'] as const;
const regionFields = ['label', 'behaviors', 'internalTransitions', 'anonymous', 'role'] as const;

function pick<T extends object, K extends keyof T>(value: T, keys: readonly K[]): Pick<T, K> {
  return Object.fromEntries(keys.map((key) => [key, value[key]])) as Pick<T, K>;
}

function behaviorReferences(node: Behavior): string[] {
  switch (node.kind) {
    case 'reference': return [node.target];
    case 'sequence': case 'alternative': case 'parallel': return node.items.flatMap(behaviorReferences);
    case 'pseudostate': return node.branches.flatMap(behaviorReferences);
    case 'region': return behaviorReferences(node.body);
    case 'stateContent': return behaviorReferences(node.expression);
    default: return [];
  }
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
  const authored = records.mode === 'authoredPaths';
  const structure = record(project.context.structureLibrary);
  const lookupStructure = (id: string | undefined, kind: 'operation' | 'signal') => {
    if (!id || project.context.structureLibrary === undefined) return undefined;
    if (structure.version !== 2) throw new Error('Unsupported Structure Library version (expected version 2).');
    const items = kind === 'operation' ? structure.features : structure.definitions;
    if (!Array.isArray(items)) throw new Error('Invalid Structure Library catalog.');
    const declaration = items.map(record).find(item => item.id === id && item.kind === kind);
    if (!declaration) throw new Error(`Unknown ${kind} definition ${id}.`);
    if (kind === 'operation' && declaration.state === 'proposed') {
      throw new Error(`Proposed operation definition ${id} is not confirmed.`);
    }
    return typeof declaration.name === 'string' ? declaration.name : undefined;
  };
  const resolveBindings = (fields: TransitionRecord) => {
    if (fields.triggerEvents) fields.triggerEvents = fields.triggerEvents.map(event => {
      const name = event.kind === 'call' ? lookupStructure(event.operationRefId, 'operation')
        : event.kind === 'signal' ? lookupStructure(event.signalRefId, 'signal') : undefined;
      return name && !event.name ? { ...event, name } : event;
    });
    if (fields.protocolContract?.operationRefId) {
      const name = lookupStructure(fields.protocolContract.operationRefId, 'operation');
      if (name && !fields.protocolContract.operation) fields.protocolContract = { ...fields.protocolContract, operation: name };
    }
    return fields;
  };
  const resolving = new Set<string>();
  const nodes = new Map<string, ExternalNodeInput>();
  const edges: ExternalEdgeInput[] = [];
  const regions: ExternalRegionInput[] = [];
  const deferredRegionChecks: Array<{ key: string; regionPath: string; scope: string | null }> = [];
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
    if (authored) {
      const id = fields.elementId;
      if (!id) throw new Error(`Authored state ${key} needs a stable identity.`);
      if (resolving.has(key)) throw new Error('Cyclic state containment.');
      if (bindings.states[id] && bindings.states[id] !== key) throw new Error(`Duplicate authored state ID ${id}.`);
      if (bindings.states[id]) return id;
      resolving.add(key);
      const parent = fields.owner ? state(fields.owner, null) : null;
      resolving.delete(key);
      if (parent && !regions.some(region => region.id === parent)) throw new Error(`Owner of ${key} must be a composite or region.`);
      if (fields.regionRole) {
        regions.push({ id, parentId: parent, role: fields.regionRole, ...pick(fields, ['label', 'anonymous', 'behaviors', 'internalTransitions'] as const) });
        bindings.regions[id] = key;
      } else {
        vertex(id, parent, { ...pick(fields, stateFields), umlKind: fields.umlKind ?? 'state' });
      }
      bindings.states[id] = key;
      return id;
    }
    if (fields.compositeRegion) {
      const id = 'region:' + fields.compositeRegion;
      const region = regions.find((item) => item.id === id);
      if (region && region.parentId !== scope) throw new Error(`Missing or incompatible composite region ${fields.compositeRegion} for state ${key}.`);
      if (!region) deferredRegionChecks.push({ key, regionPath: fields.compositeRegion, scope });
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
      if (node.kind === 'reference' && nodes.get(id)?.submachine?.id !== node.target)
        throw new Error(`Reference ${key} lacks a matching submachine definition binding.`);
      if (next.length && nodes.get(id)?.umlKind !== 'final') connect(id, entry(next, path, scope), 'link:' + path);
      return [id];
    }
    // Each authored transition's source comes from its usage, and its destination
    // must be resolved by the parsed PA continuation. No target is stored in the record.
    if (authored) {
      if (usage.kind === 'internal') throw new Error('Authored internal transitions belong to their state definitions.');
      if (!usage.elementId || next.length !== 1) throw new Error(`Authored transition at ${path} must have exactly one destination.`);
      if (edges.some(edge => edge.id === usage.elementId)) throw new Error(`Duplicate transition usage ${usage.elementId}.`);
      if (!usage.unbound && !own(library, usage.interaction ?? key)) throw new Error(`Missing interaction definition ${usage.interaction ?? key}.`);
      connect(id, next[0], usage.elementId, resolveBindings({ ...usage.transition, sourceInteractionId: usage.unbound ? undefined : usage.interaction ?? key }));
      bindings.edges[usage.elementId] = { path, usage: key };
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
        ...(def.operationRefId ? [{ kind: 'call' as const, name: def.operation ?? lookupStructure(def.operationRefId, 'operation') ?? def.name, operationRefId: def.operationRefId, arguments: def.arguments }] : []),
        ...(def.signalRefId ? [{ kind: 'signal' as const, name: def.operation ?? lookupStructure(def.signalRefId, 'signal') ?? def.name, signalRefId: def.signalRefId, arguments: def.arguments }] : []),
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
    resolveBindings(fields);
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
      case 'weakSequence':
      case 'fragment':
        throw new Error(`Construct "${node.kind}" is not supported in SMD record projection.`);
      case 'sequence': return node.items.reduceRight((tail, item, i) => build(item, path + '/' + i, scope, tail), next);
      case 'alternative': {
        // The legacy parser attaches a branch guard to its leading interaction.
        // The revised parser instead exposes explicit per-branch guards, including
        // branches beginning with a pseudostate or continuation. Do not drop them.
        if (!authored && node.guards?.some(guard => guard !== undefined)) {
          const choice = pseudo(path + '/guarded-choice', scope, 'choice');
          node.items.forEach((item, i) => {
            const branchPath = path + '/' + i;
            const targets = build(item, branchPath, scope, next);
            connect(choice, entry(targets, branchPath + '/entry', scope),
              'link:' + path + '/guarded/' + i, { guard: node.guards?.[i] });
          });
          return [choice];
        }
        return unique(node.items.flatMap((item, i) => build(item, path + '/' + i, scope, next)));
      }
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
          const laneRecord = own(records!.regions, branchPath + '/lane');
          regions.push({ id: lane, parentId: composite, role: 'orthogonal-region', label: 'Branch ' + (i + 1), ...laneRecord });
          bindings.regions[lane] = branchPath + '/lane';
          if (laneRecord?.completionState) {
            const final = state(laneRecord.completionState, lane);
            if (nodes.get(final)?.umlKind !== 'final') throw new Error('Regional completion must reference a final state.');
            const branch = build(item, branchPath, lane, [final]);
            if (!branch.every((child) => nodes.get(child)?.pseudostateKind === 'initial')) {
              const initial = pseudo(branchPath + '/initial', lane, 'initial');
              connect(initial, entry(branch, branchPath + '/entry', lane), 'link:' + branchPath + '/initial');
            }
            connect(lane, join, 'link:' + branchPath + '/completion');
            return;
          }
          const branch = build(item, branchPath, lane, [join]);
          unique(branch).forEach((target, j) => connect(fork, target, 'link:' + path + '/fork/' + i + '/' + j));
        });
        unique(next).forEach((target, i) => connect(join, target, 'link:' + path + '/join/' + i));
        return [fork];
      }
      case 'stateContent': {
        const { leading, trailing } = stateContentOwner(node.owner);
        const ownerKey = leading.kind === 'action' ? leading.name : leading.target;
        const usage = own(records!.usages, path) ?? own(records!.usages, ownerKey);
        if (!usage) throw new Error(`Missing state-content owner usage at ${path}.`);
        // The tail is still PA, so project it towards the original continuation.
        // Bind tail occurrences at /owner/1, /owner/2, ... (name fallback supported).
        const successors = trailing.reduceRight(
          (tail, item, i) => build(item, path + '/owner/' + (i + 1), scope, tail), next);
        const id = state(usage.state, scope);
        const owner = nodes.get(id) ?? regions.find((item) => item.id === id)!;
        // Explicit state record content takes precedence over the original source text,
        // so a compartment edit is not duplicated during reprojection.
        if (records!.states[usage.state].behaviors?.[node.phase] === undefined) {
          const value = behaviorExpression(node.expression);
          const current = owner.behaviors?.[node.phase] ?? [];
          owner.behaviors = { ...owner.behaviors, [node.phase]: [...new Set([...current, value])] };
        }
        // A shortened compartment label does not erase the linked Process Library identity.
        const refs = behaviorReferences(node.expression);
        const explicitRefs = records!.states[usage.state].behaviors?.processReferences?.[node.phase];
        if (refs.length && explicitRefs === undefined) {
          const existing = owner.behaviors?.processReferences?.[node.phase] ?? [];
          owner.behaviors = { ...owner.behaviors, processReferences: { ...owner.behaviors?.processReferences, [node.phase]: unique([...existing, ...refs]) } };
        }
        if (successors.length && !successors.includes(id)) connect(id, entry(successors, path, scope), 'link:' + path);
        return [id];
      }
    }
  }
  if (authored) {
    build(body, 'root', null, []);
  } else {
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
  }
  for (const check of deferredRegionChecks) {
    const region = regions.find((item) => item.id === 'region:' + check.regionPath);
    if (!region || region.parentId !== check.scope) {
      throw new Error(`Missing or incompatible composite region ${check.regionPath} for state ${check.key}.`);
    }
  }
  // Keep the original process library and every unrelated context record.
  const meta = { name: project.name, source: project.source, context: project.context, ...(protocol ? { protocol: true } : {}) };
  return { ...openExternalGraph({ nodes: [...nodes.values()], edges, regions, meta, metadata: { smdRecordBindings: bindings } }).doc, format: 'state-machine-diagram' };
}

/** Synchronize editable semantic fields into definition and per-occurrence records.
 * Topology edits not expressible by the unchanged PA are explicitly marked stale. */
function synchronizeExistingRecords(previous: StateMachineDocument, next: StateMachineDocument): StateMachineDocument | undefined {
  const records = readRecords(previous.meta?.context ?? {});
  const bindings = previous.metadata?.smdRecordBindings as Bindings | undefined;
  if (!records || records.mode === 'authoredPaths' || !bindings || previous.meta?.sourceStale || previous.meta?.source !== next.meta?.source) return;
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


/**
 * Topology editing produces a structural PA path set: one accepted continuation
 * expression for each transition and a standalone declaration for every vertex.
 * Shared state identities encode cycles without recursively expanding them.
 * The original PA and usage records are retained for review; this is *not* a
 * claim of execution-equivalence or a cross-diagram behavioral translation.
 * Coordinates and node/edge lists are never embedded in the source records.
 */
function authorTopology(previous: StateMachineDocument, next: StateMachineDocument, records: SmdRecords, inferred = false): StateMachineDocument | undefined {
  const sourceBeforeEdit = previous.meta?.source;
  if (!sourceBeforeEdit) return;
  const elements = [...next.regions, ...next.nodes];
  const keys = new Map(elements.map((element, i) => [element.id, 'Vertex' + (i + 1)]));
  if (keys.size !== elements.length) return;
  const states: SmdRecords['states'] = Object.create(null);
  const usages: SmdRecords['usages'] = Object.create(null);
  const branches: string[] = [];
  for (const region of next.regions) {
    const key = keys.get(region.id)!;
    states[key] = { elementId: region.id, owner: region.parentId ? keys.get(region.parentId) : undefined,
      regionRole: region.role ?? 'composite', ...pick(region, ['label', 'behaviors', 'internalTransitions', 'anonymous'] as const) };
    if (region.parentId && !states[key].owner) return;
    usages[key] = { state: key, kind: 'state' };
    branches.push(`(${key} . C)`);
  }
  for (const node of next.nodes) {
    const key = keys.get(node.id)!;
    states[key] = { elementId: node.id, owner: node.regionId ? keys.get(node.regionId) : undefined,
      ...pick(node, stateFields), umlKind: node.umlKind ?? 'state' };
    if (node.regionId && !states[key].owner) return;
    usages[key] = { state: key, kind: 'state' };
    branches.push(`(${key} . C)`);
  }
  for (let index = 0; index < next.edges.length; index++) {
    const edge = next.edges[index];
    const from = keys.get(edge.source), to = keys.get(edge.target);
    if (!from || !to) return;
    const key = 'Transition' + (index + 1);
    usages[key] = { state: from, kind: edge.transitionKind ?? 'external', elementId: edge.id,
      interaction: edge.sourceInteractionId, unbound: !edge.sourceInteractionId, transition: pick(edge, edgeFields) };
    branches.push(`(${key} >> ${to} . C)`);
  }
  const source = 'AuthoredMachine = ' + (branches.length ? branches.join(' alt ') : 'C');
  const model: SmdRecords = { version: 1, mode: 'authoredPaths', states, usages,
    original: records.original ?? { source: sourceBeforeEdit, records } };
  // Original source spans no longer describe the newly authored expression.
  const context: Record<string, unknown> = { ...next.meta?.context, smdRecords: model, protocol: next.meta?.protocol === true };
  delete (context as Record<string, unknown>).sourceMap;
  if (inferred) {
    // Bare PA can name an occurrence before a library entry exists. The newly
    // authored path needs a definition for its retained explicit identity.
    const library = readInteractionLibrary(context);
    const missing = next.edges.filter(edge => edge.sourceInteractionId && !Object.hasOwn(library, edge.sourceInteractionId));
    if (missing.length) {
      const raw = record(context.interactions);
      const entries = Object.hasOwn(context, 'interactions') ? { ...raw } :
        Object.fromEntries(Object.keys(library).map(id => [id, (context as Record<string, unknown>)[id]]));
      for (const edge of missing) entries[edge.sourceInteractionId!] = { label: edge.label ?? edge.sourceInteractionId };
      Object.assign(context, { interactions: entries });
    }
  }
  const project: DiagramProcessAlgebra = { name: next.meta?.name ?? 'State machine', source, context };
  // Install the new source only if the actual parser and projector accept it.
  try {
    if (!checkProcessDocument(source, 'SMD', diagramCheckOptions(project)).compatible) return;
    const analysis = analyzeSource(source);
    if (!analysis.ast) return;
    const output = projectSmdRecords(project, readBehavior(analysis.ast).body);
    if (!output) return;
    // Verify the structural relation after regeneration, not just a successful parse.
    const signature = (doc: StateMachineDocument) => JSON.stringify([
      doc.nodes.map(node => [node.id, node.regionId]).sort(),
      doc.regions.map(region => [region.id, region.parentId]).sort(),
      doc.edges.map(edge => [edge.id, edge.source, edge.target]).sort(),
    ]);
    if (signature(next) !== signature(output)) return;
    return { ...next, meta: { ...next.meta, source, context, sourceStale: false },
      metadata: { ...next.metadata, smdRecordBindings: output.metadata?.smdRecordBindings } };
  } catch {
    return; // The editor must retain the user's drawing and mark an unrepresentable source stale.
  }
}

export function synchronizeSmdRecords(previous: StateMachineDocument, next: StateMachineDocument): StateMachineDocument | undefined {
  const records = readRecords(previous.meta?.context ?? {});
  if (previous.meta?.sourceStale || previous.meta?.source !== next.meta?.source) return;
  if (!records) {
    if (previous.metadata?.smdInferredProjection !== true) return;
    return authorTopology(previous, next, { version: 1, states: {}, usages: {} }, true);
  }
  return synchronizeExistingRecords(previous, next) ?? authorTopology(previous, next, records);
}
