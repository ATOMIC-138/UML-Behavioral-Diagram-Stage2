import type {
  Point,
  RegionNode,
  StateNode,
  TransitionEdge,
  InternalTransition,
  StateBehaviors,
  TransitionInteraction,
  AugmentedInteraction,
} from '../types/graph';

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
  for (const key of ['guard', 'effect', 'sourceText', 'sourceInteractionId'] as const) {
    const value = raw[key];
    if (value === undefined) continue;
    if (typeof value !== 'string') throw Error('Invalid ' + key);
    out[key] = value;
  }
  return out;
}
function optionalString(value: unknown, field: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw Error('Invalid ' + field);
  return value;
}

function parseInteraction(value: unknown): TransitionInteraction {
  const raw = record(value, 'interaction');
  const condition = raw.condition === undefined
    ? undefined
    : record(raw.condition, 'interaction.condition');
  const action = raw.action === undefined
    ? undefined
    : record(raw.action, 'interaction.action');

  return {
    ...(condition && {
      condition: {
        trigger: optionalString(condition.trigger, 'trigger'),
        guard: optionalString(condition.guard, 'guard'),
        inheritedEnablingConditions:
          condition.inheritedEnablingConditions === undefined
            ? undefined
            : strings(condition.inheritedEnablingConditions, 'inheritedEnablingConditions'),
      },
    }),
    ...(action && {
      action: {
        precode: optionalString(action.precode, 'precode'),
        name: optionalString(action.name, 'name'),
        behavior: optionalString(action.behavior, 'behavior'),
        postcode: optionalString(action.postcode, 'postcode'),
      },
    }),
  };
}

function parseAugmentedInteraction(value: unknown): AugmentedInteraction {
  const raw = record(value, 'augmentedInteraction');
  const out: AugmentedInteraction = {};

  if (raw.condition !== undefined) {
    const c = record(raw.condition, 'condition');
    out.condition = {
      trigger: optionalString(c.trigger, 'trigger'),
      guard: optionalString(c.guard, 'guard'),
      inheritedGuards: c.inheritedGuards === undefined
        ? undefined
        : strings(c.inheritedGuards, 'inheritedGuards'),
    };
  }

  if (raw.wrapper !== undefined) {
    const w = record(raw.wrapper, 'wrapper');
    out.wrapper = {
      precode: optionalString(w.precode, 'precode'),
      postcode: optionalString(w.postcode, 'postcode'),
    };
  }

  if (raw.behavior !== undefined) {
    const b = record(raw.behavior, 'behavior');
    out.behavior = {
      name: optionalString(b.name, 'behavior.name'),
      smdName: optionalString(b.smdName, 'behavior.smdName'),
    };

    if (b.definition !== undefined) {
      const d = record(b.definition, 'behavior.definition');
      const kind = choice(
        d.kind,
        ['reference', 'callSignature'],
        'behavior.definition.kind',
      );

      if (typeof d.value !== 'string') {
        throw Error('Invalid behavior.definition.value');
      }

      out.behavior.definition = {
        kind,
        value: d.value,
      };
    }
  }

  return out;
}

export function edgeFields(raw: RecordValue): Partial<TransitionEdge> {
  const out: Partial<TransitionEdge> = transition(raw);

  if (raw.labelOffset !== undefined)
    out.labelOffset = point(raw.labelOffset, 'labelOffset');

  if (raw.interaction !== undefined)
    out.interaction = parseInteraction(raw.interaction);

  if (raw.augmentedInteraction !== undefined)
    out.augmentedInteraction = parseAugmentedInteraction(raw.augmentedInteraction);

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
