type Arm = { entryEdgeId:string; exitIds:string[] };
type Edge = { id:string; from:string; to:string; guard?:string; constraint?:string };

// The PA builder places bounds on the true arm. Never infer the back edge from coordinates.
export function validateLoop(head:string, tail:string | undefined, arms:Arm[], edges:Edge[]) {
  const test = edges.find(e=>e.id === arms[0]?.entryEdgeId);
  const exit = edges.find(e=>e.id === arms[1]?.entryEdgeId);
  if (!tail || !test || !exit || arms.length !== 2 || !edges.some(e=>e.from === tail && e.to === head) ||
      !arms[0].exitIds.length || arms[0].exitIds.some(id=>!edges.some(e=>e.id === id && e.to === tail)) ||
      exit.guard !== '[else]' || !test.guard || !/^\[.+\]$/.test(test.guard) || !test.guard.slice(1,-1).trim())
    throw Error('Invalid loop test, exit or back edge.');
  if (!test.constraint || !/^\{(?:min|max)\s*=/.test(test.constraint)) return;
  const match = /^\{(?:min\s*=\s*(\d+),\s*)?max\s*=\s*(\d+)\}$/.exec(test.constraint);
  if (!match || !Number.isSafeInteger(Number(match[2])) || Number(match[1] ?? 0) > Number(match[2]))
    throw Error('Invalid loop bounds.');
}
