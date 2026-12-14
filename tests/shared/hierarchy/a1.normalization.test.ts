import { test } from 'vitest';
import { normalizer, type HierarchySource } from '../../../src/shared/hierarchy/core/normalization';
import { hierarchyQuery } from '../../../src/shared/hierarchy/core';
import { sequenceSnapshot, sequenceFragmentId, sequenceReferenceId, sequenceMessageId } from '../../../src/shared/hierarchy/adapters/sequence/model';
import { activitySnapshot, stageActivityEdit } from '../../../src/shared/hierarchy/adapters/activity/model';
import { validateNative } from '../../../src/shared/hierarchy/adapters/activity/rules';
import { indexSmdHierarchy } from '../../../src/shared/hierarchy/adapters/smd/model';
import { nested } from '../../fixtures/hierarchy';
import { diagrams, hierarchyFixture } from './fixtures';
import type { Result } from '../../../src/shared/hierarchy/validation/diagnostics';
import { computeInitialLayout } from '../../../src/sequence/layout/layoutEngine.js';
import { BUILTIN_DEMOS, HIERARCHY_DEMO } from '../../../src/sequence/shared/demos.js';
import { parseImportedJson, serializeLayout } from '../../../src/sequence/persistence/storage.js';
import type { SequenceLayoutModel } from '../../../src/sequence/types';

function value<T>(r: Result<T>): T { if (!r.ok) throw Error(r.error.code + ': ' + r.error.message); return r.value; }
function check(ok: unknown, message = 'assertion failed'): asserts ok { if (!ok) throw Error(message); }
function equal(a: unknown,b: unknown) { check(JSON.stringify(a) === JSON.stringify(b), `${JSON.stringify(a)} != ${JSON.stringify(b)}`); }
for (const diagram of diagrams) test(`A1 normalizes direct and recursive ${diagram} snapshots identically`, () => {
  const { snapshot, ids } = hierarchyFixture(diagram);
  const q = value(hierarchyQuery.build(snapshot));
  const source: HierarchySource = { ...snapshot, nodes: snapshot.nodes.map(({directMemberIds: _direct, ...node}) => ({ ...node, membership: { kind: 'recursive', ids: value(q.memberIds(node.id,'recursive')) } })) };
  const before = JSON.stringify(source);
  const normalized = value(normalizer.normalize({source,legacyParentInference:'disabled'}));
  equal(normalized.nodes.map(n=>n.directMemberIds),snapshot.nodes.map(n=>n.directMemberIds));
  equal(value(value(hierarchyQuery.build(normalized)).path(ids.inner)),[ids.outer,ids.middle,ids.inner]);
  equal(JSON.stringify(source),before);
});

test('A1 preserves explicit null, infers strict legacy parent, and rejects ambiguity', () => {
  const { snapshot, ids } = hierarchyFixture('sequence');
  const mk = (index: number, members: (typeof snapshot.members[number]['id'])[], explicit = false) => { const n=snapshot.nodes[index];return {id:n.id,nativeId:n.nativeId,kind:n.kind,metadata:n.metadata,membership:{kind:'recursive' as const,ids:members},...(explicit ? {parentId:null}: {})}; };
  const source: HierarchySource = {...snapshot,nodes:[mk(0,[ids.first,ids.leaf],true),mk(1,[ids.leaf])]};
  equal(value(normalizer.normalize({source,legacyParentInference:'strict-membership'})).nodes[1].parentId,ids.outer);
  const root = {...source,nodes:[source.nodes[0],mk(1,[ids.leaf],true)]};
  equal(value(normalizer.normalize({source:root,legacyParentInference:'strict-membership'})).nodes[1].parentId,null);
  const ambiguous = {...source,nodes:[...source.nodes,mk(2,[ids.first,ids.leaf],true)]};
  const r = normalizer.normalize({source:ambiguous,legacyParentInference:'strict-membership'});
  check(!r.ok && r.error.code==='AMBIGUOUS_PARENT');
});

