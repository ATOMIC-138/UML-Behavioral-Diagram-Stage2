import { openExternalGraph } from '../editor/session';
import type { DiagramProcessAlgebra } from '../shared/diagramContract';
import type { ExternalEdgeInput, ExternalNodeInput, ExternalRegionInput, PseudostateKind } from '../types/graph';
import { canContinue, type Behavior } from './behavior';
import { interaction, string } from './source';

type NodeKind = 'action' | 'call' | 'initial' | 'complete' | 'terminate' | 'decision' | 'merge' | 'fork' | 'join';
interface FlowNode {
  id: string;
  kind: NodeKind;
  label?: string;
  regionId: string | null;
  interaction?: string;
  reference?: string;
  pre?: string;
  post?: string;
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
  project: DiagramProcessAlgebra, body: Behavior, definitions: ReadonlyMap<string, Behavior>, target: 'state-machine' | 'activity',
) {
  const smd = target === 'state-machine';
  const nodes: FlowNode[] = [];
  const edges: ExternalEdgeInput[] = [];
  const regions: FlowRegion[] = [];
  function add(kind: NodeKind, regionId: string | null, details: Partial<FlowNode> = {}): string {
    const id = `n${nodes.length + 1}`;
    nodes.push({ id, kind, regionId, ...details });
    return id;
  }
  function region(parentId: string | null, label?: string, role: FlowRegion['role'] = 'composite'): string {
    const id = `r${regions.length + 1}`;
    regions.push({ id, label, parentId, role });
    return id;
  }
  function attach(incoming: Exit[], targetId: string, guard?: string) {
    for (const { from, guard: previousGuard } of incoming) {
      const condition = previousGuard && guard ? `(${previousGuard}) && (${guard})` : previousGuard ?? guard;
      edges.push({ id: `e${edges.length + 1}`, source: from, target: targetId, ...(condition ? { guard: condition } : {}) });
    }
  }
  function visit(node: Behavior, incoming: Exit[], scope: string | null): Exit[] {
    if (incoming.length === 0) return [];
    switch (node.kind) {
      case 'continue':
        return incoming;
      case 'terminate':
        attach(incoming, add('terminate', scope));
        return [];
      case 'sequence':
        return node.items.reduce((exits, item) => visit(item, exits, scope), incoming);
      case 'region': {
        const nested = region(scope, node.name || 'Region');
        return visit(node.body, incoming, nested);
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
        const id = add(reference ? 'call' : 'action', scope, {
          label, interaction: key, reference, pre: node.metadata?.wrapper?.pre, post: node.metadata?.wrapper?.post,
        });
        const guard = node.metadata?.condition?.guard ?? string(context.guard);
        let exits = incoming;
        if (smd && guard && incoming.some(({ from }) => nodes.find((item) => item.id === from)?.kind === 'initial')) {
          const choice = add('decision', scope);
          attach(exits, choice);
          exits = [{ from: choice }];
        }
        attach(exits, id, guard);
        return canContinue(node, definitions) ? [{ from: id }] : [];
      }
      case 'alternative': {
        const head = add('decision', scope);
        attach(incoming, head);
        const exits = node.items.flatMap((item) => visit(item, [{ from: head }], scope));
        if (!exits.length) return [];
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

  const start = add('initial', null);
  const exits = visit(body, [{ from: start }], null);
  if (exits.length) attach(exits, add('complete', null));
  const meta = { name: project.name, source: project.source, context: project.context };
  if (smd) {
    const nodesWithOutgoingEdges = new Set(edges.map(({ source }) => source));
    const smNodes: ExternalNodeInput[] = nodes.map((node) => {
      const { id, label, regionId, interaction: name, post } = node;
      const common = { id, label, regionId, interaction: name };
      switch (node.kind) {
        case 'action':
        case 'call':
          return {
            ...common, umlKind: node.reference ? 'submachine' : 'state',
            ...(node.reference ? { submachine: { id: node.reference, displayName: node.reference } } : {}),
            // A terminating submachine has no transition on which to show its post.
            ...(post && !nodesWithOutgoingEdges.has(id) ? { behaviors: { exit: [post] } } : {}),
          };
        case 'complete':
          return { ...common, umlKind: 'final' };
        case 'terminate':
          return { ...common, umlKind: 'pseudostate', pseudostateKind: 'terminate' };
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

  return {
    format: 'activity-diagram-layout',
    version: 2,
    meta,
    nodes: nodes.map(({ id, kind, label, interaction: name, reference }) => ({
      id, label, interaction: name, ref: reference,
      type: kind === 'complete' ? 'connector' : kind === 'terminate' ? 'flowFinal' : kind,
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
}
