import { contextIdentity } from './semanticDocument';
import { dataGraph } from './semanticData';
import type { ActivityEditorInput, ActivityLayoutMode } from './semanticIntegration';

interface Axis { id: string; name: string }
interface Part extends Axis {
  dimension: string; parent: string | null; allocation?: string; objectId?: string;
}
interface Member { nodeId: string; lanes: string[]; explicit: string[]; excluded: string[] }
interface Target extends Axis { kind: 'part'; ownerId: string; typeId: string }
interface Plan {
  dimensions: Axis[]; parts: Part[]; members: Member[];
  modelId: string; targets: Target[];
}
interface Overlay {
  modelId: string; targets: Target[]; allocations?: Record<string,string>; objects?: Record<string,string>;
  groups?: { id: string; name: string; children: string[] }[];
}
interface Native {
  nodes: {id:string; partitionFacts?: Pick<Member,'explicit'|'excluded'>}[];
  partitions: {id:string; parent:string|null; label:string; axes?:string[]; objectDerived?:boolean; roleId?:string}[];
  axes?: {name:string; lanes:string[]; ids:string[]}[];
}
export interface PartitionProjection {
  path: 'partitions'; source: string; contextKey: string;
  graph: ReturnType<typeof behavior> & { plan: Plan };
}
function requireValue(ok: unknown, message: string): asserts ok {
  if (!ok) throw Error(message);
}
function behavior(input: ActivityEditorInput) {
  const {nodes,edges,regions,notes} = dataGraph(input);
  for (const n of nodes) delete n.lane;
  return {nodes,edges,regions,notes};
}
const children = (p: Plan, id: string) => p.parts.filter(x => x.parent === id);
const leaves = (p: Plan, dimension: string) => p.parts.filter(x => x.dimension === dimension && !children(p,x.id).length);
const unique = (ids: string[]) => new Set(ids).size === ids.length;
const valid = (s: unknown) => typeof s === 'string' && s.trim().length > 0;

function ancestors(plan: Plan, id: string) {
  const result: Part[] = [];
  let current = plan.parts.find(x => x.id === id);
  while (current) {
    requireValue(!result.includes(current), '分區不可循環包含');
    result.unshift(current);
    current = plan.parts.find(x => x.id === current!.parent);
  }
  return result;
}

export function validatePartitions(graph: PartitionProjection['graph']) {
  const p = graph.plan;
  requireValue(p.dimensions.length > 0 && p.dimensions.length <= 2, '目前支援一或兩個分區維度');
  const all = [...p.dimensions,...p.parts];
  requireValue(unique(all.map(x => x.id)) && all.every(x => valid(x.id) && valid(x.name)), '分區 ID 重複或名稱空白');
  requireValue(unique(p.targets.map(t => t.id)) && p.targets.every(t => valid(t.id) && valid(t.name) &&
    t.kind === 'part' && valid(t.ownerId) && valid(t.typeId)) && valid(p.modelId), '結構資料不完整');
  for (const part of p.parts) {
    requireValue(p.dimensions.some(d => d.id === part.dimension), '分區維度不存在');
    requireValue(part.parent === null || p.parts.some(x => x.id === part.parent && x.dimension === part.dimension), '無效父分區');
    ancestors(p,part.id);
    for (const target of [part.objectId,part.allocation]) if (target !== undefined)
      requireValue(valid(target), '結構 ID 無效');
  }
  const nodeIds = new Set(graph.nodes.map(n => n.id));
  requireValue(p.members.length === nodeIds.size && unique(p.members.map(m => m.nodeId)), '節點分區紀錄缺漏或重複');
  for (const d of p.dimensions) requireValue(leaves(p,d.id).length, '每個維度至少保留一個泳道');
  for (const m of p.members) {
    requireValue(nodeIds.has(m.nodeId) && [m.lanes,m.explicit,m.excluded].every(ids =>
      Array.isArray(ids) && unique(ids) && ids.every(id => p.parts.some(x => x.id === id))), '無效分區參照');
    requireValue(m.lanes.every(id => !children(p,id).length), '請指定最下層泳道');
    for (const d of p.dimensions) requireValue(leaves(p,d.id).some(l => m.lanes.includes(l.id)), '缺少維度指派');
    const path = m.lanes.flatMap(id => ancestors(p,id).map(a => a.id));
    requireValue(m.explicit.every(id => path.includes(id)), '明示指派與所屬分區不一致');
    requireValue(!m.excluded.some(id => path.includes(id)), '指派與排除互相衝突');
  }
}

