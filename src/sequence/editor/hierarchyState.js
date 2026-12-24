import { indexSequenceHierarchy, indexSequenceFragments, sequenceMessageId, sequenceReferenceId } from '../../shared/hierarchy/adapters/sequence/model.ts';
import { sequenceFragmentPath } from '../../shared/hierarchy/adapters/sequence/view.ts';
import { hierarchyExpansion } from '../../shared/hierarchy/view/expansion.ts';
// Display state lives beside, not inside, the interaction definitions.
import { computeInitialLayout } from '../layout/layoutEngine.js';
import { isValidLayoutModel } from '../persistence/storage.js';

export const MODES = ['expanded', 'collapsed', 'faded', 'hidden', 'compact'];
export const DEFAULT_VIEW = { zoom: 1, panX: 0, panY: 0 };
const copy = value => JSON.parse(JSON.stringify(value));
const own = (obj, key) => obj && Object.hasOwn(obj, key) ? obj[key] : undefined;
export const frameKey = path => JSON.stringify(path);
export const framePath = (path, kind, id) => [...path, [kind, id]];
export const rootPath = model => [['diagram', model.diagramId]];
export function cleanView(view = {}) {
  return {
    zoom: Number.isFinite(view?.zoom) ? Math.max(0.05, Math.min(64, view.zoom)) : 1,
    panX: Number.isFinite(view?.panX) ? view.panX : 0,
    panY: Number.isFinite(view?.panY) ? view.panY : 0,
  };
}
export function prepareNavigation(model) {
  const old = model.navigation || {};
  const frames = {};
  for (const [key, value] of Object.entries(old.frames || {})) {
    if (MODES.includes(value)) frames[key] = value;
  }
  const navigation = {
    frames,
    depth: [1, 2, 3].includes(old.depth) ? old.depth : null,
    viewport: cleanView(old.viewport),
    externalContext: old.externalContext !== false,
    localLayouts: {},
  };
  for (const [id, definition] of Object.entries(model.interactionDefinitions || {})) {
    // A definition can supply its saved LayoutModel or a RawDiagram. Compute only once.
    const saved = own(old.localLayouts, id);
    const raw = isValidLayoutModel(saved) && saved.diagramId === id ? saved : definition;
    if (!raw || raw.diagramId !== id || !Array.isArray(raw.lifelines) || !Array.isArray(raw.messages)) continue;
    const layout = isValidLayoutModel(raw) ? copy(raw) : computeInitialLayout(raw);
    delete layout.navigation;
    delete layout.interactionDefinitions;
    Object.defineProperty(navigation.localLayouts, id, { value: layout, enumerable: true, writable: true, configurable: true });
  }
  return { ...model, navigation };
}
export function targetLayout(model, nav, ref) {
  const id = ref.targetDiagramId;
  if (typeof id !== 'string') return null;
  return id === model.diagramId ? model : own(nav?.localLayouts, id) || null;
}
export function effectiveMode(nav, path, level, defaultMode = 'expanded') {
  const manual = own(nav?.frames, frameKey(path));
  const fallback = () => nav?.depth != null ? level < nav.depth : defaultMode !== 'collapsed';
  const id = `sequence:hierarchy:${frameKey(path)}`;
  const expansion = MODES.includes(manual) ? { [id]: manual !== 'collapsed' } : {};
  if (!hierarchyExpansion.isExpanded({ currentId: null, selectedId: null, expansion }, id, fallback)) return 'collapsed';
  return MODES.includes(manual) ? manual : nav?.depth != null ? 'expanded' : defaultMode;
}
export function changeMode(nav, path, mode) {
  if (!MODES.includes(mode)) return nav;
  return { ...nav, frames: { ...nav.frames, [frameKey(path)]: mode } };
}
// The original numeric shortcuts reset all frames. The toolbar changes only the default depth.
export function changeDepth(nav, depth, preserveOverrides = false) {
  return [null, 1, 2, 3].includes(depth) ? { ...nav, depth, frames: preserveOverrides ? nav.frames : {} } : nav;
}
export function displayBox(frame, mode) {
  // Keep x and width so the compact frame still spans its original lifelines.
  const height = mode === 'collapsed' ? Math.min(frame.height, 38)
    : mode === 'compact' ? Math.min(frame.height, Math.max(60, frame.height * 0.55)) : frame.height;
  return { x: frame.x, y: frame.y, width: frame.width, height };
}
export function fitContent(source, destination, maxScale = 1) {
  const scale = Math.max(0.0001, Math.min(maxScale,
    Math.max(1, destination.width) / Math.max(1, source.width),
    Math.max(1, destination.height) / Math.max(1, source.height)));
  return { scale, x: destination.x + (destination.width - source.width * scale) / 2 - source.x * scale,
    y: destination.y + (destination.height - source.height * scale) / 2 - source.y * scale };
}
export const transformString = t => `translate(${t.x} ${t.y}) scale(${t.scale})`;
export function fragmentMessages(fragment) {
  return new Set([...(fragment.messageIds || []), ...(fragment.operands || []).flatMap(op => op.messageIds || [])]);
}
// Explicit parents take precedence; older models use the layout engine's strict-superset rule.
export function fragmentHierarchy(model) {
  const fragments = model.fragments || [];
  const byId = new Map(fragments.map(f => [f.id, f]));
  const result = Array.isArray(model.messages) ? indexSequenceHierarchy(model) : indexSequenceFragments(fragments);
  // Invalid imported models stay visible, with no inferred containment. Never silently rewrite them.
  if (!result.ok) return { chain: id => byId.has(id) ? [byId.get(id)] : [], messageChain: () => [], referenceChain: () => [], diagnostic: result.error };
  const q = result.value;
  function chain(id) { return sequenceFragmentPath(id, q).map(key => byId.get(key)).filter(Boolean); }
  function messageChain(id) {
    const owners = q.memberships(sequenceMessageId(id), 'direct');
    if (!owners.ok) return [];
    const paths = owners.value.map(key => chain(q.index.nodesById.get(key).nativeId));
    paths.sort((a,b) => b.length - a.length);
    return paths[0] || [];
  }
  function referenceChain(id) {
    const ancestors = q.ancestors(sequenceReferenceId(id));
    return ancestors.ok ? ancestors.value.map(key => byId.get(q.index.nodesById.get(key).nativeId)).filter(Boolean) : [];
  }
  return { chain, messageChain, referenceChain, queries: q };
}

export function frameCommands(mode) {
  if (mode === 'collapsed') return [['Expand', 'expanded'], ['Expand Compactly', 'compact']];
  if (mode === 'hidden' || mode === 'faded') return [['Show Normally', 'expanded'], ['Collapse', 'collapsed']];
  return [...(mode === 'compact' ? [['Expand', 'expanded']] : []), ['Collapse', 'collapsed'], ['Fade Contents', 'faded'], ['Hide Contents', 'hidden']];
}
