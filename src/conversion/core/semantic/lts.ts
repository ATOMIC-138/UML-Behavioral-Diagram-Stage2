import type { ConversionDocument, ProcessNode } from "../converters/conversion-model";
import type { ExpressionNode, ProgramNode } from "../language/ast";
import type { DiagramType, SourceSpan } from "../shared/types";

/** Bounded traces in the shared symbolic LTS model. Guards remain labels. */
export interface LtsResult {
  status: "complete" | "inconclusive";
  traces: string[];
  reason?: string;
}

interface ParallelTurn {
  kind: "ParallelTurn";
  branches: ParallelBranch[];
  baseRefs: string[];
  selectedIndex?: number;
}
interface ParallelBranch { config: Config; refs: string[] }
interface ReferenceReturn {
  kind: "ReferenceReturn";
  target: string;
}
type ConfigItem = ExpressionNode | ParallelTurn | ReferenceReturn;
type Config = ConfigItem[];
interface State { config: Config; trace: string[]; refs: string[] }

const emptySpan: SourceSpan = {
  start: { offset: 0, line: 1, column: 1 },
  end: { offset: 0, line: 1, column: 1 },
};

export function enumerateTraces(
  program: ProgramNode,
  entry?: string,
  limit = 2048,
  interactionParticipants?: Record<string, string[]>,
): LtsResult {
  const equations = new Map(program.equations.map((equation) => [equation.name, equation.expression]));
  const root = entry ? equations.get(entry) : program.equations[0]?.expression;
  if (!root) return { status: "inconclusive", traces: [], reason: "No entry equation." };
  const queue: State[] = [{ config: [root], trace: [], refs: [] }];
  const traces = new Set<string>();
  let explored = 0;
  const incomplete = (reason: string): LtsResult => ({ status: "inconclusive", traces: [...traces].sort(), reason });
  while (queue.length) {
    const current = queue.shift()!;
    if (++explored > limit) return incomplete("LTS state limit exceeded.");
    if (!current.config.length) { traces.add(JSON.stringify(current.trace)); continue; }
    const [head, ...tail] = current.config;
    const enqueue = (next: ConfigItem[], label?: string, refs = current.refs) => queue.push({
      config: [...next, ...tail],
      trace: label === undefined ? current.trace : [...current.trace, label],
      refs,
    });

    if (head.kind === "ReferenceReturn") {
      const refs = current.refs.filter((target) => target !== head.target);
      const turnIndex = tail.findIndex((item) => item.kind === "ParallelTurn");
      if (turnIndex >= 0 && tail.slice(0, turnIndex).every((item) => item.kind === "ReferenceReturn")) {
        const turn = tail[turnIndex] as ParallelTurn;
        const selectedIndex = turn.selectedIndex;
        const branches = turn.branches.map((branch, index) => index === selectedIndex
          ? { ...branch, refs: refs.slice(turn.baseRefs.length) }
          : branch);
        queue.push({
          config: [...tail.slice(0, turnIndex), { ...turn, branches }, ...tail.slice(turnIndex + 1)],
          trace: current.trace,
          refs,
        });
      } else enqueue([], undefined, refs);
      continue;
    }
    if (head.kind === "ParallelTurn") {
      if (head.branches.length > 8) return incomplete("Parallel branch limit exceeded.");
      const active = head.branches.filter((branch) => branch.config.length > 0);
      if (!active.length) {
        queue.push({ config: tail, trace: current.trace, refs: head.baseRefs });
        continue;
      }
      for (let index = 0; index < head.branches.length; index += 1) {
        const branch = head.branches[index];
        if (!branch.config.length) continue;
        const branches = head.branches.map((item, branchIndex) => branchIndex === index
          ? { ...item, config: item.config.slice(1) }
          : item);
        queue.push({
          config: [branch.config[0], { ...head, branches, selectedIndex: index }, ...tail],
          trace: current.trace,
          refs: [...head.baseRefs, ...branch.refs],
        });
      }
      continue;
    }

    switch (head.kind) {
      case "Interaction": enqueue([], head.name); break;
      case "AugmentedInteraction": enqueue([], `${head.name}|${JSON.stringify(head.metadata)}`); break;
      case "Continuation": enqueue([], head.marker ?? "C"); break;
      case "WeakSequence": {
        const participants = head.interactions.map((interaction) => interactionParticipants?.[interaction.name]);
        if (participants.some((members) => members === undefined)) {
          return incomplete("Weak-sequence participant membership is missing.");
        }
        if (head.interactions.length > 8) return incomplete("Weak-sequence interaction limit exceeded.");
        const orders = weakSequenceOrderIndexes(participants as string[][]);
        if (!orders) return incomplete("Weak-sequence linearization limit exceeded.");
        for (const indexes of orders) {
          const order = indexes.map((index) => head.interactions[index]);
          const sequence: ExpressionNode = order.length === 1
            ? order[0]
            : { kind: "Sequence", elements: order, span: head.span };
          enqueue([sequence]);
        }
        break;
      }
      case "Terminal": {
        const turnIndex = tail.findIndex((item) => item.kind === "ParallelTurn");
        const turn = turnIndex >= 0 ? tail[turnIndex] as ParallelTurn : undefined;
        if (turn && tail.slice(0, turnIndex).every((item) => item.kind === "ReferenceReturn")) {
          const selectedIndex = turn.selectedIndex ?? 0;
          const branches = turn.branches.map((branch, index) => index === selectedIndex
            ? { ...branch, config: [], refs: [] }
            : branch);
          queue.push({
            config: [{ ...turn, branches }, ...tail.slice(turnIndex + 1)],
            trace: [...current.trace, head.marker],
            refs: turn.baseRefs,
          });
        } else traces.add(JSON.stringify([...current.trace, head.marker]));
        break;
      }
      case "Parenthesized": enqueue([head.expression]); break;
      case "Region": {
        if (head.attributes.some((attribute) => attribute.kind !== "name")) return incomplete("Region defer/invariant semantics are not modeled.");
        enqueue([head.expression]);
        break;
      }
      case "Sequence":
      case "ContinuationChain": {
        if (head.kind === "ContinuationChain" && head.elements[0]?.kind === "Fork" && head.elements[1]?.kind === "Join") {
          enqueue([{ kind: "Parallel", branches: head.elements[0].branches, span: head.span }, ...head.elements.slice(2)]);
          break;
        }
        if (head.kind === "ContinuationChain" && head.elements.length > 1) {
          if (head.elements.some((element) => element.kind !== "Interaction" && element.kind !== "AugmentedInteraction")) {
            return incomplete("Continuation chains with non-interaction elements are not modeled.");
          }
          const interactions = head.elements as Array<Extract<ExpressionNode, { kind: "Interaction" | "AugmentedInteraction" }>>;
          const participants = interactions.map((interaction) => interactionParticipants?.[interaction.name]);
          if (participants.some((members) => members === undefined)) {
            return incomplete("Continuation-chain participant membership is missing.");
          }
          const orders = weakSequenceOrderIndexes(participants as string[][]);
          if (!orders) return incomplete("Continuation-chain linearization limit exceeded.");
          for (const indexes of orders) {
            const elements = indexes.map((index) => interactions[index]);
            const sequence: ExpressionNode = { kind: "Sequence", elements, span: head.span };
            enqueue([sequence]);
          }
          break;
        }
        const turnIndex = tail.findIndex((item) => item.kind === "ParallelTurn");
        const turn = turnIndex >= 0 ? tail[turnIndex] as ParallelTurn : undefined;
        if (turn && tail.slice(0, turnIndex).every((item) => item.kind === "ReferenceReturn") && head.elements.length > 1) {
          const selectedIndex = turn.selectedIndex ?? 0;
          const branches = turn.branches.map((branch, index) => index === selectedIndex
            ? { ...branch, config: [...head.elements.slice(1), ...tail.slice(0, turnIndex), ...branch.config], refs: current.refs.slice(turn.baseRefs.length) }
            : branch);
          queue.push({ config: [head.elements[0], { ...turn, branches }, ...tail.slice(turnIndex + 1)], trace: current.trace, refs: current.refs });
        } else enqueue([...head.elements]);
        break;
      }
      case "Alternative": {
        const guards = head.guards ?? [];
        const turnIndex = tail.findIndex((item) => item.kind === "ParallelTurn");
        const turn = turnIndex >= 0 ? tail[turnIndex] as ParallelTurn : undefined;
        head.branches.forEach((branch, index) => {
          const guard = guards[index];
          const label = guard && guard !== "-" && !branchCarriesGuard(branch, guard) ? `guard:${guard}` : undefined;
          if (turn && tail.slice(0, turnIndex).every((item) => item.kind === "ReferenceReturn")) {
            const selectedIndex = turn.selectedIndex ?? 0;
            const branches = turn.branches.map((items, branchIndex) => branchIndex === selectedIndex
              ? { ...items, config: [branch, ...tail.slice(0, turnIndex), ...items.config], refs: current.refs.slice(turn.baseRefs.length) }
              : items);
            queue.push({ config: [{ ...turn, branches }, ...tail.slice(turnIndex + 1)], trace: label === undefined ? current.trace : [...current.trace, label], refs: current.refs });
          } else enqueue([branch], label);
        });
        break;
      }
      case "Parallel": {
        if (head.branches.length > 8) return incomplete("Parallel branch limit exceeded.");
        enqueue([{
          kind: "ParallelTurn",
          branches: head.branches.map((branch) => ({ config: [branch], refs: [] })),
          baseRefs: current.refs,
        }]);
        break;
      }
      case "Reference": {
        const target = equations.get(head.target);
        if (!target) return incomplete(`Unresolved reference ${head.target}.`);
        if (current.refs.includes(head.target)) return incomplete(`Recursive reference ${head.target}.`);
        queue.push({ config: [target, { kind: "ReferenceReturn", target: head.target }, ...tail], trace: current.trace, refs: [...current.refs, head.target] });
        break;
      }
      default: return incomplete(`Unsupported LTS construct ${head.kind}.`);
    }
  }
  return { status: "complete", traces: [...traces].sort() };
}

