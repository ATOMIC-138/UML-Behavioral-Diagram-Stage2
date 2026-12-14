import { test } from 'vitest';
import { diagrams, hierarchyFixture } from './fixtures';
import { hierarchyQuery } from '../../../src/shared/hierarchy/core';
import { navigation } from '../../../src/shared/hierarchy/view/navigation';
import { hierarchyExpansion } from '../../../src/shared/hierarchy/view/expansion';
import { createSequenceViewAdapter } from '../../../src/shared/hierarchy/adapters/sequence/view';
import { indexSequenceHierarchy, sequenceFragmentId } from '../../../src/shared/hierarchy/adapters/sequence/model';
import { computeInitialLayout } from '../../../src/sequence/layout/layoutEngine.js';
import { HIERARCHY_DEMO } from '../../../src/sequence/shared/demos.js';
import { fragmentHierarchy, prepareNavigation, effectiveMode, changeMode, rootPath, framePath } from '../../../src/sequence/editor/hierarchyState.js';
import type { Result } from '../../../src/shared/hierarchy/validation/diagnostics';
function val<T>(r:Result<T>):T{if(!r.ok)throw Error(r.error.message);return r.value;}
function check(ok:unknown,message='assertion failed'):asserts ok{if(!ok)throw Error(message);}
function eq(a:unknown,b:unknown){check(JSON.stringify(a)===JSON.stringify(b),`${JSON.stringify(a)} != ${JSON.stringify(b)}`);}
for(const diagram of diagrams)test(`A3 ${diagram} shared locate, path, back and deleted focus recovery`,()=>{
  const {snapshot,ids,view}=hierarchyFixture(diagram),q=val(hierarchyQuery.build(snapshot));
  const focused=val(navigation.locate(view,ids.inner,q));eq(val(navigation.path(focused,q)),[ids.outer,ids.middle,ids.inner]);
  check(hierarchyExpansion.isExpanded(focused,ids.outer,()=>false));eq(val(navigation.back(focused,q)).currentId,ids.middle);
  const stale={...focused,currentId:ids.sibling,selectedId:ids.sibling,expansion:{[ids.sibling]:false}};
  const revised=val(hierarchyQuery.build({...snapshot,nodes:snapshot.nodes.filter(n=>n.id!==ids.sibling)}));
  eq(navigation.reconcile(stale,revised),{currentId:null,selectedId:null,expansion:{}});
  check(!navigation.locate(view,`sequence:hierarchy:missing`,q).ok);eq(view.expansion,{[ids.outer]:false});
});
test('A3 native Sequence view adapter projects real paths without mutating model',()=>{
  const m=prepareNavigation(computeInitialLayout(HIERARCHY_DEMO)),q=val(indexSequenceHierarchy(m)),before=JSON.stringify(m);
  const id=sequenceFragmentId('order-par');const focused=val(navigation.locate({currentId:null,selectedId:null,expansion:{}},id,q));
  let called=false;const adapter=createSequenceViewAdapter(projected=>{called=true;eq(projected.path,[sequenceFragmentId('order-alt'),id]);});
  adapter.apply(m,focused,q);check(called);eq(fragmentHierarchy(m).chain('order-par').map((f:{id:string})=>f.id),['order-alt','order-par']);
  const path=framePath(rootPath(m),'fragment','order-alt');eq(effectiveMode(changeMode(m.navigation,path,'collapsed'),path,1),'collapsed');eq(JSON.stringify(m),before);
});
