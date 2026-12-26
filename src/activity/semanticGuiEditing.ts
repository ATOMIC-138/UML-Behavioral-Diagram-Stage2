import { actionInput, actionValues, sharedAction, type ActionInput } from './semanticActionParameters';
import { ActivitySemanticError, type ActivitySemanticDocument } from './semanticDocument';
import { applyActivityTransaction, type ActivityEdit } from './semanticEditing';
import { verifyActivityPreview, type ActivityEditorInput, type ActivityProjection, type ActivityProjectionEngine } from './semanticIntegration';
import { projectActivitySemantics } from './semanticProjection';

export type ActivityPropertyEdit =
  | { type: 'structure'; commands: ActivityEdit[]; candidate: ActivityEditorInput }
  | { type: 'call-label'; nodeId: string; value: string }
  | { type: 'occurrence-label'; nodeId: string; value?: string }
  | { type: 'action-input'; nodeId: string; value: ActionInput }
  | { type: 'shared-name'; nodeId: string; value: string }
  | { type: 'guard'; edgeId: string; value: string }
  | { type: 'pin-name' | 'pin-type'; nodeId: string; pinId: string; value: string };

type EditorNode = ActivityEditorInput['nodes'][number];
type EditorPin = { id: string; name: string; type?: string };

interface DrawingEditor {
  updateNodeOnly(document: ActivityEditorInput, id: string, changes: Partial<EditorNode>): void;
  prepare(candidate: ActivityEditorInput): ActivityEditorInput;
}

function guardExpression(value: string) {
  let expression = value.trim();
  while (expression.startsWith('[') && expression.endsWith(']')) {
    let depth = 0;
    let closing: number | undefined;
    // Skip quoted strings while looking for the end of the outer display brackets.
    for (const token of expression.matchAll(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\[|\]/gs)) {
      if (token[0] === '[') depth++;
      if (token[0] === ']' && --depth === 0) {
        closing = token.index;
        break;
      }
    }
    if (closing !== expression.length - 1) break;
    expression = expression.slice(1, -1).trim();
  }
  if (!expression && value.trim()) throw new ActivitySemanticError('INVALID_CONDITION', '$.conditions', '請輸入 Guard 條件，或清空欄位以移除 Guard。');
  return expression;
}

function propertyCommands(document: ActivitySemanticDocument, edit: ActivityPropertyEdit): ActivityEdit[] {
  if (edit.type === 'structure') return edit.commands;
  if (edit.type === 'guard') {
    const edge = document.edges.find(item => item.id === edit.edgeId);
    if (edge?.kind !== 'control') throw new ActivitySemanticError('INVALID_CONDITION_REFERENCE', '$.edges', '只有控制流可以編輯語意 Guard。');
    const expression = guardExpression(edit.value);
    const { conditionId } = edge;
    if (!expression) return conditionId ? [{ type: 'set-edge-guard', edgeId: edge.id }] : [];
    if (document.conditions.find(condition => condition.id === conditionId)?.expression === expression) return [];
    if (conditionId && !document.edges.some(other => other.id !== edge.id && other.kind === 'control' && other.conditionId === conditionId)) {
      return [{ type: 'update-condition', conditionId, expression }];
    }
    // The edge inspector changes this edge only. A shared condition stays with the other edges.
    const id = crypto.randomUUID();
    return [
      { type: 'create-condition', condition: { id, expression } },
      { type: 'set-edge-guard', edgeId: edge.id, conditionId: id },
    ];
  }

  const node = document.nodes.find(item => item.id === edit.nodeId);
  if (edit.type === 'action-input') {
    const current = actionInput(document, edit.nodeId);
    // A project-site binding must not rename the shared native action on sibling nodes.
    const definition = sharedAction(edit.value.librarySiteId ? current.definition : edit.value);
    const values = actionValues(edit.value);
    const commands: ActivityEdit[] = [];
    if (JSON.stringify([definition, values]) !== JSON.stringify([sharedAction(current.definition), actionValues(current)])) {
      commands.push({ type: 'set-action-input', usageId: current.occurrence.usageId, definition, values });
    }
    if (edit.value.librarySiteId && edit.value.name !== current.definition.name) {
      commands.push({ type: 'set-occurrence-label', usageId: current.occurrence.usageId, label: edit.value.name });
    }
    if (current.edgeId) {
      commands.push(...propertyCommands(document, { type: 'guard', edgeId: current.edgeId, value: edit.value.guard ?? '' }));
    } else if (edit.value.guard) {
      throw new ActivitySemanticError('INVALID_CONDITION_REFERENCE', '$.edges', 'Edit the guard on the individual control flow.');
    }
    return commands;
  }
  if (edit.type === 'call-label') {
    if (node?.kind !== 'call') throw new ActivitySemanticError('INVALID_PROCESS_REFERENCE', '$.nodes', 'Invalid call.');
    return node.processReference.label === edit.value ? [] : [{
      type: 'rebind-process', nodeId: node.id, processReference: { ...node.processReference, label: edit.value },
    }];
  }
  if (edit.type === 'occurrence-label' || edit.type === 'shared-name') {
    if (node?.kind !== 'action') throw new ActivitySemanticError('UNKNOWN_USAGE', '$.nodes', '找不到此動作的 Interaction occurrence。');
    const { interactionId, usageId, local } = node.occurrence;
    const definition = document.interactions.find(item => item.id === interactionId)!;
    if (edit.type === 'shared-name') return (definition.name ?? interactionId) === edit.value ? [] :
      [{ type: 'rename-interaction', interactionId, name: edit.value }];
    return local?.label === edit.value || local?.label === undefined && (definition.name ?? interactionId) === edit.value ? [] :
      [{ type: 'set-occurrence-label', usageId, label: edit.value }];
  }

  const pin = node && 'pins' in node ? node.pins?.find(item => item.id === edit.pinId) : undefined;
  if (!pin) throw new ActivitySemanticError('UNKNOWN_PIN', '$.nodes.pins', '此節點沒有選取的 pin。');
  const value = edit.value.trim();
  if (edit.type === 'pin-name') {
    return pin.name === value ? [] : [{ type: 'rename-pin', pinId: pin.id, name: value }];
  }
  const pinType = value || undefined;
  return pin.type === pinType ? [] : [{ type: 'set-pin-type', pinId: pin.id, pinType }];
}