function branchCarriesGuard(node: ExpressionNode, guard: string): boolean {
  switch (node.kind) {
    case "AugmentedInteraction": return node.metadata.condition?.guard === guard;
    case "Parenthesized": return branchCarriesGuard(node.expression, guard);
    case "Sequence":
    case "ContinuationChain": return node.elements[0] ? branchCarriesGuard(node.elements[0], guard) : false;
    case "Region": return branchCarriesGuard(node.expression, guard);
    default: return false;
  }
}

export function weakSequenceOrderIndexes(participants: string[][], limit = 2048): number[][] | null {
  const orders: number[][] = [];
  let overflow = false;
  const visit = (remaining: number[], order: number[]) => {
    if (orders.length >= limit) { overflow = true; return; }
    if (!remaining.length) {
      orders.push(order);
      return;
    }
    for (const candidate of remaining) {
      const blocked = remaining.some((prior) => prior < candidate &&
        participants[prior].some((participant) => participants[candidate].includes(participant)));
      if (blocked) continue;
      visit(remaining.filter((index) => index !== candidate), [...order, candidate]);
    }
  };
  visit(participants.map((_, index) => index), []);
  return overflow ? null : orders;
}

function fromProcessNode(node: ProcessNode): ExpressionNode | null {
  const children = (items: ProcessNode[]): ExpressionNode[] | null => {
    const converted = items.map(fromProcessNode);
    return converted.some((item) => item === null) ? null : converted as ExpressionNode[];
  };
  switch (node.kind) {
    case "interaction": return node.metadata
      ? { kind: "AugmentedInteraction", name: node.name, metadata: node.metadata, span: emptySpan }
      : { kind: "Interaction", name: node.name, span: emptySpan };
    case "continuation": return { kind: "Continuation", ...(node.marker ? { marker: node.marker } : {}), span: emptySpan };
    case "terminal": return { kind: "Terminal", marker: node.marker, span: emptySpan };
    case "reference": return { kind: "Reference", target: node.target, targetSpan: emptySpan, span: emptySpan };
    case "sequence": {
      const elements = children(node.elements);
      return elements ? { kind: "Sequence", elements, span: emptySpan } : null;
    }
    case "continuation_chain": {
      const elements = children(node.elements);
      return elements ? { kind: "ContinuationChain", elements, span: emptySpan } : null;
    }
    case "alternative": {
      const branches = children(node.branches);
      return branches ? { kind: "Alternative", branches, span: emptySpan } : null;
    }
    case "parallel": {
      const branches = children(node.branches);
      return branches ? { kind: "Parallel", branches, span: emptySpan } : null;
    }
    case "region": {
      const expression = fromProcessNode(node.expression);
      return expression ? { kind: "Region", attributes: node.attributes.map((attribute) => ({ ...attribute, span: emptySpan })), expression, span: emptySpan } : null;
    }
    case "extension": {
      if (node.construct !== "weak_sequence" || node.payload?.construct !== "weak_sequence") return null;
      const interactions = children(node.payload.interactions);
      if (!interactions || interactions.some((item) => item.kind !== "Interaction" && item.kind !== "AugmentedInteraction")) return null;
      return { kind: "WeakSequence", interactions: interactions as Array<Extract<ExpressionNode, { kind: "Interaction" | "AugmentedInteraction" }>>, span: emptySpan };
    }
    case "fork": {
      const branches = children(node.branches);
      return branches ? { kind: "Fork", branches, span: emptySpan } : null;
    }
    case "join": return { kind: "Join", span: emptySpan };
  }
}

