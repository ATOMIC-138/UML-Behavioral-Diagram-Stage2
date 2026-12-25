import { alternativeSource } from '../../../src/sequence/editor/alternativeSource.js';
import { updateFragment } from '../../../src/sequence/editor/editorState.js';
﻿import { expect, it } from 'vitest';
import sample from '../../../fixtures/rs-order-conversion.smd.json';
import { officialInput } from '../../../fixtures/afo/officialLibrary.js';
import { records } from '../../../fixtures/afo/timing/input.js';
import { generateProcessDiagram } from '../../../src/conversion/convertDiagram';
import { parseImportedJson, serializeLayout } from '../../../src/sequence/persistence/storage.js';
import { computeInitialLayout } from '../../../src/sequence/layout/layoutEngine.js';

function build(source, context = sample.meta.context) {
  const result = generateProcessDiagram({ name: 'Review', source, context }, 'sequence');
  const open = file => parseImportedJson(file, computeInitialLayout).model;
  return open(serializeLayout(open(result.file)));
}

it('retains independent guards, nested weak sequencing and unary properties on reopen', () => {
  const frame = source => build(source).fragments[0];
  expect(frame('i1 alt[g1,g2] i2 alt[g3] i3').operands.map(o => o.guard)).toEqual(['g1','g2','g3']);
  const [outer, inner] = build('i1 seq (i2 par i3)').fragments;
  expect(outer.type).toBe('seq');
  expect(inner).toMatchObject({ type:'par', parentId:outer.id, parentOperandIndex:1 });
  expect(frame('(loop(2,4)[ok]: i1 . C)')).toMatchObject({ loopBounds:{ min:'2', max:'4' }, operands:[{guard:'ok'}] });
  expect(frame('(opt[ok]: i1 . C)')).toMatchObject({type:'opt', operands:[{guard:'ok'}]});
  expect(frame('(ignore[i1]: i2 . C)').interactions).toEqual(['i1']);
});

it('resolves shared definitions in a reference-only operand', () => {
  const context = { ...sample.meta.context, definitions:{ Prepare:{kind:'SD', source:'i1 . C'} } };
  const model = build('(ref Prepare) alt (i2 . C)', context);
  expect(model.interactionDefinitions.Prepare.messages[0].interaction).toBe('i1');
  expect(model.fragments[0].operands[0].members).toEqual([{kind:'ref', id:model.references[0].id}]);
});

it('rebuilds ordering, timing, paired gates and coregion from IUT sites without geometry', () => {
  const { algebra, model } = officialInput();
  const targets = [{kind:'message',id:'s2',end:'send'}, {kind:'message',id:'s3',end:'receive'}];
  const extensions = [{kind:'ordering',id:'ord',targets}, ...records('s2','s3'),
    {kind:'gate',id:'in',role:'formal',name:'read',side:'left',targets:[targets[0]]},
    {kind:'gate',id:'out',role:'actual',name:'read',side:'right',scope:{kind:'frame',id:'parallel'},
      targets:[targets[1], {kind:'gate',id:'in'}]}];
  const coregions = [{id:'region', lifelineId:'a', events:['s1','s2'].map(usageId=>({usageId,end:'send'}))}];
  const frameSites = [{id:'parallel',start:8,end:17,token:'i1 par i2'}];
  const context = {...model, frameSites, afo:{records:extensions}, coregions};
  for (let i=0; i<2; i++) {
    const sd = build(algebra, context);
    expect(sd.messages.map(m=>m.id)).toEqual(['s1','s2','s3']);
    expect(sd.meta.afo.records).toEqual(expect.arrayContaining(extensions));
    expect(sd.meta.context.coregions).toEqual(coregions);
  }
  targets[0].id='missing';
  expect(()=>build(algebra,context)).toThrow();
});

it('writes only verified standalone guard changes back to fresh PA', () => {
  const before = build('i1 alt[g1,g2] i2 alt[g3] i3');
  const after = updateFragment(before, before.fragments[0].id, {operandGuards:['g1','g2','retry']});
  const source = alternativeSource(before, after, JSON.stringify);
  expect(source).toBe('i1 alt[g1,g2] i2 alt[retry] i3');
  expect(build(source).fragments[0].operands.map(o=>o.guard)).toEqual(['g1','g2','retry']);
  after.messages[0].label = 'unrelated';
  expect(alternativeSource(before, after, JSON.stringify)).toBeUndefined();
});