/** Prepare both next states without mutating the editor or its history. */
export function editActivityProperty(
  projection: ActivityProjection | null, drawing: ActivityEditorInput, edit: ActivityPropertyEdit,
  engine: Pick<ActivityProjectionEngine, 'fromPadModel'>, editor: DrawingEditor,
): { doc: ActivityEditorInput; projection: ActivityProjection } | null {
  if (!projection || projection.path !== 'semantic' || projection.stale) {
    throw new ActivitySemanticError('STALE_ACTIVITY', '$.projection', '此活動圖沒有同步的語意模型。');
  }
  verifyActivityPreview(drawing, projection);
  const commands = propertyCommands(projection.document, edit);
  const siteId = edit.type === 'action-input' && edit.value.librarySiteId;
  if (!commands.length && !siteId) return null;
  if (!commands.length && edit.type === 'action-input') {
    const doc = structuredClone(drawing);
    doc.nodes.find(node => node.id === edit.nodeId)!.librarySiteId = siteId;
    return { doc, projection };
  }
  const updated = applyActivityTransaction(projection.document, commands, { mode: 'complete' });
  if (!updated.ok) {
    if (edit.type === 'pin-name' && !edit.value.trim() && updated.error.code === 'INVALID_PIN') {
      throw new ActivitySemanticError(updated.error.code, updated.error.path, 'Pin 名稱不可空白。');
    }
    throw updated.error;
  }

  // The current document owns geometry, edge names and constraints. Apply only
  // the projected property changes on a copy of that document.
  const projected = projectActivitySemantics(updated.document, model => engine.fromPadModel(model));
  if (edit.type === 'structure') {
    const next = { ...projection, document: updated.document, structuralEdits: true };
    verifyActivityPreview({ ...projected, meta: drawing.meta }, next);
    const doc = editor.prepare(edit.candidate);
    verifyActivityPreview(doc, next);
    return { doc, projection: next };
  }
  const candidate = structuredClone(drawing);
  const guardId = edit.type === 'guard' ? edit.edgeId :
    edit.type === 'action-input' ? actionInput(updated.document, edit.nodeId).edgeId : undefined;
  if (guardId) {
    const edge = candidate.edges.find(item => item.id === guardId)!;
    const guard = projected.edges.find(item => item.id === edge.id)!;
    for (const key of ['conditionId', 'label'] as const) {
      if (guard[key] !== undefined) edge[key] = guard[key] as string;
      else delete edge[key];
    }
  }
  if (edit.type !== 'guard') {
    const byId = new Map(projected.nodes.map(node => [node.id, node]));
    for (const node of candidate.nodes) {
      const props: Partial<EditorNode> = {};
      const next = byId.get(node.id)!;
      if (node.label !== next.label) props.label = next.label;
      if ((edit.type === 'pin-name' || edit.type === 'pin-type') && node.id === edit.nodeId) {
        const projectedPin = (next.pins as EditorPin[]).find(pin => pin.id === edit.pinId)!;
        props.pins = (node.pins as EditorPin[]).map(pin => pin.id === edit.pinId
          ? { ...pin, name: projectedPin.name, type: projectedPin.type } : pin);
      }
      if (Object.keys(props).length) editor.updateNodeOnly(candidate, node.id, props);
    }
  }
  const doc = editor.prepare(candidate);
  if (siteId && edit.type === 'action-input') doc.nodes.find(node => node.id === edit.nodeId)!.librarySiteId = siteId;
  const next = { ...projection, document: updated.document };
  verifyActivityPreview(doc, next);
  return { doc, projection: next };
}
