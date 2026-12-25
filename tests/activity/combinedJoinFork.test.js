import { it, expect } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import { editBranches } from '../../src/activity/semanticBranches';
import { generateActivityProjection, verifyActivityPreview } from '../../src/activity/semanticIntegration';
import { freshActivity, restoreActivity, saveActivity } from '../../src/activity/semanticPersistence';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const source = 'fork(i1 . C, i2 . C, i3 . 0) >> join[ready] >> fork(i4 . C, i5 . C) >> join >> ([activityFinal]: i6 . 0)';
function sample(pa = source) {
  const {input,projection} = generateActivityProjection({name:'Combined',source:pa,context:{}},'smart',uml);
  expect(projection.path).toBe('branches');
  const doc = model.prepare(input).doc;
  const join = doc.nodes.find(n => n.type === 'join');
  const fork = model.adjacentFork(doc,join);
  const link = doc.edges.find(e => e.from === join.id);
  return {doc,projection,join,fork,link};
}
const svg = doc => uml.exportSVG(model.toDrawing(doc),'Combined');

it.each([source,'((i1 . C) par (i2 . C)) >> ((i3 . C) par (i4 . C)) >> (i5 . ◉)'])(
  'preserves both roles on one bar in %s', pa => {
    const {doc,projection,join,fork,link} = sample(pa);
    expect(svg(doc)).not.toContain('data-fork-id=');
    join.combinedForkId = fork.id;
    join.joinSpec = 'a && b';
    const arms = doc.edges.filter(e => e.from === fork.id);
    arms.forEach((e,i) => Object.assign(e,{name:'out'+i,label:'[g'+i+']',constraint:'{c'+i+'}'}));
    const updated = editBranches(projection,doc);
    expect(updated.graph.branches).toEqual(projection.graph.branches);
    const file = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),updated)));
    const only = restoreActivity(file,uml);
    expect(JSON.stringify(only.graph)).not.toMatch(/"(manual|points|waypoints|x|y|width|height)":/);
    for (const layout of ['smart','structured']) {
      const fresh = model.prepare(freshActivity(only,layout,uml)).doc;
      verifyActivityPreview(fresh,only);
      expect(fresh.edges.find(e => e.id === link.id)).toMatchObject({from:join.id,to:fork.id});
      for (const {id,from,to,name,label,constraint} of arms) {
        expect(fresh.edges.find(e => e.id === id)).toMatchObject({from,to,name,label,constraint});
      }
      const before = structuredClone(fresh);
      const view = model.combinedView(fresh);
      expect(view.nodes.length).toBe(doc.nodes.length-1);
      expect(view.edges.length).toBe(doc.edges.length-1);
      expect(view.edges.filter(e => e.from === join.id).map(e => e.id)).toEqual(arms.map(e => e.id));
      expect(fresh).toEqual(before);
      const markup = svg(fresh);
      expect(markup).toContain('data-fork-id="' + fork.id + '"');
      expect(markup).toContain('data-join-id="' + join.id + '"');
      expect(markup).not.toContain('data-id="' + fork.id + '"');
      expect(markup).not.toContain('data-edge="' + link.id + '"');
      expect(markup).toContain('joinSpec = a &amp;&amp; b');
      delete fresh.nodes.find(n => n.id === join.id).combinedForkId;
      const split = editBranches(only,fresh);
      expect(split.graph.edges).toEqual(only.graph.edges);
      expect(svg(fresh)).toContain('data-id="' + fork.id + '"');
    }
  });

it.each(['wrong fork','wrong role','annotated','missing arm','extra input','invalid value'])('rejects %s atomically', reason => {
  const {doc,projection,join,fork,link} = sample();
  const before = structuredClone(projection);
  join.combinedForkId = fork.id;
  if (reason === 'wrong fork') join.combinedForkId = doc.nodes.find(n => n.type === 'fork' && n.id !== fork.id).id;
  if (reason === 'wrong role') fork.combinedForkId = join.id;
  if (reason === 'annotated') link.name = 'visible';
  if (reason === 'missing arm') doc.edges.splice(doc.edges.findIndex(e => e.from === fork.id),1);
  if (reason === 'extra input') doc.edges.push({...link,id:'duplicate'});
  if (reason === 'invalid value') join.combinedForkId = 1;
  expect(() => editBranches(projection,doc)).toThrow();
  expect(() => model.validateCombined(doc)).toThrow();
  expect(projection).toEqual(before);
});

it('rejects forged model and drawing even if they agree', () => {
  const {doc,projection,join} = sample();
  const file = saveActivity(model.serialize(doc),projection);
  for (const nodes of [file.nodes,file.activityBranches.graph.nodes]) nodes.find(n => n.id === join.id).combinedForkId = 'missing';
  expect(() => restoreActivity(file,uml)).toThrow();
});

it('supports directly drawn pairs and legacy graphical reopen', () => {
  const doc = model.prepare({nodes:['action','action','join','fork','action','action'].map((type,i) => ({id:'n'+i,type})),
    edges:[[0,2],[1,2],[2,3],[3,4],[3,5]].map(([a,b],i) => ({id:'e'+i,from:'n'+a,to:'n'+b,kind:'control'}))}).doc;
  doc.nodes.find(n => n.id === 'n2').combinedForkId = 'n3';
  const file = model.serialize(doc);
  expect(restoreActivity(file)).toBeNull();
  expect(svg(model.prepare(file).doc)).toContain('data-fork-id="n3"');
});
