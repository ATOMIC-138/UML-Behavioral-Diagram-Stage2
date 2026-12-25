import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prettyToRaw } from '../../src/sequence/pretty/adapter.js';
import { computeInitialLayout } from '../../src/sequence/layout/layoutEngine.js';
import { parseImportedJson, serializeLayout } from '../../src/sequence/persistence/storage.js';
import { deleteMessage, deleteReference, moveFragmentDivider, updateFragment, updateReference } from '../../src/sequence/editor/editorState.js';
import { availableInteractionIds, editableOperandGuards, normalizeLoopBounds, readLoopBounds } from '../../src/sequence/shared/fragmentProperties.js';
import { validateSequenceEdit } from '../../src/shared/hierarchy/adapters/sequence/rules.ts';
import { prepareNavigation, targetLayout } from '../../src/sequence/editor/hierarchyState.js';

const model = {
  participants: [{id:'a',label:'Actor',role:'actor'},{id:'b',label:'Service',role:'control'},{id:'c',label:'Other'}],
  interactions: {
    i1:{from:'a',to:'b',type:'sync',label:'send()',guard:'message condition'},
    i2:{from:'b',to:'c',type:'async',label:'receive()'},
    unused:{from:'a',to:'c',type:'sync',label:'unused()'},
  },
  references:{ Pay: { participants:['a','b'],targetDiagramId:'Pay',participantBindings:{formal:'a'},label:'Pay' } },
  interactionDefinitions: {
    Pay:{diagramId:'Pay',title:'Pay',lifelines:['formal'],messages:[],fragments:[]},
    Other:{diagramId:'Other',title:'Other',lifelines:[{id:'other',label:'Other'}],messages:[],fragments:[]},
  },
};
function generate(algebra) {
  return prettyToRaw({diagramId:'afo-contract-demo',algebra,model:structuredClone(model)});
}
function roundTrip(laid) {
  return parseImportedJson(serializeLayout(laid),computeInitialLayout).model;
}
test('native projection carries role and independent message guard into layout and saved data', () => {
  const raw = generate('i1 . C');
  assert.equal(raw.lifelines[0].role, 'actor');
  const laid = roundTrip(computeInitialLayout(raw));
  assert.equal(laid.lifelines.find(l => l.id === 'a').role, 'actor');
  assert.equal(laid.messages[0].guard,'message condition');
});
test('max-only and explicit loop bounds remain distinguishable; omitted and unlimited can be edited independently', () => {
  const maxOnly = computeInitialLayout(generate('(loop(5): i1 . C)'));
  const loop = maxOnly.fragments.find(f => f.type === 'loop');
  assert.deepEqual(loop.loopBounds,{max:'5'});
  assert.equal(loop.headerNote,'(0,5)');
  const explicit = computeInitialLayout(generate('(loop(0,5): i1 . C)'));
  assert.deepEqual(explicit.fragments.find(f => f.type === 'loop').loopBounds,{min:'0',max:'5'});
  const edited = updateFragment(maxOnly,loop.id,{loopBounds:{min:'2',max:'*'}});
  assert.deepEqual(roundTrip(edited).fragments[0].loopBounds,{min:'2',max:'*'});
  assert.equal(edited.fragments[0].headerNote,'(2,*)');
  const omitted = updateFragment(edited,loop.id,{loopBounds:{min:'2'}});
  assert.deepEqual(roundTrip(omitted).fragments[0].loopBounds,{min:'2'});
  assert.throws(() => normalizeLoopBounds('5','2'), /exceed/);
  assert.throws(() => normalizeLoopBounds('*','5'), /Minimum/);
  assert.deepEqual(readLoopBounds({headerNote:'(1,*)'}),{min:'1',max:'*'});
  assert.deepEqual(readLoopBounds({loopBounds:{},headerNote:'(1,*)'}),{});
});
test('independent operand guard inputs retain membership, blank guards, literal pipes, divider and source model', () => {
  const laid = computeInitialLayout(generate('(i1 . C) alt (i2 . C)'));
  const alt = laid.fragments.find(f => f.type === 'alt');
  const previous = structuredClone(alt.operands);
  const original = JSON.stringify(laid);
  assert.deepEqual(editableOperandGuards(alt),['','']);
  const changed = updateFragment(laid,alt.id,{operandGuards:['x || y','']});
  assert.equal(changed.fragments[0].operands.length,2);
  assert.equal(changed.fragments[0].operands[0].guard,'x || y');
  assert.equal(changed.fragments[0].operands[1].guard,'');
  assert.deepEqual(changed.fragments[0].operands.map(op => op.members),previous.map(op=>op.members));
  assert.deepEqual(changed.fragments[0].operands.map(op => op.messageIds),previous.map(op=>op.messageIds));
  assert.deepEqual(changed.fragments[0].dividers,alt.dividers);
  assert.equal(JSON.stringify(laid),original);
  assert.equal(validateSequenceEdit(laid,changed).ok,true);
  assert.deepEqual(roundTrip(changed).fragments[0].operands,changed.fragments[0].operands);
  assert.throws(() => updateFragment(laid,alt.id,{operandGuards:['only one']}), /individually/);
});
test('ordered nested operands contain direct fragment/message entries and preserve recursive legacy lists', () => {
  const raw = generate('((i1 . C) par (i2 . C)) >> (i1 . C)');
  const parent = raw.fragments.find(f => f.type === 'strict');
  const par = raw.fragments.find(f => f.type === 'par');
  assert.deepEqual(parent.operands[0].members,[{kind:'fragment',id:par.id}]);
  assert.equal(parent.operands[0].messageIds.length,2);
  assert.equal(parent.operands[1].members[0].kind,'message');
  const laid = computeInitialLayout(raw);
  assert.deepEqual(roundTrip(laid).fragments.find(f=>f.id === parent.id).operands,laid.fragments.find(f=>f.id === parent.id).operands);
  const removed = deleteMessage(laid,raw.messages[0].id);
  assert.ok(removed.fragments.every(f=>f.operands.every(op =>
    !op.messageIds.includes(raw.messages[0].id) && !op.members.some(m=>m.kind==='message' && m.id===raw.messages[0].id))));
});
test('ref-only branches keep distinct direct member IDs and are geometrically enclosed and separated', () => {
  const laid = computeInitialLayout(generate('ref Pay alt ref Pay'));
  const [first,second] = laid.references;
  const alt = laid.fragments.find(f=>f.type==='alt');
  assert.deepEqual(alt.operands.map(op=>op.members),[[{kind:'ref',id:first.id}],[{kind:'ref',id:second.id}]]);
  assert.equal(first.parentOperandIndex,0);
  assert.equal(second.parentOperandIndex,1);
  assert.ok(first.y + first.height < alt.dividers[0]);
  assert.ok(alt.dividers[0] < second.y);
  for (const ref of laid.references) {
    assert.ok(alt.x <= ref.x && alt.x+alt.width >= ref.x+ref.width);
    assert.ok(alt.y <= ref.y && alt.y+alt.height >= ref.y+ref.height);
  }
  const moved = moveFragmentDivider(laid,alt.id,0,alt.dividers[0]+1);
  assert.deepEqual(moved.fragments[0].operands,alt.operands);
  const deleted = deleteReference(laid,first.id);
  assert.deepEqual(deleted.fragments[0].operands[0].members,[]);
  assert.deepEqual(deleted.fragments[0].operands[1].members,[{kind:'ref',id:second.id}]);
});
test('reference target and participant mapping edits remain isolated by use and survive saved layout and navigation', () => {
  const laid = computeInitialLayout(generate('ref Pay alt ref Pay'));
  const [first,second] = laid.references;
  const changed = updateReference(laid,first.id,{label:'Edited',participantBindings:{formal:'c'}});
  assert.equal(changed.references[0].targetDiagramId,'Pay');
  assert.deepEqual(changed.references[0].participantBindings,{formal:'c'});
  assert.deepEqual(changed.references[1],second);
  assert.deepEqual(laid.references[0].participantBindings,{formal:'a'});
  assert.equal(validateSequenceEdit(laid,changed).ok,true);
  const replaced = updateReference(changed,first.id,{targetDiagramId:'Other',participantBindings:{other:'b'}});
  assert.deepEqual(replaced.references[0].participantBindings,{other:'b'});
  assert.deepEqual(replaced.references[1],second);
  const reopened = prepareNavigation(roundTrip(replaced));
  assert.equal(targetLayout(reopened,reopened.navigation,reopened.references[0]).diagramId,'Other');
  assert.equal(targetLayout(reopened,reopened.navigation,reopened.references[1]).diagramId,'Pay');
  assert.deepEqual(reopened.references[0].participantBindings,{other:'b'});
  assert.throws(()=>updateReference(laid,first.id,{targetDiagramId:'missing'}), /existing/);
  assert.throws(()=>updateReference(laid,first.id,{participantBindings:{bad:'a'}}), /known/);
  assert.throws(()=>updateReference(laid,first.id,{participantBindings:{formal:'bad'}}), /known/);
});
test('ignore/consider filter choices include library entries absent from the body', () => {
  const laid = computeInitialLayout(generate('(ignore[unused]: i1 . C)'));
  assert.deepEqual(laid.fragments[0].interactions,['unused']);
  assert.ok(!laid.messages.find(m=>m.interaction==='unused'));
  assert.ok(availableInteractionIds(laid).includes('unused'));
});

