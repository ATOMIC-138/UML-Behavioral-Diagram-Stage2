import type { AugmentedInteraction } from '../types/transitionLabel';
import { inspectInteraction } from './behaviorMenuModel';
import type { Point } from '../types/graph';
import type { Box } from './geometry';

const CONDITION_LEFT = -64;
const CONDITION_WIDTH = 67;
const ACTION_LEFT = 7;
const ACTION_WIDTH = 49;
const LABEL_HALF_HEIGHT = 9;
const NODE_CLEARANCE = 3;

function display(value: string | undefined): string {
  return value?.trim() ? value : '-';
}

/** Anchor the labels to the longest rendered segment, including on redirected edges. */
function labelAnchor(points: Point[]): Point {
  let anchor = points[0];
  let longest = -1;
  for (let index = 1; index < points.length; index++) {
    const start = points[index - 1];
    const end = points[index];
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    if (length > longest) {
      longest = length;
      anchor = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
    }
  }
  return anchor;
}

/** Keep the labels near the route while clearing state boxes and collapsed proxies. */
function labelY(anchor: Point, nodes: readonly Box[]): number {
  const left = anchor.x + CONDITION_LEFT - NODE_CLEARANCE;
  const right = anchor.x + ACTION_LEFT + ACTION_WIDTH + NODE_CLEARANCE;
  const clearance = LABEL_HALF_HEIGHT + NODE_CLEARANCE;
  const nearby = nodes.filter((node) => node.x < right && node.x + node.width > left);
  const preferred = anchor.y - 14;
  const candidates = [
    preferred,
    anchor.y + 14,
    ...nearby.flatMap((node) => [node.y - clearance, node.y + node.height + clearance]),
  ];
  candidates.sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred));
  return candidates.find((y) => nearby.every((node) =>
    y + clearance <= node.y || y - clearance >= node.y + node.height,
  )) ?? preferred;
}

export function TransitionInspectionLabels({
  interaction,
  points,
  nodes,
}: {
  interaction: AugmentedInteraction;
  points: Point[];
  nodes: readonly Box[];
}) {
  const { condition } = interaction;
  const action = inspectInteraction(interaction);
  const inherited = condition?.inheritedGuards?.filter((value) => value.trim()) ?? [];
  const conditionLines = [
    `Trigger: ${display(condition.triggers.join(', '))}`,
    `Guard: ${display(condition.localGuard)}`,
  ];
  if (inherited.length > 0) {
    conditionLines.push('Inherited enabling conditions:', ...inherited.map((value) => `• ${value}`));
  }
  const actionLines = [
    `Precode: ${display(action?.precode)}`,
    `Name: ${display(action?.name)}`,
    `Behavior: ${display(action?.behavior)}`,
    `Postcode: ${display(action?.postcode)}`,
  ];
  const anchor = labelAnchor(points);

  return (
    <g className="transition-inspection-labels" transform={`translate(${anchor.x} ${labelY(anchor, nodes)})`}>
      <g data-transition-label="condition">
        <title>{conditionLines.join('\n')}</title>
        <rect x={CONDITION_LEFT} y={-LABEL_HALF_HEIGHT} width={CONDITION_WIDTH} height={2 * LABEL_HALF_HEIGHT} rx={4} />
        <text x={CONDITION_LEFT + CONDITION_WIDTH / 2}>Condition</text>
      </g>
      <g data-transition-label="action">
        <title>{actionLines.join('\n')}</title>
        <rect x={ACTION_LEFT} y={-LABEL_HALF_HEIGHT} width={ACTION_WIDTH} height={2 * LABEL_HALF_HEIGHT} rx={4} />
        <text x={ACTION_LEFT + ACTION_WIDTH / 2}>Action</text>
      </g>
    </g>
  );
}
