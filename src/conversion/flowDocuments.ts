import { openExternalGraph } from '../editor/session';
import type { DiagramProcessAlgebra } from '../shared/diagramContract';
import type { ExternalEdgeInput, ExternalNodeInput, ExternalRegionInput, PseudostateKind, StateBehaviors } from '../types/graph';
import { behaviorExpression, canContinue, stateContentOwner, type Behavior } from './behavior';
import { interaction, string } from './source';
import { dataGraph } from '../activity/semanticData';
import { readInteractionLibrary } from '../shared/interaction/library';

type NodeKind = 'action' | 'call' | 'accept' | 'initial' | 'complete' | 'terminate' | 'decision' | 'merge' | 'fork' | 'join' | 'pseudostate';
interface FlowNode {
  id: string;
  kind: NodeKind;
  label?: string;
  regionId: string | null;
  interaction?: string;
  reference?: string;
  pre?: string;
  post?: string;
  pseudostateKind?: PseudostateKind;
  behaviors?: StateBehaviors;
  ownerPlaceholder?: boolean;
}
interface FlowRegion extends ExternalRegionInput {
  parentId: string | null;
  regionKind?: 'structured' | 'expansion' | 'interruptible';
  mode?: 'iterative' | 'parallel' | 'stream';
}
interface LoopBounds {
  min?: number | string;
  max?: number | string;
}
interface Exit {
  from: string;
  guard?: string;
  kind?: 'control' | 'interrupt';
  name?: string;
  loopBounds?: LoopBounds;
}
const pseudo: Record<'initial' | 'decision' | 'merge' | 'fork' | 'join', PseudostateKind> = {
  initial: 'initial', decision: 'choice', merge: 'junction', fork: 'fork', join: 'join',
};

function parseLoopBound(value?: string): number | string | undefined {
  if (value === undefined) return undefined;
  return /^\d+$/.test(value) ? Number(value) : value;
}

