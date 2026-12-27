import type {ProcessNode} from '../conversion/processLanguage';

// Only contract an operand when its external order is identical for every
// possible action. The alternatives and the loop remain real control nodes.
export type WeakControl =
  | {kind:'alt'; actions:ProcessNode[]; labels:string[]}
  | {kind:'loop'; actions:ProcessNode[]; label:string; bounds?:{min?:number;max:number}};

function action(node:ProcessNode): ProcessNode {
  if (node.kind==='group' && node.children.length===1 && !node.attributes?.length)
    return action(node.children[0]);
  const [head,end]=node.children;
  if (node.kind==='strict' && node.operator.text==='.' && node.children.length===2 &&
      end.kind==='marker' && ['C','©'].includes(end.operator.text)) return action(head);
  if (node.kind!=='interaction' || node.children.length || node.attributes?.length ||
      node.details?.length || node.guards?.length || node.reference)
    throw Error('Weak ordering requires one continuing action per arm or loop body.');
  return node;
}

export function weakControl(n:ProcessNode, source:string): WeakControl | undefined {
  if (n.kind!=='alt' && n.kind!=='loop') return;
  if (n.attributes?.length || n.reference) throw Error('Weak ordering cannot discard control annotations.');
  const actions=n.children.map(action);
  if (n.kind==='alt') {
    const labels=(n.guards??[]).map(g=>g.text.trim());
    if (n.details?.length || actions.length<2 || labels.length!==actions.length ||
        labels.some(g=>!g || g==='-') || labels.filter(g=>g.toLowerCase()==='else').length>1)
      throw Error('Weak ordering needs one explicit guard per choice.');
    return {kind:'alt',actions,labels};
  }
  const limits:number[]=[];
  let label='';
  for (const detail of n.details??[]) {
    if (source.slice(0,detail.span.start.offset).trimEnd().endsWith('[')) label=detail.text;
    else limits.push(Number(detail.text));
  }
  if (!label || label.toLowerCase()==='else' || actions.length!==1 || n.guards?.length ||
      limits.length>2 || limits.some(v=>!Number.isSafeInteger(v)||v<0) || limits[0]>limits[1])
    throw Error('Weak ordering requires a loop condition and valid bounds.');
  const max=limits.at(-1);
  return {kind:'loop',actions,label,bounds:max===undefined?undefined:
    limits.length===2?{min:limits[0],max}:{max}};
}
