import { parseProcess } from '../conversion/processLanguage';

// Parser handoff only. Never infer cross-operand dependencies from text order.
export function inspectWeakOperands(source:string) {
  const {ast,diagnostics} = parseProcess(source);
  if (!ast || diagnostics.length || ast.kind!=='seq') throw Error('Expected a valid weak sequence');
  return ast.children.map(({span,kind})=>({
    kind,start:span.start.offset,end:span.end.offset,
    text:source.slice(span.start.offset,span.end.offset),
  }));
}
