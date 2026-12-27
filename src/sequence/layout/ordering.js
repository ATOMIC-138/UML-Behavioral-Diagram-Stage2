import { visitPermutations } from "../../shared/layout/core.js";
import { DEFAULT_WEIGHTS, evaluateOrderingCost } from "./cost.js";

/**
 * Exhaustive search over all permutations using Heap's algorithm.
 */
function findBestOrderExhaustive(lifelineIds, messages, fragments, weights) {
  // visitPermutations emits the input order first, including ties.
  let bestOrder, bestCost;
  visitPermutations(lifelineIds, arr => {
    const candidateCost = evaluateOrderingCost(arr, messages, fragments, weights);
    if (!bestCost || candidateCost.total < bestCost.total) {
      bestCost = candidateCost;
      bestOrder = [...arr];
    }
  });

  return { order: bestOrder, cost: bestCost, method: "exhaustive" };
}

/**
 * Best-improvement descent from one start order. The neighbourhood holds every pairwise swap and every
 * insertion (one lifeline moved to another position); swaps alone get stuck in local optima often.
 */
function descend(start, messages, fragments, weights, maxIterations) {
  let order = [...start];
  let cost = evaluateOrderingCost(order, messages, fragments, weights);
  const n = order.length;
  for (let iter = 0; iter < maxIterations; iter += 1) {
    let next = null;
    let nextCost = cost;
    const consider = candidate => {
      const c = evaluateOrderingCost(candidate, messages, fragments, weights);
      if (c.total < nextCost.total) { nextCost = c; next = candidate; }
    };
    for (let i = 0; i < n - 1; i += 1) {
      for (let j = i + 1; j < n; j += 1) {
        const swapped = [...order];
        [swapped[i], swapped[j]] = [swapped[j], swapped[i]];
        consider(swapped);
      }
    }
    for (let i = 0; i < n; i += 1) {
      for (let j = 0; j < n; j += 1) {
        if (j === i || j === i - 1) continue; // j === i - 1 is the adjacent swap already tried
        const moved = [...order];
        const [id] = moved.splice(i, 1);
        moved.splice(j, 0, id);
        consider(moved);
      }
    }
    if (!next) break;
    order = next;
    cost = nextCost;
  }
  return { order, cost };
}

/** Lifelines in the order they first take part in a message (a common hand-drawn arrangement). */
function firstUseOrder(lifelineIds, messages) {
  const seen = [];
  for (const m of messages) for (const id of [m.sender, m.receiver]) if (lifelineIds.includes(id) && !seen.includes(id)) seen.push(id);
  return [...seen, ...lifelineIds.filter(id => !seen.includes(id))];
}

/** Deterministic shuffle (the same diagram always gets the same layout). */
function seededShuffle(ids, seed) {
  let state = seed >>> 0 || 1;
  const next = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
  const out = [...ids];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Multi-start local search for larger lifeline counts. Starts: the current order (kept on ties, so an
 * edited diagram does not rearrange needlessly), its reverse, first-use order and a few seeded shuffles.
 */
function findBestOrderLocalSearch(lifelineIds, messages, fragments, weights, maxIterations, restarts) {
  const starts = [lifelineIds, [...lifelineIds].reverse(), firstUseOrder(lifelineIds, messages)];
  for (let k = 1; k <= restarts; k += 1) starts.push(seededShuffle(lifelineIds, k * 2654435761));
  let best = null;
  for (const start of starts) {
    const result = descend(start, messages, fragments, weights, maxIterations);
    if (!best || result.cost.total < best.cost.total) best = result;
  }
  return { order: best.order, cost: best.cost, method: "local-search" };
}

/**
 * Optimizes lifeline ordering to keep combined-fragment participants grouped
 * and reduce message spans (each lifeline a message passes over is a crossing).
 * Up to `exhaustiveLimit` lifelines the result is optimal for the cost; above it, multi-start local
 * search (benchmarked against the exhaustive optimum in tests/sequence/orderingBenchmark.test.js).
 *
 * @param {string[]} lifelineIds
 * @param {Array<object>} messages
 * @param {Array<object>} fragments
 * @param {object} [options]
 * @param {number} [options.exhaustiveLimit=7]
 * @param {number} [options.maxIterations=200]
 * @param {number} [options.restarts=6] seeded random starts in addition to the three fixed ones
 * @param {object} [options.weights]
 * @returns {{ order: string[], cost: object, method: string }}
 */
export function optimizeLifelineOrder(lifelineIds, messages, fragments, options = {}) {
  const {
    exhaustiveLimit = 7,
    maxIterations = 200,
    restarts = 6,
    weights = DEFAULT_WEIGHTS,
  } = options;

  if (lifelineIds.length <= 1) {
    return {
      order: [...lifelineIds],
      cost: evaluateOrderingCost(lifelineIds, messages, fragments, weights),
      method: "exhaustive",
    };
  }

  if (lifelineIds.length <= exhaustiveLimit) {
    return findBestOrderExhaustive(lifelineIds, messages, fragments, weights);
  }

  return findBestOrderLocalSearch(lifelineIds, messages, fragments, weights, maxIterations, restarts);
}