// Capture the builder's resolved identities, including non-visible exclusions, before paths are discarded.
export function importPartitions(input: ActivityEditorInput, native: Native, layout: ActivityLayoutMode, extra?: Overlay) {
  const axes = native.axes;
  const dimensions = axes?.map((axis,i) => ({id:'d'+(i+1),name:axis.name})) ?? [{id:'d1',name:'Activity'}];
  const parts: Part[] = axes ? axes.flatMap((axis,i) => axis.ids.map((id,j) =>
    ({id,dimension:dimensions[i].id,parent:null,name:axis.lanes[j]}))) :
    native.partitions.map(({id,label,parent,objectDerived,roleId}) => ({
      id,name:label,dimension:'d1',parent, ...(objectDerived ? {derived:true,objectId:roleId ?? extra?.objects?.[id]} : {}),
    }));
  for (const group of extra?.groups ?? []) {
    const first = parts.find(x => group.children.includes(x.id));
    requireValue(first && group.children.length && unique(group.children), '未知或重複群組成員');
    // Preserve declared sibling order, independent of the builder's flat lane order.
    const siblings = group.children.map(id=>{
      const child = parts.find(x=>x.id===id);
      requireValue(child && child.dimension===first.dimension && child.parent===first.parent, '群組必須由同層分區組成');
      return child;
    });
    const index = parts.indexOf(first);
    for (const child of siblings) parts.splice(parts.indexOf(child),1);
    parts.splice(index,0,{id:group.id,name:group.name,dimension:first.dimension,parent:first.parent},...siblings);
    for (const child of siblings) child.parent=group.id;
  }
  for (const [id,target] of Object.entries(extra?.allocations ?? {})) {
    const part = parts.find(x => x.id === id);
    requireValue(part,'找不到配置分區');
    part.allocation = target;
  }
  const members = input.nodes.map(n => {
    const facts = native.nodes.find(a => a.id === n.id)?.partitionFacts;
    const lanes = native.partitions.find(x => x.id === n.lane)?.axes ?? [String(n.lane)];
    const explicit = facts?.explicit ?? [];
    return { nodeId:n.id, lanes:[...new Set([...lanes,...explicit.filter(id => !parts.some(x => x.parent === id))])],
      explicit, excluded:[...new Set(facts?.excluded ?? [])] };
  });
  const plan: Plan = {dimensions,parts,members,modelId:extra?.modelId ?? 'project.structure',targets:structuredClone(extra?.targets ?? [])};
  const graph = { ...behavior(input), plan };
  const source = input.meta!.source as { processAlgebra:string; context:unknown };
  const projection: PartitionProjection = {path:'partitions',source:source.processAlgebra,contextKey:contextIdentity(source.context),graph};
  return { ...freshPartitions(projection,layout), partitionSeed:graph,
    ...(input.importDiagnostics && {importDiagnostics:input.importDiagnostics}) };
}

function display(plan: Plan, part: Part) {
  const label = (id: string) => plan.targets.find(t => t.id === id)?.name ?? '[未解析 ' + id + ']';
  return part.objectId ? label(part.objectId) : part.name;
}

