import { openExternalGraph } from '../editor/session';
import type { DiagramProcessAlgebra } from '../shared/diagramContract';
import type { ExternalEdgeInput, ExternalNodeInput, ExternalRegionInput, PseudostateKind, StateBehaviors } from '../types/graph';
import { behaviorExpression, canContinue, type Behavior } from './behavior';
import { interaction, string } from './source';
import { dataGraph } from '../activity/semanticData';

type NodeKind = 'action' | 'call' | 'initial' | 'complete' | 'terminate' | 'decision' | 'merge' | 'fork' | 'join' | 'pseudostate';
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
}
interface Exit {
  from: string;
  guard?: string;
}
const pseudo: Record<'initial' | 'decision' | 'merge' | 'fork' | 'join', PseudostateKind> = {
  initial: 'initial', decision: 'choice', merge: 'junction', fork: 'fork', join: 'join',
};

export function flowDocument(
  project: DiagramProcessAlgebra, body: Behavior, definitions: ReadonlyMap<string, Behavior>, target: 'state-machine' | 'activity', directSmdProjection = false,
) {
  const smd = target === 'state-machine';
  const nodes: FlowNode[] = [];
  const edges: (ExternalEdgeInput & { id: string })[] = [];
  const regions: FlowRegion[] = [];
  function add(kind: NodeKind, regionId: string | null, details: Partial<FlowNode> = {}): string {
    const id = `n${nodes.length + 1}`;
    nodes.push({ id, kind, regionId, ...details });
    return id;
  }
  function region(parentId: string | null, label?: string, role: FlowRegion['role'] = 'composite', behaviors?: FlowRegion['behaviors']): string {
    const id = `r${regions.length + 1}`;
    regions.push({ id, label, parentId, role, ...(behaviors ? { behaviors } : {}), ...(label ? {} : { anonymous: true }) });
    return id;
  }
  function attach(incoming: Exit[], targetId: string, guard?: string) {
    for (const { from, guard: previousGuard } of incoming) {
      const condition = previousGuard && guard ? `(${previousGuard}) && (${guard})` : previousGuard ?? guard;
      edges.push({ id: `e${edges.length + 1}`, source: from, target: targetId, ...(condition ? { guard: condition } : {}) });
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
        const nested = region(scope, node.name, 'composite', {
          ...(node.defer?.length ? { defer: [...node.defer] } : {}),
          ...(node.invariant ? { invariant: node.invariant } : {}),
        });
        return visit(node.body, incoming, nested);
      }
      case 'stateContent': {
        if (!smd) throw new Error('State behavior content requires a State Machine Diagram target.');
        const ownerKey = node.owner.kind === 'action' ? node.owner.name : node.owner.kind === 'reference' ? node.owner.target : undefined;
        if (!ownerKey) throw new Error('State behavior owner must resolve to an interaction or process reference.');
        let owner = nodes.find((item) => item.kind === 'action' && item.interaction === ownerKey && item.regionId === scope);
        if (!owner) {
          const context = interaction(project.context, ownerKey);
          const id = add('action', scope, { label: context.label ?? ownerKey, interaction: ownerKey, ownerPlaceholder: true });
          owner = nodes.find((item) => item.id === id)!;
        }
        attach(incoming.filter(({ from }) => from !== owner!.id), owner.id);
        const current = owner.behaviors ?? {};
        owner.behaviors = { ...current, [node.phase]: [...(current[node.phase] ?? []), behaviorExpression(node.expression)] };
        return [{ from: owner.id }];
      }
      case 'action':
      case 'reference': {
        const reference = node.kind === 'reference' ? node.target : undefined;
        const key = node.kind === 'action' ? node.name : node.target;
        const context = interaction(project.context, key);
        if ((context.kind && context.kind !== 'action' && !(reference && context.kind === 'call')) || context.inputs || context.outputs) {
          throw new Error(`Interaction ${key} uses unsupported diagram-specific semantics.`);
        }
        const label = node.kind === 'reference'
          ? (node.metadata?.behavior.name ?? context.label ?? node.target)
          : (target === 'state-machine' ? node.metadata?.behavior.smdName : undefined) ??
            node.metadata?.behavior.name ?? context.label ?? node.name;
        const ownerPlaceholder = nodes.find((item) => item.kind === 'action' && item.ownerPlaceholder && item.interaction === key && item.regionId === scope);
        let id = ownerPlaceholder?.id;
        if (!id) id = add(reference ? 'call' : 'action', scope, {
          label, interaction: key, reference, pre: node.metadata?.wrapper?.pre, post: node.metadata?.wrapper?.post,
        });
        else if (ownerPlaceholder) ownerPlaceholder.ownerPlaceholder = false;
        const guard = node.metadata?.condition?.guard ?? string(context.guard);
        let exits = incoming;
        if (smd && guard && incoming.some(({ from }) => nodes.find((item) => item.id === from)?.kind === 'initial')) {
          const choice = add('decision', scope);
          attach(exits, choice);
          exits = [{ from: choice }];
        }
        attach(ownerPlaceholder ? exits.filter(({ from }) => from !== id) : exits, id, guard);
        return canContinue(node, definitions) ? [{ from: id }] : [];
      }
      case 'alternative': {
        const head = add('decision', scope);
        attach(incoming, head);
        const exits = node.items.flatMap((item) => visit(item, [{ from: head }], scope));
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
          const composite = region(scope, 'Parallel');
          attach(incoming, composite);
          node.items.forEach((item, index) => {
            const branch = region(composite, `Branch ${index + 1}`, 'orthogonal-region');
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
      const common = { id, label, regionId, interaction: name };
      switch (node.kind) {
        case 'action':
        case 'call':
          return {
            ...common, umlKind: node.reference ? 'submachine' : 'state', behaviors: node.behaviors,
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
        default:
          return { ...common, umlKind: 'pseudostate', pseudostateKind: pseudo[node.kind] };
      }
    });
    const nodesById = new Map(nodes.map((node) => [node.id, node]));
    const smEdges = edges.map((edge) => {
      const post = nodesById.get(edge.source)?.post;
      const pre = nodesById.get(edge.target)?.pre;
      // A shared transition finishes the source action before preparing the target.
      let effect = post || pre;
      if (post && pre) {
        const lastPostLine = post.trimEnd().split('\n').at(-1) ?? '';
        // Separate the snippets on a new line if the post may end with a line comment.
        let separator = lastPostLine.endsWith(';') ? ' ' : '; ';
        if (lastPostLine.includes('//')) separator = '\n; ';
        effect = `${post}${separator}${pre}`;
      }
      return effect ? { ...edge, effect } : edge;
    });
    return { ...openExternalGraph({ nodes: smNodes, edges: smEdges, regions, meta }).doc, format: 'state-machine-diagram' };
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
    edges: edges.map(({ id, source, target: destination, guard }) => ({ id, from: source, to: destination, guard })),
    regions: regions.map(({ id, label }) => ({
      id, label, kind: 'structured',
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
