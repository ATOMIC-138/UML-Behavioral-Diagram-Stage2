import { it, expect } from 'vitest';
import samples from './parallelSamples.cjs';
import { loadActivityLib } from './loadActivityLib';
import { generateActivityProjection, verifyActivityPreview } from '../../src/activity/semanticIntegration';
import { editBranches } from '../../src/activity/semanticBranches';
import { freshActivity, restoreActivity, saveActivity } from '../../src/activity/semanticPersistence';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
function start(sample) {
  const {input, projection} = generateActivityProjection({context:{}, ...sample},'smart',uml);
  expect(projection.path).toBe('branches');
  const doc = model.prepare(input).doc;
  const par = projection.graph.branches.find(g => g.kind === 'par');
  const [a,b] = par.operands;
  const swap = {head:par.head, first:a.entry, second:b.entry};
  return {doc,projection,par,swap};
}
const ids = rows => rows.map(row => row.id).sort();

it.each(samples)('round-trips $name without layout state', sample => {
  const {doc,projection,par,swap} = start(sample);
  const before = structuredClone(projection);
  const edge = doc.edges.find(e => e.id === par.operands[0].entryEdgeId);
  Object.assign(edge,{name:'inbound',constraint:'{limit}'});
  const join = doc.nodes.find(n => n.id === par.tail);
  join.joinSpec = 'all';
  const edited = editBranches(projection,doc,swap);
  expect(projection).toEqual(before);
  const group = edited.graph.branches.find(g => g.head === par.head);
  expect(ids(group.operands)).toEqual(ids(par.operands));
  expect(group.operands[0].entry).toBe(swap.second);
  expect(group.operands[1].entry).toBe(swap.first);
  expect(group.operands.slice(2)).toEqual(par.operands.slice(2));
  expect(group.operands.map(o => o.exitIds)).toEqual(par.operands.map(o => o.exitIds));
  expect(edited.graph.edges.find(e => e.id === edge.id)).toMatchObject({to:swap.second,name:'inbound',constraint:'{limit}'});
  expect(edited.graph.edges.filter(e => e.to === par.tail)).toHaveLength(par.operands.filter(o => o.exits.length).length);
  const only = JSON.parse(JSON.stringify(edited));
  expect(JSON.stringify(only.graph)).not.toMatch(/"(x|y|manual|waypoints|points|layout)":/);
  for (const mode of ['smart','structured']) {
    const fresh = model.prepare(freshActivity(only,mode,uml)).doc;
    verifyActivityPreview(fresh,only);
    expect(ids(fresh.nodes)).toEqual(ids(doc.nodes));
    expect(ids(fresh.edges)).toEqual(ids(doc.edges));
    for (const final of doc.nodes.filter(n => n.type.endsWith('Final'))) {
      expect(fresh.nodes.find(n => n.id === final.id).type).toBe(final.type);
      expect(fresh.edges.some(e => e.from === final.id)).toBe(false);
    }
    const file = JSON.parse(JSON.stringify(saveActivity(model.serialize(fresh),only)));
    expect(restoreActivity(file,uml).graph).toEqual(only.graph);
    expect(uml.exportSVG(model.toDrawing(fresh))).toContain('joinSpec = all');
    expect(editBranches(only,fresh,swap).graph.branches).toEqual(projection.graph.branches);
  }
});

it('can exchange a non-entry member without moving the entire operand', () => {
  const {doc,projection,par,swap} = start(samples[1]);
  const first = par.operands[0].members[1];
  const result = editBranches(projection,doc,{...swap,first});
  expect(result.graph.branches[0].operands[0].members).toEqual([swap.first,swap.second]);
  verifyActivityPreview(freshActivity(result,'structured',uml),result);
});

it.each(['terminal','same','foreign','wrong group'])('rejects %s membership atomically', reason => {
  const {doc,projection,par,swap} = start(samples[2]);
  const snapshot = structuredClone({doc,projection});
  if (reason === 'wrong group') swap.head = par.tail;
  else swap.second = reason === 'same' ? swap.first : reason === 'terminal'
    ? par.operands[1].members.at(-1) : doc.nodes.find(n => n.interaction === 'i4').id;
  expect(() => editBranches(projection,doc,swap)).toThrow();
  expect({doc,projection}).toEqual(snapshot);
});

it.each(['duplicate','lost join','terminal continuation','fake par'])('rejects forged %s', reason => {
  const {projection,par,swap} = start(samples[2]);
  if (reason === 'duplicate') par.operands[1].members[0] = swap.first;
  if (reason === 'lost join') delete par.tail;
  if (reason === 'terminal continuation') projection.graph.edges.find(e => e.to === par.tail).from = par.operands[1].members.at(-1);
  if (reason === 'fake par') par.kind = 'fork';
  expect(() => freshActivity(projection,'smart',uml)).toThrow();
});

it('restores multiple successive exchanges against the original PA', () => {
  const {doc,projection,par,swap} = start(samples[1]);
  const one = editBranches(projection,doc,swap);
  const current = model.prepare(freshActivity(one,'smart',uml)).doc;
  const two = editBranches(one,current,{...swap,second:par.operands[2].entry});
  const regenerated = model.prepare(freshActivity(two,'structured',uml)).doc;
  const file = saveActivity(model.serialize(regenerated),two);
  expect(restoreActivity(file,uml).graph).toEqual(two.graph);
  expect(two.graph.branches[0].operands.map(o => o.entry)).toEqual([swap.second,par.operands[2].entry,swap.first]);
});

it('rejects moving actions between two independent par groups', () => {
  const {doc,projection,swap} = start({ name:'two groups',
    source:'((i1 . C) par (i2 . C)) >> ((i3 . C) par (i4 . C)) >> (i5 . ◉)' });
  const foreign = projection.graph.branches[1].operands[0].entry;
  expect(() => editBranches(projection,doc,{...swap,second:foreign})).toThrow();
});

it('keeps a sole continuing path without inventing a join', () => {
  const {doc,projection,par,swap} = start({name:'single survivor',
    source:'((i1 . C) par (i2 . 0)) >> (i3 . ◉)'});
  expect(par.tail).toBeUndefined();
  const next = editBranches(projection,doc,swap);
  const input = freshActivity(next,'structured',uml);
  expect(input.nodes.some(n => n.type === 'join')).toBe(false);
  expect(input.edges.some(e => e.from === swap.second && e.to === input.nodes.find(n => n.interaction === 'i3').id)).toBe(true);
});

it('accepts an unedited legacy branch payload without extra fields', () => {
  const {doc,projection} = start(samples[0]);
  const file = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),projection)));
  expect(Object.keys(file.activityBranches.graph).sort()).toEqual(['branches','edges','nodes']);
  expect(restoreActivity(file,uml).graph).toEqual(file.activityBranches.graph);
});