export function freshPartitions(projection: PartitionProjection, layout: ActivityLayoutMode): ActivityEditorInput {
  const graph = structuredClone(projection.graph);
  validatePartitions(graph);
  const {plan,...input} = graph;
  const columns = plan.dimensions[0];
  const ordered = (dimension: string, parent: string|null = null): Part[] =>
    plan.parts.filter(p => p.dimension === dimension && p.parent === parent)
      .flatMap(p => children(plan,p.id).length ? ordered(dimension,p.id) : [p]);
  const describe = (p: Part) => ({id:p.id,name:display(plan,p),
    ...(p.allocation && {allocation:p.allocation,target:plan.targets.find(t => t.id === p.allocation)?.name ?? '[未解析 '+p.allocation+']'})});
  const lanes = ordered(columns.id).map((part,order) => ({
    ...describe(part), order, headings:ancestors(plan,part.id).slice(0,-1).map(describe),
  }));
  const rows = plan.dimensions[1] ? ordered(plan.dimensions[1].id).map(part => ({
    ...describe(part), headings:ancestors(plan,part.id).slice(0,-1).map(describe),
  })) : [];
  const assignments = plan.members.map(m => {
    const lane = m.lanes.find(id => lanes.some(l => l.id === id))!;
    input.nodes.find(n => n.id === m.nodeId)!.lane = lane;
    return {nodeId:m.nodeId,row:m.lanes.find(id => rows.some(r => r.id === id)) ?? null};
  });
  const partitionView = {dimensions:plan.dimensions,rows,assignments};
  return { ...input, lanes, meta:{partitionView,partitionLayout:layout,
    source:{processAlgebra:projection.source, context:JSON.parse(projection.contextKey)}} };
}

export function verifyPartitions(input: ActivityEditorInput, projection: PartitionProjection) {
  const expected = freshPartitions(projection,'smart');
  const signature = (doc: ActivityEditorInput) => contextIdentity({
    ...behavior(doc), source:doc.meta?.source, view:doc.meta?.partitionView,
    lanes:(doc.lanes as Record<string,unknown>[]).map(({id,name,order,headings,allocation,target}) =>
      ({id,name,order,headings,allocation,target})),
    nodesWithLanes:doc.nodes.map(n => [n.id,n.lane]),
  });
  requireValue(signature(input) === signature(expected), '分區語意與圖面不一致');
}

export function assignPartition(plan: Plan, nodeId: string, id: string) {
  const part = plan.parts.find(p => p.id === id);
  const m = plan.members.find(m => m.nodeId === nodeId);
  requireValue(part && m && !children(plan,id).length, '無效泳道');
  const others = (key:string) => plan.parts.find(p => p.id === key)?.dimension !== part.dimension;
  m.lanes = [...m.lanes.filter(others),id];
  m.explicit = [...m.explicit.filter(others),id];
}

// Canvas operations are reconciled against IDs. Coordinates and routes never enter the graph.
export function editPartitions(previous: PartitionProjection, input: ActivityEditorInput): PartitionProjection {
  const plan = structuredClone(previous.graph.plan);
  const lanes = input.lanes as Axis[];
  const dimension = plan.dimensions[0].id;
  const before = freshPartitions(previous,'smart');
  for (const l of lanes) {
    const part = plan.parts.find(p => p.id === l.id);
    if (!part) plan.parts.push({...{id:l.id,name:l.name},dimension,parent:null});
    else if (!part.objectId) part.name = l.name;
  }
  const removed = leaves(plan,dimension).filter(p => !lanes.some(l => l.id === p.id));
  requireValue(!removed.some(p => p.allocation || p.objectId || plan.members.some(m =>
    [...m.lanes,...m.explicit,...m.excluded].includes(p.id))), '泳道仍有相依項目');
  plan.parts = plan.parts.filter(p => !removed.includes(p));
  for (const parent of new Set(plan.parts.map(p => p.parent))) {
    const siblings = plan.parts.filter(p => p.dimension === dimension && p.parent === parent);
    const rank = (part:Part) => lanes.findIndex(l => ancestors(plan,l.id).includes(part));
    siblings.sort((a,b) => rank(a)-rank(b));
    plan.parts = plan.parts.map(p => p.dimension === dimension && p.parent === parent ? siblings.shift()! : p);
  }
  plan.members = plan.members.filter(m => input.nodes.some(n => n.id === m.nodeId));
  for (const n of input.nodes) {
    const old = before.nodes.find(a => a.id === n.id);
    if (!old) plan.members.push({nodeId:n.id,lanes:plan.dimensions.map(d => leaves(plan,d.id)[0].id),explicit:[],excluded:[]});
    if (old?.lane !== n.lane) assignPartition(plan,n.id,String(n.lane));
  }
  const next = {...previous,graph:{...behavior(input),plan}};
  if (input.meta && (input.nodes.length !== before.nodes.length ||
      input.nodes.some(n => !before.nodes.some(old => old.id === n.id)))) {
    input.meta.partitionView = freshPartitions(next,'smart').meta!.partitionView;
  }
  verifyPartitions(input,next);
  return next;
}