export function compareConversionTraces(
  document: ConversionDocument,
  target: ProgramNode,
  entry?: string,
  sourceForm?: DiagramType,
  targetForm?: DiagramType,
) {
  const equations = document.equations.map((equation) => {
    const expression = fromProcessNode(equation.expression);
    return expression ? { kind: "Equation" as const, name: equation.name, nameSpan: emptySpan, expression, span: emptySpan } : null;
  });
  if (equations.some((equation) => equation === null)) {
    const unavailable: LtsResult = { status: "inconclusive", traces: [], reason: "Source contains a construct outside the common LTS fragment." };
    return { equivalent: null, source: unavailable, target: enumerateTraces(target, entry, 2048, document.interactionParticipants) };
  }
  const source: ProgramNode = { kind: "Program", equations: equations as NonNullable<(typeof equations)[number]>[], span: emptySpan };
  const comparison = tracesEquivalent(source, target, entry, document.interactionParticipants);
  const sameForm = sourceForm !== undefined && sourceForm === targetForm;
  if (comparison.equivalent === null &&
      (sameForm || [comparison.source.reason, comparison.target.reason].some((reason) => reason?.startsWith("Recursive reference"))) &&
      sameEquationStructure(source, target, entry, sameForm, sourceForm)) {
    return { ...comparison, equivalent: true };
  }
  return comparison;
}

