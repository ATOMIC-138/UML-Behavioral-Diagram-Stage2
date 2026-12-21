import type {
  Point,
  RegionNode,
  StateNode,
  TransitionEdge,
  InternalTransition,
  StateBehaviors,
} from '../types/graph';
import { transitionLabelFields } from './transitionLabelFields';

type RecordValue = Record<string, unknown>;
export function record(value: unknown, field: string): RecordValue {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid ' + field);
  return value as RecordValue;
}
export function list(value: unknown, field: string): unknown[] {
  if (!Array.isArray(value)) throw Error('Expected array for ' + field);
  return value;
}
export function id(value: unknown, field = 'id'): string {
  if (typeof value !== 'string' || !value.trim()) throw Error('Invalid ' + field);
  return value;
}
export function point(value: unknown, field: string): Point {
  const p = record(value, field);
  if (typeof p.x !== 'number' || typeof p.y !== 'number' || !Number.isFinite(p.x) || !Number.isFinite(p.y))
    throw Error('Invalid point in ' + field);
  return { x: p.x, y: p.y };
}
function strings(value: unknown, field: string) {
  return list(value, field).map((v) => {
    if (typeof v !== 'string') throw Error('Expected strings in ' + field);
    return v;
  });
}
function choice<const T extends string>(value: unknown, options: readonly T[], field: string): T {
  const match = options.find((x) => x === value);
  if (!match) throw Error('Invalid ' + field);
  return match;
}
function transition(raw: RecordValue): Omit<InternalTransition, 'id'> {
  const out: Omit<InternalTransition, 'id'> = {};
  if (raw.triggers !== undefined) out.triggers = strings(raw.triggers, 'triggers');
  if (raw.triggerEvents !== undefined) {
    out.triggerEvents = list(raw.triggerEvents, 'triggerEvents').map((item) => {
      const event = record(item, 'trigger event');
      const kind = choice(event.kind, ['call', 'signal', 'after', 'at', 'when', 'completion'], 'trigger event kind');
      const parsed: NonNullable<TransitionEdge['triggerEvents']>[number] = { kind };
      for (const key of ['name', 'expression', 'unit', 'operationRefId', 'signalRefId'] as const) {
        if (event[key] !== undefined) {
          if (typeof event[key] !== 'string') throw Error(`Invalid triggerEvents.${key}`);
          parsed[key] = event[key] as string;
        }
      }
      if (event.arguments !== undefined) parsed.arguments = strings(event.arguments, 'trigger event arguments');
      return parsed;
    });
  }
  for (const key of ['guard', 'effect', 'sourceText', 'sourceInteractionId'] as const) {
    const value = raw[key];
    if (value === undefined) continue;
    if (typeof value !== 'string') throw Error('Invalid ' + key);
    out[key] = value;
  }
  return out;
}
export function edgeFields(raw: RecordValue): Partial<TransitionEdge> {
  const out: Partial<TransitionEdge> = transition(raw);
  if (raw.transitionKind !== undefined) out.transitionKind = choice(raw.transitionKind, ['external', 'local'], 'transitionKind');
  if (raw.labelOffset !== undefined) out.labelOffset = point(raw.labelOffset, 'labelOffset');
  if (raw.protocolContract !== undefined) {
    const contract = record(raw.protocolContract, 'protocolContract');
    const fields: NonNullable<TransitionEdge['protocolContract']> = {};
    for (const key of ['operationRefId', 'operation', 'precondition', 'postcondition'] as const) {
      if (contract[key] !== undefined) {
        if (typeof contract[key] !== 'string') throw Error(`Invalid protocolContract.${key}`);
        fields[key] = contract[key] as string;
      }
    }
    out.protocolContract = fields;
  }
  Object.assign(out, transitionLabelFields(raw));
  return out;
}
function common(raw: RecordValue) {
  const out: Pick<StateNode, 'anonymous' | 'behaviors' | 'internalTransitions'> = {};
  if (raw.anonymous !== undefined) {
    if (typeof raw.anonymous !== 'boolean') throw Error('Invalid anonymous');
    out.anonymous = raw.anonymous;
  }
  if (raw.behaviors !== undefined) {
    const b = record(raw.behaviors, 'behaviors');
    const behaviors: StateBehaviors = {};
    for (const key of ['entry', 'do', 'exit', 'defer'] as const)
      if (b[key] !== undefined) behaviors[key] = strings(b[key], key);
    if (b.invariant !== undefined) {
      if (typeof b.invariant !== 'string') throw Error('Invalid invariant');
      behaviors.invariant = b.invariant;
    }
    if (b.processReferences !== undefined) {
      const refs = record(b.processReferences, 'behavior processReferences');
      behaviors.processReferences = {};
      for (const phase of ['entry', 'do', 'exit'] as const)
        if (refs[phase] !== undefined) behaviors.processReferences[phase] = strings(refs[phase], phase + ' process references');
    }
    out.behaviors = behaviors;
  }
  if (raw.internalTransitions !== undefined) {
    out.internalTransitions = list(raw.internalTransitions, 'internalTransitions').map((v) => {
      const t = record(v, 'internal transition');
      return { id: id(t.id), ...transition(t) };
    });
  }
  return out;
}
export function nodeFields(raw: RecordValue): Partial<StateNode> {
  const out: Partial<StateNode> = common(raw);
  if (raw.umlKind !== undefined)
    out.umlKind = choice(raw.umlKind, ['state', 'submachine', 'final', 'pseudostate'], 'umlKind');
  if (raw.pseudostateKind !== undefined)
    out.pseudostateKind = choice(
      raw.pseudostateKind,
      [
        'initial',
        'choice',
        'junction',
        'fork',
        'join',
        'shallowHistory',
        'deepHistory',
        'entryPoint',
        'exitPoint',
        'terminate',
      ],
      'pseudostateKind',
    );
  if (raw.submachine !== undefined) {
    const s = record(raw.submachine, 'submachine');
    out.submachine = { id: id(s.id, 'submachine.id') };
    if (s.displayName !== undefined) {
      if (typeof s.displayName !== 'string') throw Error('Invalid submachine.displayName');
      out.submachine.displayName = s.displayName;
    }
    for (const key of ['entryPointBindings', 'exitPointBindings'] as const) {
      if (s[key] === undefined) continue;
      const bindings = record(s[key], `submachine.${key}`);
      const parsed: Record<string, string> = {};
      for (const [localId, targetId] of Object.entries(bindings)) {
        id(localId, `submachine.${key} local ID`);
        if (typeof targetId !== 'string' || !targetId.trim()) throw Error(`Invalid submachine.${key} target ID`);
        parsed[localId] = targetId;
      }
      out.submachine[key] = parsed;
    }
  }
  if (raw.showCompositeIndicator !== undefined) {
    if (typeof raw.showCompositeIndicator !== 'boolean') throw Error('Invalid showCompositeIndicator');
    out.showCompositeIndicator = raw.showCompositeIndicator;
  }
  if (raw.interaction !== undefined) {
    if (typeof raw.interaction !== 'string') throw Error('Invalid interaction');
    out.interaction = raw.interaction;
  }
  return out;
}
export function regionFields(raw: RecordValue): Partial<RegionNode> {
  const out: Partial<RegionNode> = common(raw);
  if (raw.role !== undefined) out.role = choice(raw.role, ['composite', 'orthogonal-region'], 'role');
  if (raw.separatorSegments !== undefined)
    out.separatorSegments = list(raw.separatorSegments, 'separatorSegments').map((pair) => {
      if (!Array.isArray(pair) || pair.length !== 2) throw Error('Invalid separator segment');
      return [point(pair[0], 'separator start'), point(pair[1], 'separator end')];
    });
  return out;
}