test('copy-ready example JSON files project without a saved layout and reopen', () => {
  for (const name of ['ref-only-alternative','loop-and-guards']) {
    const input = JSON.parse(readFileSync(new URL(`../../fixtures/afo/${name}.json`,import.meta.url),'utf8'));
    const raw = prettyToRaw(input);
    const laid = computeInitialLayout(raw);
    const saved = roundTrip(laid);
    assert.deepEqual(saved.fragments,laid.fragments);
    assert.deepEqual(saved.references,laid.references);
  }
});

test('the existing hierarchy validation rejects stale or repeated ordered membership', () => {
  const laid = computeInitialLayout(generate('ref Pay alt ref Pay'));
  const wrong = structuredClone(laid);
  wrong.fragments[0].operands[0].members[0].id = wrong.references[1].id;
  assert.equal(validateSequenceEdit(laid,wrong).ok,false);
  const dup = structuredClone(laid);
  dup.fragments[0].operands[0].members.push({...dup.fragments[0].operands[0].members[0]});
  assert.equal(validateSequenceEdit(laid,dup).ok,false);
  const msg = computeInitialLayout(generate('(i1 . C) alt (i2 . C)'));
  const missing = structuredClone(msg);
  missing.fragments[0].operands[0].members = [];
  assert.equal(validateSequenceEdit(msg,missing).ok,false);
});
