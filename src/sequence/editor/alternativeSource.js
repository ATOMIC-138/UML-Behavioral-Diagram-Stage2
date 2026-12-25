import { parseProcess } from '../../conversion/processLanguage';
import { updateFragment } from './editorState.js';

// A single flat alternative has an unambiguous operand-to-source mapping.
// Shared IUT anchors require a library transaction, never an offset-only edit.
export function alternativeSource(before, after, behavior) {
  const meta = before.meta;
  if (!meta?.source || meta.sourceStale || meta.context?.libraryLink || meta.context?.sourceMap ||
      before.fragments.length !== 1 || after.fragments.length !== 1) return;
  const [frame] = before.fragments;
  if (frame.type !== 'alt' || !frame.operands?.length) return;
  const guards = after.fragments[0].operands?.map(op => op.guard ?? '');
  if (guards?.length !== frame.operands.length || guards.every((g,i) => g === frame.operands[i].guard)) return;
  if (behavior(updateFragment(before, frame.id, { operandGuards: guards })) !== behavior(after)) return;

  function matches(ast, values) {
    return ast?.kind === 'alt' && ast.children.length === values.length &&
      ast.children.every((child, i) => {
        const op = frame.operands[i];
        const message = before.messages.find(m => m.id === op.messageIds?.[0]);
        return child.kind === 'interaction' && op.messageIds?.length === 1 &&
          message?.interaction === child.operator.text && ast.guards[i].text === (values[i] || '-');
      });
  }
  let source = meta.source;
  const { ast } = parseProcess(source);
  if (!matches(ast, frame.operands.map(op => op.guard))) return;
  for (let i = guards.length - 1; i >= 0; i--) {
    const { start, end } = ast.guards[i].span;
    source = source.slice(0, start.offset) + (guards[i] || '-') + source.slice(end.offset);
  }
  const parsed = parseProcess(source);
  if (!parsed.diagnostics.length && matches(parsed.ast, guards)) return source;
}
