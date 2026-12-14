// Diagram-neutral algorithms. Editors retain their own semantic constraints.
export function findFeedbackEdges(nodeIds, edges) {
  const outgoing = new Map(nodeIds.map(id => [id, []]));
  for (const edge of edges) {
    if (edge.source !== edge.target && outgoing.has(edge.target)) outgoing.get(edge.source)?.push(edge);
  }
  const visited = new Set(), active = new Set(), feedback = new Set();
  for (const start of nodeIds) {
    if (visited.has(start)) continue;
    visited.add(start); active.add(start);
    const stack = [{ id: start, next: 0 }];
    while (stack.length) {
      const frame = stack[stack.length - 1];
      const edge = outgoing.get(frame.id)[frame.next++];
      if (!edge) { active.delete(frame.id); stack.pop(); }
      else if (active.has(edge.target)) feedback.add(edge.id);
      else if (!visited.has(edge.target)) {
        visited.add(edge.target); active.add(edge.target);
        stack.push({ id: edge.target, next: 0 });
      }
    }
  }
  return feedback;
}

// IDs are supplied in the caller's preferred topological tie-break order.
export function rankDag(nodeIds, edges) {
  const ranks = new Map(nodeIds.map(id => [id, 0]));
  const ids = [...ranks.keys()];
  const predecessors = new Map(ids.map(id => [id, []]));
  const successors = new Map(ids.map(id => [id, []]));
  for (const {source, target} of edges) {
    if (!ranks.has(source) || !ranks.has(target) || source === target) continue;
    successors.get(source).push(target); predecessors.get(target).push(source);
  }
  const indegree = new Map(ids.map(id => [id, predecessors.get(id).length]));
  const order = ids.filter(id => indegree.get(id) === 0);
  for (let i = 0; i < order.length; i++) {
    const source = order[i];
    for (const target of successors.get(source)) {
      ranks.set(target, Math.max(ranks.get(target), ranks.get(source) + 1));
      indegree.set(target, indegree.get(target) - 1);
      if (indegree.get(target) === 0) order.push(target);
    }
  }
  if (order.length !== ids.length) throw new Error('rankDag requires an acyclic graph');
  return {ranks, order, predecessors, successors};
}

// Fenwick inversion count; edges sharing either endpoint never cross.
export function countLayerCrossings(targetPositionsBySource, lowerSize) {
  const tree = new Int32Array(lowerSize + 1);
  let total = 0, seen = 0;
  for (const positions of targetPositionsBySource) {
    for (const p of positions) {
      if (!Number.isInteger(p) || p < 0 || p >= lowerSize) throw new RangeError('Invalid layer position');
      let prefix = 0;
      for (let i = p + 1; i > 0; i -= i & -i) prefix += tree[i];
      total += seen - prefix;
    }
    for (const p of positions) {
      for (let i = p + 1; i <= lowerSize; i += i & -i) tree[i]++;
      seen++;
    }
  }
  return total;
}

export function barycenter(positions, fallback) {
  return positions.length ? positions.reduce((sum, value) => sum + value, 0) / positions.length : fallback;
}

// Positive gain means exchanging adjacent items removes crossings.
export function adjacentSwapGain(left, right) {
  let gain = 0;
  for (const a of left) for (const b of right) gain += Math.sign(a - b);
  return gain;
}

// Heap's algorithm. The visitor receives a read-only view valid for that call.
export function visitPermutations(items, visit) {
  const arr = [...items], counters = new Array(arr.length).fill(0);
  visit(arr);
  for (let i = 0; i < arr.length;) {
    if (counters[i] < i) {
      const j = i % 2 === 0 ? 0 : counters[i];
      [arr[j], arr[i]] = [arr[i], arr[j]];
      visit(arr); counters[i]++; i = 0;
    } else { counters[i] = 0; i++; }
  }
}

export function containsInterior(point, box, padding = 0, epsilon = 0) {
  return point.x > box.x - padding + epsilon && point.x < box.x + box.width + padding - epsilon
    && point.y > box.y - padding + epsilon && point.y < box.y + box.height + padding - epsilon;
}

export function expandRect(box, padding, topPadding = padding) {
  return {x: box.x - padding, y: box.y - topPadding,
    width: box.width + 2 * padding, height: box.height + topPadding + padding};
}

export function unionRect(a, b) {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return {x, y, width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y};
}

// Size-aware one-dimensional placement; caller supplies diagram-specific gaps.
function gapAt(gaps, i) {
  return typeof gaps === 'number' ? gaps : (gaps[i] ?? 0);
}

export function packedSpan(sizes, gaps) {
  return sizes.reduce((total, size, i) => total + size + (i ? gapAt(gaps, i - 1) : 0), 0);
}

export function centeredStarts(sizes, gaps, origin, available) {
  let position = origin + (available - packedSpan(sizes, gaps)) / 2;
  return sizes.map((size, i) => {
    const start = position;
    position += size;
    if (i + 1 < sizes.length) position += gapAt(gaps, i);
    return start;
  });
}

export function centerDistance(firstSize, secondSize, gap) {
  return (firstSize + secondSize) / 2 + gap;
}

// Shared binary min-heap used by both orthogonal routers. Equal priorities
// retain the original engines' strict-comparison heap behavior.
export class MinHeap {
  #items = [];
  size() { return this.#items.length; }
  push(priority, value) {
    const items = this.#items, entry = {priority, value};
    let index = items.length;
    items.push(entry);
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (items[parent].priority <= priority) break;
      items[index] = items[parent]; index = parent;
    }
    items[index] = entry;
  }
  pop() {
    const items = this.#items;
    if (!items.length) return undefined;
    const top = items[0], last = items.pop();
    if (items.length) {
      let index = 0;
      for (let child = 1; child < items.length; child = 2 * index + 1) {
        if (child + 1 < items.length && items[child + 1].priority < items[child].priority) child++;
        if (items[child].priority >= last.priority) break;
        items[index] = items[child]; index = child;
      }
      items[index] = last;
    }
    return top.value;
  }
}