test('A1 rejects cycles, missing parents, duplicate members and invalid recursive scope',()=>{
  const { snapshot,ids }=hierarchyFixture('sequence');
  const source: HierarchySource={...snapshot,nodes:snapshot.nodes.map(({directMemberIds,...node})=>({...node,membership:{kind:'direct',ids:directMemberIds}}))};
  const invalid = [
    {...source,nodes:source.nodes.map(n=>n.id===ids.outer?{...n,parentId:ids.inner}:n)},
    {...source,nodes:source.nodes.map(n=>n.id===ids.outer?{...n,parentId:'sequence:hierarchy:missing' as const}:n)},
    {...source,nodes:[...source.nodes,source.nodes[0]]},
    {...source,nodes:source.nodes.map(n=>n.id===ids.outer?{...n,membership:{kind:'recursive' as const,ids:[ids.first]}}:n)},
  ];
  for(const candidate of invalid) check(!normalizer.normalize({source:candidate,legacyParentInference:'disabled'}).ok);
});

test('A1 maps real SD, AD and SMD models into F1 without replacing native IDs',()=>{
  const sd=computeInitialLayout(HIERARCHY_DEMO) as SequenceLayoutModel;
  const q=value(hierarchyQuery.build(value(sequenceSnapshot(sd))));
  equal(value(q.parent(sequenceFragmentId('order-par'))),sequenceFragmentId('order-alt'));
  check(q.index.nodesById.has(sequenceReferenceId('payment-ref')));
  equal(value(q.memberIds(sequenceFragmentId('order-par'),'direct')),[sequenceMessageId('m2'),sequenceMessageId('m3')]);
  const ad=value(activitySnapshot({nodes:[{id:'x'},{id:'y'}],edges:[],hierarchies:[{id:'a',entryNode:'x',memberNodes:['x','y']},{id:'b',parentId:'a',entryNode:'y',memberNodes:['y']}]},'ad','1'));
  equal(ad.nodes[0].directMemberIds,['activity:member:x']);
  check(value(indexSmdHierarchy(nested())).index.nodesById.size>0);
});

test('A1 retains Pretty operands, refs and message occurrence IDs across JSON round trip',()=>{
  for (const demo of BUILTIN_DEMOS) {
    const model=computeInitialLayout(demo.raw) as SequenceLayoutModel;
    const old=value(sequenceSnapshot(model));
    const restored=parseImportedJson(serializeLayout(model),computeInitialLayout).model;
    equal(value(sequenceSnapshot(restored)),old);
  }
  const same=computeInitialLayout(HIERARCHY_DEMO) as SequenceLayoutModel;
  same.references![0].id=same.fragments[0].id;
  const q=value(hierarchyQuery.build(value(sequenceSnapshot(same))));
  check(q.index.nodesById.has(sequenceFragmentId(same.fragments[0].id)));
  check(q.index.nodesById.has(sequenceReferenceId(same.fragments[0].id)));
  same.messages.push({...same.messages[0]}); check(!sequenceSnapshot(same).ok);
});

test('A1/I1/I2 seam retains native AD edit and validation behavior',()=>{
  const doc={nodes:[{id:'a'},{id:'b'}],edges:[{id:'e',from:'a',to:'b'}],hierarchies:[{id:'outer',entryNode:'a',memberNodes:['a','b']},{id:'inner',entryNode:'b',parentId:'outer',memberNodes:['b']}],meta:{processAlgebraSynchronized:true}};
  const before=JSON.stringify(doc);check(validateNative(doc,()=>({ok:true})).ok);
  const result=value(stageActivityEdit(doc,{kind:'remove',id:'inner'}));equal(result.map(h=>h.memberNodes),[['a','b']]);equal(JSON.stringify(doc),before);
  const invalid={...doc,hierarchies:[...doc.hierarchies,{id:'outside',entryNode:'a',parentId:'inner',memberNodes:['a']}]};
  const failure=validateNative(invalid,()=>({ok:true}));check(!failure.ok&&failure.error.code==='PARENT_BOUNDARY');
});
