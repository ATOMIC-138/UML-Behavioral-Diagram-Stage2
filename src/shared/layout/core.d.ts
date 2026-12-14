export interface Point { x: number; y: number }
export interface Rect extends Point { width: number; height: number }
export interface Arc<T> { source: T; target: T }
export function findFeedbackEdges<T, E>(ids: readonly T[], edges: readonly (Arc<T> & {id: E})[]): Set<E>;
export function rankDag<T>(ids: readonly T[], edges: readonly Arc<T>[]): {
  ranks: Map<T, number>; order: T[]; predecessors: Map<T, T[]>; successors: Map<T, T[]>;
};
export function countLayerCrossings(groups: readonly (readonly number[])[], lowerSize: number): number;
export function barycenter(positions: readonly number[], fallback: number): number;
export function adjacentSwapGain(left: readonly number[], right: readonly number[]): number;
export function visitPermutations<T>(items: readonly T[], visit: (items: readonly T[]) => void): void;
export function containsInterior(point: Point, box: Rect, padding?: number, epsilon?: number): boolean;
export function expandRect(box: Rect, padding: number, topPadding?: number): Rect;
export function unionRect(a: Rect, b: Rect): Rect;
export function packedSpan(sizes: readonly number[], gaps: number | readonly number[]): number;
export function centeredStarts(sizes: readonly number[], gaps: number | readonly number[], origin: number, available: number): number[];
export function centerDistance(firstSize: number, secondSize: number, gap: number): number;
export class MinHeap<T> {
  size(): number;
  push(priority: number, value: T): void;
  pop(): T | undefined;
}
