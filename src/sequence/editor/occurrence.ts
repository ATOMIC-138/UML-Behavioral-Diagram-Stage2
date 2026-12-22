import type { Occurrence, Step } from '../../shared/namedViews/types';
import type { SequenceLayoutModel as Model, SequenceNavigation } from '../types';
import { indexSequenceHierarchy, sequenceFragmentId, sequenceReferenceId } from '../../shared/hierarchy/adapters/sequence/model';
import { isValidLayoutModel } from '../persistence/storage';

export type ReturnView = { length: number; viewport: SequenceNavigation['viewport'] };
export interface FrameContext {
  kind: Step[0];
  id: string;
  parent: string;
  title: string;
  targetId?: string;
  bindings: [string, string][];
}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error('循序圖引用無效。' + message);
}

export const samePath = (a: Occurrence, b: Occurrence) => JSON.stringify(a) === JSON.stringify(b);

function referenceTarget(root: Model, model: Model, ref: Record<string, unknown>, layouts: Record<string, Model>) {
  const targetId = ref.targetDiagramId;
  check(typeof targetId === 'string' && targetId, '引用目標不正確。');
  const target = targetId === root.diagramId ? root : Object.hasOwn(layouts, targetId) ? layouts[targetId] : null;
  check(target && target.diagramId === targetId && isValidLayoutModel(target) &&
    (target === root || root.interactionDefinitions?.[targetId]?.diagramId === targetId), '找不到子互動或排版 ' + targetId);
  const bindings = ref.participantBindings ?? {};
  check(typeof bindings === 'object' && !Array.isArray(bindings), '綁定格式錯誤。');
  const labels: FrameContext['bindings'] = [];
  for (const [childId, parentId] of Object.entries(bindings)) {
    const child = target.lifelines.find(l => l.id === childId);
    const outer = model.lifelines.find(l => l.id === parentId);
    check(child && outer, '無法解析生命線綁定 ' + ref.id + ' / ' + childId);
    labels.push([child.label || child.id, outer.label || outer.id]);
  }
  return { target, labels };
}

// Validate hidden siblings as well as the path that happens to be focused.
export function validateSequenceLinks(root: Model, layouts: Record<string, Model>) {
  const inspect = (model: Model, key: string) => {
    check(isValidLayoutModel(model) && model.diagramId === key, '局部排版無效 ' + key);
    const seen = new Set<string>();
    for (const ref of model.references ?? []) {
      check(ref && typeof ref.id === 'string' && ref.id && !seen.has(ref.id), '引用識別碼空白或重複。');
      seen.add(ref.id);
      if (ref.targetDiagramId != null) referenceTarget(root, model, ref, layouts);
    }
  };
  inspect(root, root.diagramId);
  for (const [key, model] of Object.entries(layouts)) inspect(model, key);
}

// Resolve each local hierarchy independently. The same target may have many incoming references.
export function resolveOccurrence(root: Model, path: Occurrence, layouts = root.navigation?.localLayouts ?? {}) {
  check(Array.isArray(path) && Array.isArray(path[0]) && path[0].length === 2 &&
    path[0][0] === 'diagram' && path[0][1] === root.diagramId, '路徑起點與原圖不符。');
  let model = root;
  const contexts: FrameContext[] = [];
  let parent: string | null = null;
  const visited = new Set([root.diagramId]);
  let index: ReturnType<typeof indexSequenceHierarchy> | undefined;
  for (const [i, part] of path.slice(1).entries()) {
    check(Array.isArray(part) && part.length === 2 && (part[0] === 'ref' || part[0] === 'fragment') &&
      typeof part[1] === 'string' && part[1].trim(), '路徑格式錯誤。');
    const [kind, id] = part;
    index ??= indexSequenceHierarchy(model);
    check(index.ok, '無法解析圖形階層。');
    const key = kind === 'ref' ? sequenceReferenceId(id) : sequenceFragmentId(id);
    const owner = index.value.parent(key);
    check(owner.ok && owner.value === parent, '找不到正確的上層或框線 ' + id);
    const context: FrameContext = { kind, id, parent: model.title || model.diagramId, title: id, bindings: [] };
    contexts.push(context);
    if (kind === 'fragment') {
      parent = key;
      context.title = model.fragments.find(f => f.id === id)?.type || id;
      continue;
    }
    const ref = model.references?.find(r => r.id === id);
    check(ref, '找不到引用 ' + id);
    context.title = String(ref.label || id);
    const targetId = ref.targetDiagramId;
    if (targetId == null) {
      check(i + 2 === path.length, '尚未指定子互動 ' + id);
      continue;
    }
    const { target, labels } = referenceTarget(root, model, ref, layouts);
    context.bindings = labels;
    context.targetId = target.diagramId;
    check(i + 2 === path.length || !visited.has(target.diagramId), '無法進入遞迴引用。');
    visited.add(target.diagramId);
    parent = null;
    index = undefined;
    model = target;
  }
  return { contexts, model };
}

// A detached window has its own local root. Keep the actual launch path, never infer it by target name.
export function originPath(model: Model): Occurrence {
  const origin = model.navigationOrigin;
  if (!origin) {
    check(!model.navigationContext, '子視窗缺少來源路徑，請回原專案定位。');
    return [['diagram', model.diagramId]];
  }
  const { model: resolved } = resolveOccurrence(origin.source, origin.path);
  check(resolved.diagramId === model.diagramId, '子視窗與來源引用不符。');
  const prefix = originPath(origin.source);
  const parts = origin.path.slice(1) as Step[];
  while (parts.at(-1)?.[0] === 'fragment') parts.pop();
  return [...prefix, ...parts];
}

export function absolutePath(model: Model, local: Occurrence): Occurrence {
  check(Array.isArray(local) && local[0]?.[0] === 'diagram' && local[0][1] === model.diagramId, '局部路徑起點錯誤。');
  return [...originPath(model), ...local.slice(1) as Step[]];
}

export function localPath(model: Model, path: Occurrence): Occurrence {
  const prefix = originPath(model);
  check(Array.isArray(path) && samePath(prefix, path.slice(0, prefix.length) as unknown as Occurrence),
    '引用路徑與目前視窗不符。');
  return [['diagram', model.diagramId], ...path.slice(prefix.length) as Step[]];
}

export function validateTrail(path: Occurrence, trail: readonly ReturnView[]) {
  check(Array.isArray(trail), '返回路徑格式錯誤。');
  let prior = 0;
  for (const step of trail) {
    const v = step?.viewport;
    check(Number.isInteger(step?.length) && step.length > prior && step.length < path.length &&
      v && [v.zoom, v.panX, v.panY].every(Number.isFinite) && v.zoom >= 0.05 && v.zoom <= 64, '返回上層取景無效。');
    prior = step.length;
  }
}
