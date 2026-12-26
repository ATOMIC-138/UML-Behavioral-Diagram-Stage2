import { parseProcess } from '../../conversion/processLanguage';
import { updateFragment } from './editorState.js';

// Match the source by occurrence, not by an interaction name that may repeat.
function nodes(root, kind) {
  return [...(root.kind === kind ? [root] : []), ...root.children.flatMap(child => nodes(child, kind))];
}

export function alternativeSource(before, after, behavior, publish) {
  const meta = before.meta;
  if (!meta?.source || meta.sourceStale || meta.context?.sourceMap) return;
  const linked = meta.context?.libraryLink;
  if (linked && !publish) return;
  const frames = before.fragments.filter(frame => frame.type === 'alt');
  const changed = frames.filter(frame => {
    const next = after.fragments.find(f => f.id === frame.id);
    return frame.operands?.some((op,i) => (op.guard ?? '') !== (next?.operands?.[i]?.guard ?? ''));
  });
  if (changed.length !== 1) return;
  const frame = changed[0];
  const guards = after.fragments.find(f => f.id === frame.id)?.operands?.map(op => op.guard ?? '');
  if (guards?.length !== frame.operands.length ||
      behavior(updateFragment(before, frame.id, { operandGuards: guards })) !== behavior(after)) return;

  const parsed = parseProcess(meta.source);
  if (!parsed.ast || parsed.diagnostics.length) return;
  const expected = structuredClone(parsed.ast);
  const alternatives = nodes(expected, 'alt');
  const leaves = nodes(expected, 'interaction');
  if (alternatives.length !== frames.length || leaves.length !== before.messages.length) return;
  const index = frames.indexOf(frame);
  const ast = alternatives[index];
  if (ast.guards?.length !== guards.length || ast.children.length !== guards.length) return;
  const edits = [];
  for (const [i, op] of frame.operands.entries()) {
    const ids = nodes(ast.children[i], 'interaction').map(child => before.messages[leaves.indexOf(child)].id);
    if (!ids.length || JSON.stringify(ids) !== JSON.stringify(op.messageIds)) return;
    const {text, span} = ast.guards[i];
    const old = text === '-' ? '' : text;
    if (old !== (op.guard ?? '')) return;
    if (old === guards[i]) continue;
    // An omitted guard has no replaceable range.
    if (!text || meta.source.slice(span.start.offset, span.end.offset) !== text) return;
    edits.push({start:span.start.offset, end:span.end.offset, value:guards[i] || '-'});
  }
  if (!linked && leaves.some((n,i) => n.operator.text !== before.messages[i].interaction)) return;
  let source = meta.source;
  for (const {start,end,value} of edits.slice().reverse()) {
    source = source.slice(0,start) + value + source.slice(end);
  }
  const next = parseProcess(source);
  if (!next.ast || next.diagnostics.length) return;
  // Permit only the intended guard changes, including in nested expressions.
  const shape = root => JSON.stringify(root, (key,value) => key === 'span' ? undefined : value);
  ast.guards.forEach((guard,i) => { if (guards[i] !== (frame.operands[i].guard ?? '')) guard.text = guards[i] || '-'; });
  if (shape(expected) !== shape(next.ast)) return;
  if (linked && !publish(before, source, edits, leaves.map(n => n.operator.span.start.offset))) return;
  return source;
}
