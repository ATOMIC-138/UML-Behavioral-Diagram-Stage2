import { computeInitialLayout } from '../sequence/layout/layoutEngine.js';
import type { SequenceRawDiagram } from '../sequence/types';
import type { DiagramProcessAlgebra } from '../shared/diagramContract';
import { canContinue, leadingGuard, type Behavior } from './behavior';
import { interaction, record, string } from './source';

const messageTypes: Record<string, string> = {
  sync: 'synchronous', synchronous: 'synchronous', async: 'asynchronous', signal: 'asynchronous',
  asynchronous: 'asynchronous', reply: 'reply', self: 'self', create: 'create',
  delete: 'destroy', destroy: 'destroy', found: 'found', lost: 'lost',
};

// Build each named definition using the existing sequence conversion and layout.
// A failed local definition invalidates the whole conversion, including its callers.
export function sequenceDocument(project: DiagramProcessAlgebra, body: Behavior, definitions: ReadonlyMap<string, Behavior>) {
  const root = buildSequenceDocument(project, body, definitions);
  const catalog: Record<string, ReturnType<typeof buildSequenceDocument>> = {};
  const visited = new Set<string>();
  function resolveReferences(model: ReturnType<typeof buildSequenceDocument>) {
    for (const ref of model.references ?? []) {
      const id = string(ref.targetDiagramId);
      if (!id || visited.has(id)) continue;
      visited.add(id);
      const definition = definitions.get(id);
      if (!definition) continue;
      try {
        const child = buildSequenceDocument({ ...project, name: id }, definition, definitions);
        Object.defineProperty(catalog, id, { value: child, enumerable: true });
        resolveReferences(child);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(`Cannot build SD definition "${id}": ${reason}`, { cause: error });
      }
    }
  }
  resolveReferences(root);
  return Object.keys(catalog).length ? { ...root, interactionDefinitions: catalog } : root;
}

