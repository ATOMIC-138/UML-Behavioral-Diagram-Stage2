import { indexSequenceFragments, sequenceFragmentId } from '../../shared/hierarchy/adapters/sequence/model.ts';
export const FRAGMENT_TAB_CLEARANCE = 34;
export const FRAGMENT_GUARD_CLEARANCE = 50;

export function hasFragmentTopGuard(frag) {
  return Boolean(frag?.guard) || (Array.isArray(frag?.operands) && Boolean(frag.operands[0]?.guard));
}

export function getNestedTopPadding(outer, basePadding = 12) {
  return Math.max(basePadding, hasFragmentTopGuard(outer) ? FRAGMENT_GUARD_CLEARANCE : FRAGMENT_TAB_CLEARANCE);
}

export function isDirectOrContainedChild(outer, inner, outerSet, innerSet) {
  const result = indexSequenceFragments([{ ...outer, parentId: null, messageIds: [...outerSet] }, { ...inner, messageIds: [...innerSet] }]);
  if (!result.ok) return false;
  const parent = result.value.parent(sequenceFragmentId(inner.id));
  return parent.ok && parent.value === sequenceFragmentId(outer.id);
}

// Honor explicit AST parents, including equal occurrence sets. Older K diagrams
// express nesting through strict inclusion of their message occurrence IDs.
export function encloseChildren(fragments, padding = 12) {
  const generated = fragments.filter((frame) => frame.origin === "generated");
  const result = indexSequenceFragments(generated);
  if (!result.ok) return; // Invalid legacy input must not crash the editor or rewrite membership.
  const q = result.value;
  const byId = new Map(generated.map(f => [f.id, f]));
  const sorted = [...generated].sort((a,b) => q.index.depthsById.get(sequenceFragmentId(b.id)) - q.index.depthsById.get(sequenceFragmentId(a.id)));
  for (const inner of sorted) {
    const parent = q.parent(sequenceFragmentId(inner.id));
    if (!parent.ok || parent.value === null) continue;
    const outer = byId.get(q.index.nodesById.get(parent.value).nativeId);
    const topPadding = getNestedTopPadding(outer, padding);
    const right = Math.max(outer.x + outer.width, inner.x + inner.width + padding);
    const bottom = Math.max(outer.y + outer.height, inner.y + inner.height + padding);
    outer.x = Math.min(outer.x, inner.x - padding);
    outer.y = Math.min(outer.y, inner.y - topPadding);
    outer.width = right - outer.x;
    outer.height = bottom - outer.y;
  }
}