export interface PartitionChange { action:string; id:string; value:string; nodeId?:string; newId?:string }
export function changePartition(previous: PartitionProjection, change: PartitionChange): PartitionProjection {
  const next = structuredClone(previous);
  const p = next.graph.plan;
  const { action, id, value, nodeId, newId } = change;
  const part = p.parts.find(x => x.id === id);
  const dim = p.dimensions.find(x => x.id === id);
  const member = p.members.find(m => m.nodeId === nodeId);
  if (action === 'assign') assignPartition(p,nodeId!,value);
  else if (action === 'exclude' || action === 'include') {
    requireValue(member && part,'未知成員');
    const list = action === 'exclude' ? member.excluded : member.lanes;
    if (value === 'on') list.push(id);
    else if (list.includes(id)) list.splice(list.indexOf(id),1);
    if (action === 'include') {
      const path = new Set(member.lanes.flatMap(key=>ancestors(p,key).map(a=>a.id)));
      member.explicit = member.explicit.filter(key=>path.has(key));
      if (value==='on' && !member.explicit.includes(id)) member.explicit.push(id);
    }
  } else if (action === 'dimension') {
    requireValue(dim,'未知維度');
    dim.name = value;
  } else if (action === 'addDimension') {
    requireValue(newId && p.dimensions.length === 1,'只支援兩個維度');
    p.dimensions.push({id:newId,name:value});
    const lane = newId + '-1';
    p.parts.push({id:lane,name:'新泳道',parent:null,dimension:newId});
    for (const m of p.members) m.lanes.push(lane);
  } else if (action === 'swap') p.dimensions.reverse();
  else if (action === 'renameTarget') {
    const target = p.targets.find(t => t.id === id);
    requireValue(target,'未解析結構目標');
    target.name = value;
  } else if (action === 'add' || action === 'child') {
    requireValue(newId && (dim || part),'無效分區');
    const dimension = dim?.id ?? part!.dimension;
    if (part && !children(p,id).length) {
      for (const m of p.members) m.lanes = m.lanes.map(key => key === id ? newId : key);
    }
    p.parts.push({id:newId,name:value,parent:part?.id ?? null,dimension});
  } else {
    requireValue(part,'找不到分區');
    switch(action) {
      case 'name': part.name = value; break;
      case 'parent': part.parent = value || null; break;
      case 'objectId':
      case 'allocation':
        requireValue(!value || p.targets.some(t => t.id === value),'找不到結構目標');
        if (value) part[action] = value;
        else delete part[action];
        break;
      case 'move': {
        const siblings = p.parts.filter(x => x.parent === part.parent && x.dimension === part.dimension);
        const peer = siblings[siblings.indexOf(part)+Number(value)];
        requireValue(peer,'已到達群組邊界');
        const a = p.parts.indexOf(part), b = p.parts.indexOf(peer);
        [p.parts[a],p.parts[b]] = [peer,part];
        break;
      }
      case 'delete':
        requireValue(!children(p,id).length && !part.allocation && !part.objectId &&
          !p.members.some(m => [...m.lanes,...m.explicit,...m.excluded].includes(id)), '分區仍有子項、指派、排除或結構連結');
        p.parts.splice(p.parts.indexOf(part),1);
        break;
      default: throw Error('未知分區操作');
    }
  }
  validatePartitions(next.graph);
  return next;
}
