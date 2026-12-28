import { expect, it } from 'vitest';
import example from '../../examples/group-c-libraries/LibraryExample.json';
import { readLibrary } from '../../src/shared/libraries/model';
import { occurrenceIndex, projectCanvases, type Canvas } from '../../src/shared/libraries/occurrences';
import { emptySession } from '../../src/shared/namedViews/store';

const fixture = () => readLibrary(example);
const sd = (messages: unknown[], diagramId = 'D'): Canvas =>
  ({ kind: 'sequence', key: 'sequence', location: 'SD', drawing: { diagramId, messages } });
const message = (id: string, siteId: string) => ({ id, siteId, interaction: 'same' });

it('indexes two identical labels by site, including condition, operation and PA anchors', () => {
  const lib = fixture();
  const before = structuredClone(lib);
  const result = occurrenceIndex(lib, [sd([message('a', 'S1'), message('b', 'S3')])]);
  for (const key of ['C1', 'I1', 'OP1', 'U1']) {
    expect(result.get(key)?.entries.filter(e => e.canvas).map(e => [e.id, e.element]))
      .toEqual([['S1','a'], ['S3','b']]);
  }
  expect(result.get('U1')?.entries.filter(e => e.source).map(e => e.source?.start)).toEqual([0,12]);
  expect(result.get('P2')?.entries[0]).toMatchObject({ id: 'PR1', element: 'P1', source: { start: 4, end: 11 } });
  expect(lib).toEqual(before);
});

it('refuses duplicate site matches, repeated element IDs and stale or absent targets', () => {
  const lib = fixture();
  lib.usages[0].sites = [{ id: 'S', diagram: 'SD', diagramId: 'D' }];
  for (const drawing of [sd([]), sd([message('x','S')], 'other'),
    sd([message('x','S'), message('y','S')]), sd([message('x','S'), message('x','other')])]) {
    const result = occurrenceIndex(lib, [drawing]).get('U1')!;
    expect(result.entries).toEqual([]);
    expect(result.issues.length).toBeGreaterThan(0);
  }
  lib.processes[0].expression = 'ref Changed';
  expect(occurrenceIndex(lib, []).get('P2')?.entries).toEqual([]);
});

it('distinguishes IOD references and rejects a repeated reference identity', () => {
  const lib = fixture();
  const node = { id:'one', kind:'Interaction Use', label:'Acquire', referenceId:'r1', targetProcessId:'P2' };
  const nodes = [node, { ...node, id:'two', referenceId:'r2' }];
  const drawings: Canvas[] = [{ kind:'interaction-overview', key:'iod', location:'IOD', drawing:{nodes} }];
  const linked = () => occurrenceIndex(lib, drawings).get('P2')!.entries.filter(e => e.canvas);
  expect(linked().map(e => e.element)).toEqual(['one','two']);
  nodes[1].referenceId = 'r1';
  expect(linked()).toEqual([]);
});

it('checks SD owner and library IDs before following a projected PA reference', () => {
  const lib = fixture();
  const drawing = sd([message('a', 'S1')]);
  const link = { processId: 'P1', libraryId: lib.libraryId };
  drawing.drawing.meta = { context: { libraryLink: link } };
  drawing.drawing.references = [{ id: 'PR1', label: 'same' }, { id: 'other', label: 'same' }];
  const refs = () => occurrenceIndex(lib, [drawing]).get('P2')!.entries.filter(e => e.canvas);
  expect(refs().map(r => r.id)).toEqual(['PR1']);
  expect(occurrenceIndex(lib, [drawing]).get('C1')!.entries.some(e => e.canvas)).toBe(false);
  link.libraryId = 'foreign';
  expect(refs()).toEqual([]);
});

it('rejects overlapping PA identities, foreign Activity bindings and duplicate migrated addresses', () => {
  const lib = fixture();
  const first = { id:'a', legacy:true, diagram:'SMD', diagramId:'model', element:'edge' };
  lib.usages[0].sites = [first, {...first,id:'b'}, {id:'c',diagram:'AD',element:'action'}];
  lib.processes[0].references = [0,1].map(i => ({ id:'r'+i, targetProcessId:'P2', start:4,end:11,token:'Acquire' }));
  const canvases: Canvas[] = [
    {kind:'state-machine', key:'sm', location:'SMD', drawing:{metadata:{modelId:'model'},edges:[{id:'edge'}]}},
    {kind:'activity', key:'ad', location:'AD', drawing:{nodes:[{id:'action',libraryBinding:{siteId:'c',libraryId:'other'}}]}},
  ];
  const result = occurrenceIndex(lib, canvases);
  expect(result.get('U1')!.entries).toEqual([]);
  expect(result.get('P2')!.entries).toEqual([]);
  canvases[0].drawing.edges = [{id:'edge',interaction:{behavior:{attributes:{librarySiteId:'b'}}}}];
  expect(occurrenceIndex(lib, canvases).get('U1')!.entries.map(e=>e.id)).toEqual(['b']);
});

it('isolates saved revisions, parked work, unavailable workspaces and replacement projects', () => {
  const lib = fixture();
  const session = emptySession();
  const target = { kind:'sequence', diagramId:'D', revisionId:'R' };
  const work = { ...target, camera:null, display:{ focusPath:[['diagram','D']], frames:[], showFrame:true } };
  const saved = { ...session, parked:[{id:'slot',work}], views:[{...work,id:'view',name:'Old'}],
    revisions:[{...target,drawing:sd([message('old','S1')]).drawing,process:{},localLayouts:{}}] } as unknown as typeof session;
  const data = projectCanvases(saved, () => { throw Error('not ready'); });
  expect(data.issues).toHaveLength(4);
  const result = occurrenceIndex(lib,data.canvases).get('C1')!.entries.filter(e => e.canvas);
  expect(result.map(e => e.canvas?.key)).toEqual(['view:view','parked:slot']);
  expect(new Set(result.map(e => e.key)).size).toBe(2);
  expect(projectCanvases(session, () => undefined).canvases).toEqual([]);
  expect(projectCanvases({...saved,revisions:[]}, () => ({closed:true})).issues).toHaveLength(2);
});


it('requires real PA syntax and correct interaction ordinal, not a matching substring', () => {
  const lib=fixture();
  const site={id:'PA',processId:'P2',token:'i1',start:0,end:2,ordinal:0};
  lib.usages[0].sites=[site];
  lib.usages[1].sites=[];
  lib.processes[1].expression='i1 >> i1';
  const lookup=()=>occurrenceIndex(lib,[]).get('U1')!;
  expect(lookup().entries.map(e=>e.id)).toEqual(['PA']);
  site.ordinal=1;
  expect(lookup().entries).toEqual([]);
  site.ordinal=0;
  lib.processes[1].expression='i123';
  expect(lookup().entries).toEqual([]);
  lib.processes[1].expression='ref i1';
  site.start=4;site.end=6;
  expect(lookup().entries).toEqual([]);
});