export function flowDocument(
  project: DiagramProcessAlgebra, body: Behavior, definitions: ReadonlyMap<string, Behavior>, target: 'state-machine' | 'activity', directSmdProjection = false,
) {
  const smd = target === 'state-machine';
  // The direct PA preview is the D/E projector. Legacy cross-diagram conversion
  // has a separate contract and must retain its established action-node mapping.
  const inferredSmd = smd && directSmdProjection;
  const library = inferredSmd ? readInteractionLibrary(project.context) : {};
  const nodes: FlowNode[] = [];
  const edges: (ExternalEdgeInput & { id: string; kind?: 'control' | 'interrupt'; name?: string; loopBounds?: LoopBounds })[] = [];
  const regions: FlowRegion[] = [];
  function add(kind: NodeKind, regionId: string | null, details: Partial<FlowNode> = {}): string {
    const id = `n${nodes.length + 1}`;
    nodes.push({ id, kind, regionId, ...details });
    return id;
  }
  function region(
    parentId: string | null,
    label?: string,
    role: FlowRegion['role'] = 'composite',
    behaviors?: FlowRegion['behaviors'],
    regionKind?: FlowRegion['regionKind'],
    mode?: FlowRegion['mode'],
  ): string {
    const id = `r${regions.length + 1}`;
    regions.push({
      id, label, parentId, role,
      ...(behaviors ? { behaviors } : {}),
      ...(label ? {} : { anonymous: true }),
      ...(regionKind ? { regionKind } : {}),
      ...(mode ? { mode } : {}),
    });
    return id;
  }
  function attach(incoming: Exit[], targetId: string, guard?: string, transition?: Partial<ExternalEdgeInput>) {
    for (const { from, guard: previousGuard, kind, name, loopBounds } of incoming) {
      const condition = previousGuard && guard && previousGuard !== guard
        ? `(${previousGuard}) && (${guard})`
        : previousGuard ?? guard;
      edges.push({
        ...transition,
        id: `e${edges.length + 1}`,
        source: from,
        target: targetId,
        ...(condition ? { guard: condition } : {}),
        ...(transition?.interaction ? { interaction: { ...transition.interaction, condition: { ...transition.interaction.condition, localGuard: condition } } } : {}),
        ...(kind ? { kind } : {}),
        ...(name ? { name } : {}),
        ...(loopBounds ? { loopBounds } : {}),
      });
    }
  }
  function visit(node: Behavior, incoming: Exit[], scope: string | null): Exit[] {
    const startsHere = node.kind === 'pseudostate' && node.pseudostateKind === 'initial' ||
      node.kind === 'sequence' && node.items[0]?.kind === 'pseudostate' && node.items[0].pseudostateKind === 'initial';
    if (!incoming.length && !startsHere) return [];
    switch (node.kind) {
      case 'continue':
        return incoming;
      case 'terminate':
        attach(incoming, add('terminate', scope));
        return [];
      case 'sequence':
        return node.items.reduce((exits, item) => visit(item, exits, scope), incoming);
      case 'weakSequence':
        throw new Error('Weak sequencing requires a Sequence Diagram target.');
      case 'fragment': {
        if (!smd && node.operator === 'loop') {
          const mergeId = add('merge', scope);
          const decisionId = add('decision', scope);
          attach(incoming, mergeId);
          attach([{ from: mergeId }], decisionId);
          const loopBounds: LoopBounds | undefined = node.loopBounds
            ? {
                ...(node.loopBounds.min !== undefined ? { min: parseLoopBound(node.loopBounds.min) } : {}),
                ...(node.loopBounds.max !== undefined ? { max: parseLoopBound(node.loopBounds.max) } : {}),
              }
            : undefined;
          const bodyExits = visit(
            node.body,
            [{ from: decisionId, guard: `[${node.guard || 'repeat'}]`, ...(loopBounds ? { loopBounds } : {}) }],
            scope,
          );
          attach(bodyExits, mergeId);
          return [{ from: decisionId, guard: '[else]' }];
        }
        throw new Error(`Fragment "${node.operator}" is not supported for ${smd ? 'State Machine' : 'Activity'} diagrams.`);
      }
      case 'pseudostate': {
        if (!smd) throw new Error(`Explicit ${node.pseudostateKind} pseudostates require a State Machine Diagram target.`);
        const id = add('pseudostate', scope, { pseudostateKind: node.pseudostateKind });
        attach(incoming, id);
        if (node.pseudostateKind === 'terminate') return [];
        if (node.pseudostateKind === 'choice' || node.pseudostateKind === 'junction') {
          return node.branches.flatMap((branch) => visit(branch, [{ from: id }], scope));
        }
        if (node.pseudostateKind === 'fork') {
          return node.branches.flatMap((branch) => visit(branch, [{ from: id }], scope));
        }
        if (node.branches.length) return visit(node.branches[0], [{ from: id }], scope);
        return [{ from: id }];
      }
      case 'region': {
        const regionKind = !smd && (node.regionKind === 'expansion' || node.regionKind === 'interruptible')
          ? node.regionKind
          : (!smd ? 'structured' : undefined);
        const nested = region(scope, node.name, 'composite', {
          ...(node.defer?.length ? { defer: [...node.defer] } : {}),
          ...(node.invariant ? { invariant: node.invariant } : {}),
        }, regionKind, !smd ? node.expansionMode : undefined);
        const bodyExits = visit(node.body, incoming, nested);
        if (!smd && node.interruptHandlers?.length) {
          const handlerExits: Exit[] = [];
          for (const handler of node.interruptHandlers) {
            const acceptId = add('accept', nested, { label: handler.trigger, interaction: handler.trigger });
            const exits = visit(
              handler.body,
              [{ from: acceptId, kind: 'interrupt', name: handler.trigger }],
              scope,
            );
            handlerExits.push(...exits);
          }
          const allExits = [...bodyExits, ...handlerExits];
          if (allExits.length > 1) {
            const mergeId = add('merge', scope);
            attach(allExits, mergeId);
            return [{ from: mergeId }];
          }
          return allExits;
        }
        return bodyExits;
      }
      case 'stateContent': {
        if (!smd) throw new Error('State behavior content requires a State Machine Diagram target.');
        const { leading: leadingOwner, trailing } = stateContentOwner(node.owner);
        const ownerKey = leadingOwner.kind === 'action' ? leadingOwner.name : leadingOwner.target;
        let owner = nodes.find((item) => item.kind === 'action' && item.interaction === ownerKey && item.regionId === scope);
        if (!owner) {
          const context = interaction(project.context, ownerKey);
          const id = add('action', scope, { label: inferredSmd ? '' : context.label ?? ownerKey, interaction: ownerKey, ownerPlaceholder: true });
          owner = nodes.find((item) => item.id === id)!;
        }
        attach(incoming.filter(({ from }) => from !== owner!.id), owner.id);
        const current = owner.behaviors ?? {};
        owner.behaviors = { ...current, [node.phase]: [...(current[node.phase] ?? []), behaviorExpression(node.expression)] };
        return trailing.length
          ? trailing.reduce((exits, item) => visit(item, exits, scope), [{ from: owner.id }])
          : [{ from: owner.id }];
      }
      case 'action':
      case 'reference': {
        const reference = node.kind === 'reference' ? node.target : undefined;
        const key = node.kind === 'action' ? node.name : node.target;
        const context = interaction(project.context, key);
        if ((context.kind && context.kind !== 'action' && !(reference && context.kind === 'call')) || context.inputs || context.outputs) {
          throw new Error(`Interaction ${key} uses unsupported diagram-specific semantics.`);
        }
        const def = Object.hasOwn(library, key) ? library[key] : undefined;
        const label = node.kind === 'reference'
          ? (node.metadata?.behavior.name ?? context.label ?? node.target)
          : (target === 'state-machine' ? node.metadata?.behavior.smdName : undefined) ??
            (inferredSmd ? def?.smd?.smdName : undefined) ?? node.metadata?.behavior.name ?? context.label ?? node.name;
        const ownerPlaceholder = nodes.find((item) => item.kind === 'action' && item.ownerPlaceholder && item.interaction === key && item.regionId === scope);
        let id = ownerPlaceholder?.id;
        if (!id) id = add(reference ? 'call' : 'action', scope, {
          label: inferredSmd && !reference ? '' : label, interaction: key, reference,
          pre: inferredSmd && !reference ? undefined : node.metadata?.wrapper?.pre,
          post: inferredSmd && !reference ? undefined : node.metadata?.wrapper?.post,
        });
        else if (ownerPlaceholder) ownerPlaceholder.ownerPlaceholder = false;
        const guard = node.metadata?.condition?.guard ?? string(context.guard);
        let exits = incoming;
        if (smd && guard && incoming.some(({ from }) => nodes.find((item) => item.id === from)?.kind === 'initial')) {
          const choice = add('decision', scope);
          attach(exits, choice);
          exits = [{ from: choice }];
        }
        // The generated state is the anonymous continuation of this occurrence,
        // not the operation itself. Keep the existing graph endpoints and guard
        // placement; only move ordinary action information onto its incoming edge.
        // References remain actual submachine states, not ordinary interactions.
        let transition: Partial<ExternalEdgeInput> | undefined;
        if (inferredSmd && !reference) {
          const pre = node.metadata?.wrapper?.pre ?? def?.pre;
          const post = node.metadata?.wrapper?.post ?? def?.post;
          // Legacy normalization uses the bare identifier as an implicit
          // specification; it is not a separate effect overriding the library name.
          const parsedSpecification = node.metadata?.behavior.specification;
          const specification = (parsedSpecification !== key ? parsedSpecification : undefined) ?? def?.behavior?.specification;
          const triggers = def?.smd?.triggers;
          const effect = [pre, specification, post].filter(Boolean).join('; ') || undefined;
          transition = { label, sourceInteractionId: key, triggers, effect };
          // Keep the structured representations when supplied, including wrapper
          // order; a plain name plus guard needs no synthetic UML trigger.
          if (pre || post || specification || def?.signature || def?.behavior?.reference || def?.behavior?.expression || def?.smd?.inheritedGuards?.length || triggers?.length) {
            transition.interaction = {
              condition: { triggers: triggers ?? [], inheritedGuards: def?.smd?.inheritedGuards, inheritedSources: def?.smd?.inheritedSources },
              wrapper: { precode: pre, postcode: post },
              behavior: { name: specification ?? label, smdName: node.metadata?.behavior.smdName ?? def?.smd?.smdName, signature: def?.signature, paRef: def?.behavior?.reference, paExpression: def?.behavior?.expression },
            };
          }
        }
        attach(ownerPlaceholder ? exits.filter(({ from }) => from !== id) : exits, id, guard, transition);
        return canContinue(node, definitions) ? [{ from: id }] : [];
      }
      case 'alternative': {
        const head = add('decision', scope);
        attach(incoming, head);
        const exits = node.items.flatMap((item, index) => {
          const branchGuard = node.guards?.[index];
          return visit(item, [{ from: head, ...(branchGuard ? { guard: branchGuard } : {}) }], scope);
        });
        if (!exits.length) return [];
        if (smd && directSmdProjection) return exits;
        const end = add('merge', scope);
        attach(exits, end);
        return [{ from: end }];
      }
      case 'parallel': {
        if (smd) {
          // An orthogonal composite enters each region through its initial
          // pseudostate and completes when every region reaches its final.
          const composite = region(scope, inferredSmd ? undefined : 'Parallel');
          attach(incoming, composite);
          node.items.forEach((item, index) => {
            const branch = region(composite, inferredSmd ? undefined : `Branch ${index + 1}`, 'orthogonal-region');
            const entry = add('initial', branch);
            const leave = visit(item, [{ from: entry }], branch);
            attach(leave, add('complete', branch));
          });
          return [{ from: composite }];
        }
        const head = add('fork', scope);
        attach(incoming, head);
        const exits = node.items.flatMap((item) => visit(item, [{ from: head }], scope));
        const end = add('join', scope);
        attach(exits, end);
        return [{ from: end }];
      }
    }
  }

  const startsWithExplicitInitial = body.kind === 'pseudostate' && body.pseudostateKind === 'initial' ||
    body.kind === 'sequence' && body.items[0]?.kind === 'pseudostate' && body.items[0].pseudostateKind === 'initial';
  const start = startsWithExplicitInitial ? undefined : add('initial', null);
  const exits = visit(body, start ? [{ from: start }] : [], null);
  if (exits.length) attach(exits, add('complete', null));
  const protocol = project.context.protocol === true || project.context.protocolMode === true || project.context.machineKind === 'protocol';
  const meta = { name: project.name, source: project.source, context: project.context, ...(protocol ? { protocol: true } : {}) };
  if (smd) {
    const nodesWithOutgoingEdges = new Set(edges.map(({ source }) => source));
    const smNodes: ExternalNodeInput[] = nodes.map((node) => {
      const { id, label, regionId, interaction: name, post } = node;
      const common = { id, label, regionId, ...(inferredSmd ? {} : { interaction: name }) };
      switch (node.kind) {
        case 'action':
        case 'call':
          return {
            ...common, umlKind: node.reference ? 'submachine' : 'state', behaviors: node.behaviors,
            ...(inferredSmd && !node.reference ? { label: '', anonymous: true } : {}),
            ...(node.reference ? { submachine: { id: node.reference, displayName: node.reference } } : {}),
            // A terminating submachine has no transition on which to show its post.
            ...(post && !nodesWithOutgoingEdges.has(id) ? { behaviors: { exit: [post] } } : {}),
          };
        case 'complete':
          return { ...common, umlKind: 'final' };
        case 'terminate':
          return { ...common, umlKind: 'pseudostate', pseudostateKind: 'terminate' };
        case 'pseudostate':
          return { ...common, umlKind: 'pseudostate', pseudostateKind: node.pseudostateKind };
        case 'accept':
          throw new Error('Accept event actions require an Activity Diagram target.');
        default:
          return { ...common, umlKind: 'pseudostate', pseudostateKind: pseudo[node.kind] };
      }
    });
    const nodesById = new Map(nodes.map((node) => [node.id, node]));
    const smEdges = edges.map((edge) => {
      const post = nodesById.get(edge.source)?.post;
      const pre = nodesById.get(edge.target)?.pre;
      // A shared transition finishes the source action before preparing the target.
      let effect = edge.effect || post || pre;
      if (edge.effect && (post || pre)) {
        effect = [post, edge.effect, pre].filter(Boolean).join('; ');
      } else if (post && pre) {
        const lastPostLine = post.trimEnd().split('\n').at(-1) ?? '';
        // Separate the snippets on a new line if the post may end with a line comment.
        let separator = lastPostLine.endsWith(';') ? ' ' : '; ';
        if (lastPostLine.includes('//')) separator = '\n; ';
        effect = `${post}${separator}${pre}`;
      }
      return effect ? { ...edge, effect } : edge;
    });
    return { ...openExternalGraph({ nodes: smNodes, edges: smEdges, regions, meta, ...(inferredSmd ? { metadata: { smdInferredProjection: true } } : {}) }).doc, format: 'state-machine-diagram' };
  }

  const activity = {
    format: 'activity-diagram-layout',
    version: 2,
    meta,
    nodes: nodes.map(({ id, kind, label, interaction: name, reference, pseudostateKind }) => ({
      id, label, interaction: name, ref: reference,
      type: kind === 'complete' ? 'connector' : kind === 'terminate' ? 'flowFinal' : kind,
      pseudostateKind,
    })),
    edges: edges.map(({ id, source, target: destination, guard, kind, name, loopBounds }) => ({
      id, from: source, to: destination, guard,
      ...(kind ? { kind } : {}),
      ...(name ? { name } : {}),
      ...(loopBounds ? { loopBounds } : {}),
    })),
    regions: regions.map(({ id, label, regionKind, mode }) => ({
      id, label, kind: regionKind ?? 'structured',
      ...(mode ? { mode } : {}),
      members: [
        ...nodes.filter((node) => node.regionId === id).map((node) => node.id),
        ...regions.filter((child) => child.parentId === id).map((child) => child.id),
      ],
    })),
    notes: nodes.filter(({ pre, post }) => pre || post).map(({ id, pre, post }) => ({
      id: `note-${id}`, attachTo: id,
      text: [pre && `pre: ${pre}`, post && `post: ${post}`].filter(Boolean).join('\n'),
    })),
  };
  // Preserve the shared converter's guard field for external consumers. The
  // Activity editor uses label and an implicit lane when rebuilding the graph.
  if (!activity.notes.length || regions.length || nodes.some(n => n.kind === 'pseudostate')) return activity;
  const input = {
    ...activity,
    meta: { ...meta, source: { processAlgebra: project.source, context: project.context }, dataLayout: 'smart' },
    lanes: [{ id: 'main', name: '', implicit: true, order: 0 }],
    nodes: activity.nodes.map(n => ({ ...n, lane: 'main' })),
    edges: activity.edges.map(e => ({ ...e, label: e.guard, kind: 'control' })),
  };
  return { ...input, activityData: { version: 1, graph: dataGraph(input) } };
}