function sameEquationStructure(source: ProgramNode, target: ProgramNode, entry: string | undefined, sameForm: boolean, form?: DiagramType): boolean {
  const left = new Map(source.equations.map((equation) => [equation.name, commonStructure(equation.expression, sameForm, form)]));
  const right = new Map(target.equations.map((equation) => [equation.name, commonStructure(equation.expression, sameForm, form)]));
  const names = entry ? [entry] : [...left.keys()];
  if (!entry && (left.size !== right.size || [...left.keys()].some((name) => !right.has(name)))) return false;
  return names.every((name) => {
    const a = left.get(name);
    const b = right.get(name);
    return a !== null && b !== null && a !== undefined && b !== undefined && JSON.stringify(a) === JSON.stringify(b);
  });
}

function commonStructure(node: ExpressionNode, sameForm: boolean, form?: DiagramType): unknown | null {
  switch (node.kind) {
    case "Parenthesized": return commonStructure(node.expression, sameForm, form);
    case "Interaction": return ["interaction", node.name];
    case "AugmentedInteraction": return ["augmented", node.name, node.metadata];
    case "Continuation": return ["continuation", node.marker ?? "C"];
    case "Terminal": return ["terminal", node.marker];
    case "Reference": return ["reference", node.target];
    case "Sequence": {
      const elements = node.elements.map((element) => commonStructure(element, sameForm, form));
      return elements.some((item) => item === null) ? null : ["sequence", elements];
    }
    case "Region": {
      if (!sameForm && node.attributes.some((attribute) => attribute.kind !== "name")) return null;
      const expression = commonStructure(node.expression, sameForm, form);
      const attributes = node.attributes.map((attribute) => {
        switch (attribute.kind) {
          case "name": return ["name", attribute.value];
          case "defer": return ["defer", attribute.events];
          case "invariant": return ["invariant", attribute.condition];
        }
      });
      return expression === null ? null : ["region", attributes, expression];
    }
    case "WeakSequence": {
      if (!sameForm || form !== "SD") return null;
      const interactions = node.interactions.map((interaction) => commonStructure(interaction, sameForm, form));
      return interactions.some((item) => item === null) ? null : ["weakSequence", interactions];
    }
    case "ContinuationChain": {
      if (!sameForm) return null;
      const elements = node.elements.map((element) => commonStructure(element, sameForm, form));
      return elements.some((item) => item === null) ? null : ["continuationChain", elements];
    }
    case "Alternative":
    case "Parallel": {
      if (!sameForm && (node.kind !== "Alternative" || !node.branches.every((branch) => branchGuard(branch) !== undefined))) return null;
      const branches = node.branches.map((branch) => commonStructure(branch, sameForm, form));
      return branches.some((branch) => branch === null) ? null : [node.kind, branches];
    }
    case "Fork": {
      if (!sameForm || form !== "AD") return null;
      const branches = node.branches.map((branch) => commonStructure(branch, sameForm, form));
      return branches.some((branch) => branch === null) ? null : ["fork", branches];
    }
    case "Join": return sameForm && form === "AD" ? ["join", node.condition ?? null] : null;
    case "CombinedFragment":
    case "Pseudostate":
    case "StateBehavior":
    case "InterruptRegion": return null;
  }
}

