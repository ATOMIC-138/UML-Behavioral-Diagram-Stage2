import { expect, it } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import { generateActivityProjection, verifyActivityPreview } from '../../src/activity/semanticIntegration';
import { editBranches } from '../../src/activity/semanticBranches';
import { freshActivity, restoreActivity, saveActivity } from '../../src/activity/semanticPersistence';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const source = 'fork(i1 . C, i2 . C, i3 . 0) >> join[ready] >> (i4 . ◉)';
function start(pa = source) {
  const {input, projection} = generateActivityProjection({
    name:'Explicit fork', source:pa, context:{interactions:{ i1:'Same', i2:'Same' }},
  }, 'smart', uml);
  expect(projection.path).toBe('branches');
  const doc = model.prepare(input).doc;
  const group = projection.graph.branches[0];
  return {doc, projection, group, arms:doc.edges.filter(e => e.from === group.head)};
}

it.each([source, 'fork(i1 . 0, i2 . 0, i3 . 0)'])('preserves an explicit fork across target permutations in %s', pa => {
  const {doc, projection, group, arms} = start(pa);
  expect(group.kind).toBe('fork');
  expect(group.tail).toBeUndefined();
  const [a,b,c] = arms;
  Object.assign(a, {name:'dispatch',label:'[ok]',constraint:'{limit}'});
  [a.to,b.to,c.to] = [c.to,a.to,b.to];
  const edited = editBranches(projection,doc);
  const file = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),edited)));
  const restored = restoreActivity(file,uml);
  for (const mode of ['smart','structured']) {
    const fresh = model.prepare(freshActivity(restored,mode,uml)).doc;
    verifyActivityPreview(fresh,restored);
    expect(fresh.nodes.filter(n => n.type === 'join')).toHaveLength(pa === source ? 1 : 0);
    for (const {id,from,to} of arms) {
      expect(fresh.edges.find(e => e.id === id)).toMatchObject({from,to});
      const operand = group.operands.find(o => o.entry === to);
      expect(restored.graph.branches[0].operands.find(o => o.id === operand.id))
        .toEqual({...operand,entryEdgeId:id});
    }
    expect(fresh.edges.find(e => e.id === a.id)).toMatchObject({name:a.name,label:a.label,constraint:a.constraint});
    expect(uml.exportSVG(model.toDrawing(fresh))).toContain('dispatch');
  }
});

it('does not expose the same topology change on a complete par', () => {
  const {doc,projection,group,arms:[a,b]} = start('((i1 . C) par (i2 . C)) >> (i4 . ◉)');
  expect(group.kind).toBe('par');
  expect(doc.nodes.find(n => n.id === group.tail).type).toBe('join');
  [a.to,b.to] = [b.to,a.to];
  expect(() => editBranches(projection,doc)).toThrow();
});

it.each(['duplicate','foreign','missing'])('rejects %s targets without changing the model', problem => {
  const {doc,projection,arms:[a,b]} = start();
  const before = structuredClone(projection);
  if (problem === 'missing') doc.edges.splice(doc.edges.indexOf(a),1);
  else a.to = problem === 'duplicate' ? b.to : doc.nodes.find(n => n.interaction === 'i4').id;
  expect(() => editBranches(projection,doc)).toThrow();
  expect(projection).toEqual(before);
});

it('rejects a saved fork forged into par', () => {
  const {doc,projection} = start();
  const file = saveActivity(model.serialize(doc),projection);
  file.activityBranches.graph.branches[0].kind = 'par';
  expect(() => restoreActivity(file,uml)).toThrow();
});