function buildSequenceDocument(project: DiagramProcessAlgebra, body: Behavior, definitions: ReadonlyMap<string, Behavior>) {
  const raw: SequenceRawDiagram = { diagramId: project.name, title: project.name, lifelines: [], messages: [], fragments: [], references: [] };
  const lifelines = new Map<string, { id: string; label?: string; role?: string }>();
  if (Array.isArray(project.context.participants)) {
    for (const entry of project.context.participants) {
      const participant = record(entry);
      const id = string(entry) ?? string(participant.id);
      if (id) lifelines.set(id, { id, label: string(participant.label), role: string(participant.role) });
    }
  }
  function endpoints(name: string) {
    const data = interaction(project.context, name);
    const typeName = string(data.type) ?? 'sync';
    const type = Object.hasOwn(messageTypes, typeName) ? messageTypes[typeName] : undefined;
    const sender = string(data.from) ?? string(data.sender) ?? '';
    const receiver = string(data.to) ?? string(data.receiver) ?? '';
    if (!type || (type !== 'found' && !sender) || (type !== 'lost' && !receiver)) {
      throw new Error(`Sequence Diagram requires sender and receiver information for interaction "${name}".`);
    }
    for (const id of [sender, receiver]) if (id && !lifelines.has(id)) lifelines.set(id, { id });
    return { data, type, sender, receiver };
  }
  function referenceLifelines(name: string): string[] {
    const references = record(project.context.references);
    const explicit = Object.hasOwn(references, name) ? record(references[name]).participants : undefined;
    if (Array.isArray(explicit) && explicit.length) {
      const ids = explicit.map((value) => string(value));
      if (ids.some((id) => !id || !lifelines.has(id))) throw new Error(`Unknown participant in reference "${name}".`);
      return ids as string[];
    }
    function collect(node: Behavior): string[] {
      switch (node.kind) {
        case 'action': {
          const { sender, receiver } = endpoints(node.name);
          return [sender, receiver].filter(Boolean);
        }
        case 'reference':
          return referenceLifelines(node.target);
        case 'sequence':
        case 'weakSequence':
        case 'alternative':
        case 'parallel':
          return node.items.flatMap(collect);
        case 'fragment':
          return collect(node.body);
        case 'region':
          return collect(node.body);
        default:
          return [];
      }
    }
    const definition = definitions.get(name);
    const ids = definition ? [...new Set(collect(definition))] : [];
    if (!ids.length) throw new Error(`Sequence Diagram requires participants for reference "${name}".`);
    return ids;
  }
  const frames = raw.fragments!;
  const refs = raw.references!;
  const pendingRefs: Record<string, unknown>[] = [];
  type Operand = { frameId: string; index: number; members: { kind: string; id: string }[] };
  function visit(node: Behavior, operand?: Operand): void {
    switch (node.kind) {
      case 'action': {
        const { data, type, sender, receiver } = endpoints(node.name);
        const id = `message-${raw.messages.length + 1}`;
        for (const ref of pendingRefs.splice(0)) ref.beforeMessageId = id;
        operand?.members.push({ kind: 'message', id });
        raw.messages.push({
          id, interaction: node.name, sender, receiver, type,
          label: node.metadata?.behavior.name ?? data.label ?? node.metadata?.behavior.specification ?? node.name,
          guard: node.metadata?.condition?.guard ?? string(data.guard),
          side: string(data.side),
        });
        return;
      }
      case 'reference': {
        const supplied = record(record(project.context.references)[node.target]);
        const ref = { id: `ref-${refs.length + 1}`, label: node.target, lifelineIds: referenceLifelines(node.target),
          // Preserve the existing converter's reserved reference row and message order.
          height: 56, ...(definitions.has(node.target) ? { targetDiagramId: node.target } : {}),
          ...Object.fromEntries(['participantBindings', 'arguments', 'returns'].flatMap(key =>
            supplied[key] === undefined ? [] : [[key, structuredClone(supplied[key])]])),
        };
        if (operand) {
          Object.assign(ref, { parentFragmentId: operand.frameId, parentOperandIndex: operand.index });
          operand.members.push({ kind: 'ref', id: ref.id });
        }
        refs.push(ref);
        pendingRefs.push(ref);
        return;
      }
      case 'continue':
      case 'terminate':
        return;
      case 'sequence': {
        // References occupy their own rows. Their ordering relative to messages is retained by the layout anchors.
        if (node.items.some((item) => item.kind === 'reference')) {
          for (const item of node.items) {
            visit(item, operand);
            if (!canContinue(item, definitions)) break;
          }
          return;
        }
        const visited: Behavior[] = [];
        for (const item of node.items) {
          if (item.kind !== 'continue' && item.kind !== 'terminate') visited.push(item);
          if (!canContinue(item, definitions)) break;
        }
        if (visited.length > 1) frame('strict', visited, operand);
        else if (visited[0]) visit(visited[0], operand);
        return;
      }
      case 'weakSequence':
        frame('seq', node.items, operand);
        return;
      case 'fragment':
        frame(
          node.operator,
          [node.body],
          operand,
          undefined,
          node.guard ? [node.guard] : undefined,
          { loopBounds: node.loopBounds, interactions: node.filter },
        );
        return;
      case 'region':
        frame('strict', [node.body], operand, node.name ?? 'Region');
        return;
      case 'alternative': {
        const body = node.items.filter((item) => item.kind !== 'continue');
        if (!node.guards?.some(Boolean) && body.length === 1 && body.length + 1 === node.items.length) {
          frame('opt', body, operand);
        } else {
          frame('alt', node.items, operand, undefined, node.guards);
        }
        return;
      }
      case 'parallel':
        frame('par', node.items, operand);
    }
  }
  function frame(
    type: string,
    items: Behavior[],
    parent?: Operand,
    headerNote?: string,
    explicitGuards?: (string | undefined)[],
    extra?: { loopBounds?: { min?: string; max?: string }; interactions?: string[] },
  ) {
    const id = `frame-${frames.length + 1}`;
    parent?.members.push({ kind: 'fragment', id });
    const refStart = refs.length;
    const isFilter = type === 'ignore' || type === 'consider';
    const filterNote = isFilter && extra?.interactions?.length ? `{${extra.interactions.join(', ')}}` : undefined;
    const frameData: Record<string, unknown> = {
      id,
      parentId: parent?.frameId ?? null,
      parentOperandIndex: parent?.index,
      type,
      headerNote: filterNote ?? headerNote,
      origin: 'generated',
      messageIds: [] as string[],
      operands: [] as { messageIds: string[]; guard?: string; members: Operand['members'] }[],
      ...(extra?.loopBounds ? { loopBounds: { ...extra.loopBounds } } : {}),
      ...(extra?.interactions?.length ? { interactions: [...extra.interactions] } : {}),
    };
    const messageIds = frameData.messageIds as string[];
    const operands = frameData.operands as { messageIds: string[]; guard?: string; members: Operand['members'] }[];
    frames.push(frameData);
    for (const [index, item] of items.entries()) {
      const start = raw.messages.length;
      const members: Operand['members'] = [];
      visit(item, { frameId: id, members, index });
      const operandMessageIds = raw.messages.slice(start).map((message) => String(message.id));
      messageIds.push(...operandMessageIds);
      const guard = explicitGuards?.[index] ?? leadingGuard(item);
      operands.push({
        messageIds: operandMessageIds, members,
        ...(type === 'alt' || type === 'opt' || type === 'loop' || type === 'break' || type === 'assert' ? { guard } : {}),
      });
    }
    if (!messageIds.length && refs.length === refStart) throw new Error(`A message-free ${type} frame cannot be displayed in the Sequence Diagram.`);
  }
  visit(body);
  raw.lifelines = [...lifelines.values()];
  if (!raw.lifelines.length || (!raw.messages.length && !refs.length)) {
    throw new Error('The converted process has no messages or references to render.');
  }
  return {
    ...computeInitialLayout(raw), format: 'sequence-diagram', version: 1,
    meta: { name: project.name, source: project.source, context: project.context },
  };
}