function branchGuard(node: ExpressionNode): string | undefined {
  switch (node.kind) {
    case "AugmentedInteraction": return node.metadata.condition?.guard;
    case "Parenthesized": return branchGuard(node.expression);
    case "Sequence":
    case "ContinuationChain": return node.elements[0] ? branchGuard(node.elements[0]) : undefined;
    case "Region": return branchGuard(node.expression);
    default: return undefined;
  }
}

export function tracesEquivalent(source: ProgramNode, target: ProgramNode, entry?: string, interactionParticipants?: Record<string, string[]>) {
  const sourceNames = source.equations.map(({ name }) => name);
  const targetNames = target.equations.map(({ name }) => name);
  if (!entry && (sourceNames.length !== targetNames.length || sourceNames.some((name) => !targetNames.includes(name)))) {
    return {
      equivalent: false,
      source: { status: "complete" as const, traces: sourceNames.slice().sort() },
      target: { status: "complete" as const, traces: targetNames.slice().sort() },
    };
  }
  const names = entry ? [entry] : sourceNames;
  const collect = (program: ProgramNode): LtsResult => {
    const all: string[] = [];
    for (const name of names) {
      const result = enumerateTraces(program, name, 2048, interactionParticipants);
      if (result.status !== "complete") return result;
      all.push(...result.traces.map((trace) => JSON.stringify([name, trace])));
    }
    return { status: "complete", traces: all.sort() };
  };
  const left = collect(source);
  const right = collect(target);
  if (left.status !== "complete" || right.status !== "complete") return { equivalent: null, source: left, target: right };
  return { equivalent: JSON.stringify(left.traces) === JSON.stringify(right.traces), source: left, target: right };
}
