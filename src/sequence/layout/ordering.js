import { visitPermutations } from "../../shared/layout/core.js";
import { DEFAULT_WEIGHTS, evaluateOrderingCost } from "./cost.js";

/**
 * Exhaustive search over all permutations using Heap's algorithm.
 */
function findBestOrderExhaustive(lifelineIds, messages, fragments, weights) {
  let bestOrder = [...lifelineIds];
  let bestCost = evaluateOrderingCost(bestOrder, messages, fragments, weights);
  visitPermutations(lifelineIds, arr => {
    const candidateCost = evaluateOrderingCost(arr, messages, fragments, weights);
    if (candidateCost.total < bestCost.total) {
      bestCost = candidateCost;
      bestOrder = [...arr];
    }
  });

  return { order: bestOrder, cost: bestCost, method: "exhaustive" };
}

/**
 * Local search using adjacent and pairwise swaps for larger lifeline counts.
 */
function findBestOrderLocalSearch(lifelineIds, messages, fragments, weights, maxIterations) {
  let currentOrder = [...lifelineIds];
  let currentCost = evaluateOrderingCost(currentOrder, messages, fragments, weights);
  const n = currentOrder.length;

  for (let iter = 0; iter < maxIterations; iter += 1) {
    let bestNeighbor = null;
    let bestNeighborCost = currentCost;

    // Try all pairwise swaps (naturally includes all adjacent swaps).
    for (let i = 0; i < n - 1; i += 1) {
      for (let j = i + 1; j < n; j += 1) {
        const candidate = [...currentOrder];
        [candidate[i], candidate[j]] = [candidate[j], candidate[i]];
        const candidateCost = evaluateOrderingCost(candidate, messages, fragments, weights);
        if (candidateCost.total < bestNeighborCost.total) {
          bestNeighborCost = candidateCost;
          bestNeighbor = candidate;
        }
      }
    }

    if (!bestNeighbor) break;
    currentOrder = bestNeighbor;
    currentCost = bestNeighborCost;
  }

  return { order: currentOrder, cost: currentCost, method: "local-search" };
}

/**
 * Optimizes lifeline ordering to keep combined-fragment participants grouped
 * and reduce message spans.
 *
 * @param {string[]} lifelineIds
 * @param {Array<object>} messages
 * @param {Array<object>} fragments
 * @param {object} [options]
 * @param {number} [options.exhaustiveLimit=7]
 * @param {number} [options.maxIterations=200]
 * @param {object} [options.weights]
 * @returns {{ order: string[], cost: object, method: string }}
 */
export function optimizeLifelineOrder(lifelineIds, messages, fragments, options = {}) {
  const {
    exhaustiveLimit = 7,
    maxIterations = 200,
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

  return findBestOrderLocalSearch(lifelineIds, messages, fragments, weights, maxIterations);
}
