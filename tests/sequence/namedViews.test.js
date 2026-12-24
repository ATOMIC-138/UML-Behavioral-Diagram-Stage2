import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { prepareNavigation, changeDepth, changeMode, effectiveMode } from '../../src/sequence/editor/hierarchyState.js';
import { absolutePath, localPath, resolveOccurrence, validateTrail } from '../../src/sequence/editor/occurrence.ts';
import { capture, emptySession, materialize, saveView } from '../../src/shared/namedViews/store.ts';
import { validateProject } from '../../src/shared/namedViews/project.ts';
import { makeWindowSpec, resolveWindowModel } from '../../src/sequence/editor/windowView.js';
import { makeViewFile, readViewFile } from '../../src/sequence/editor/portableView.js';
import { moveLifeline } from '../../src/sequence/editor/editorState.js';

const file = new URL('../../examples/named-views/checkout.sd.json', import.meta.url);
const checkout = () => prepareNavigation(JSON.parse(readFileSync(file, 'utf8')));
const root = [['diagram', 'checkout']];
const first = [...root, ['ref', 'payment-ref']];
const second = [...root, ['ref', 'payment-ref-2']];
const sub = [...second, ['ref', 'authorize-ref']];
const camera = { scale: 2, center: { x: 200, y: 160 }, canvas: { width: 800, height: 640 },
  pan: { x: 0, y: 0 }, scroll: [] };
const returnViews = [{ length: 1, viewport: { zoom: 1, panX: 10, panY: 30 } },
  { length: 2, viewport: { zoom: 1.25, panX: -60, panY: -45 } }];

function childWindow(model) {
  return makeWindowSpec({ kind: 'ref', target: model.navigation.localLayouts.payment,
    frame: model.references[1], model, path: second }, model, '', { width: 800, height: 640 });
}

function project() {
  const s = emptySession();
  const seq = capture(s, 'sequence', checkout(), { camera, focusPath: sub, returnViews });
  const ad = capture(s, 'activity', { format: 'activity-diagram-layout', version: 2, nodes: [], lanes: [], edges: [] }, { camera: null });
  const saved = saveView(s, seq, 'Authorization');
  return { format: 'uml-behavioral-project', version: 2, activeDiagram: 'sequence', projectId: s.projectId,
    diagrams: { sequence: seq.work, activity: ad.work, 'state-machine': { closed: true } },
    views: saved.views, revisions: [seq.revision, ad.revision], parked: [] };
}

describe('sequence occurrence paths', () => {
  it('resolves two distinct bindings even though both references address the same layout', () => {
    const model = checkout();
    const a = resolveOccurrence(model, first), b = resolveOccurrence(model, second);
    expect(a.model).toBe(b.model);
    expect(a.contexts[0].bindings).toEqual([['Processor','Payment'],['Gateway','Bank']]);
    expect(b.contexts[0].bindings).toEqual([['Processor','Order'],['Gateway','Ledger']]);
  });
  it('walks into a nested interaction and then a local fragment', () => {
    const path = [...sub, ['fragment', 'auth-loop']];
    const { contexts, model } = resolveOccurrence(checkout(), path);
    expect(contexts.map(c => c.id)).toEqual(['payment-ref-2', 'authorize-ref', 'auth-loop']);
    expect(contexts[1].bindings).toContainEqual(['Authorizer', 'Gateway']);
    expect(model.diagramId).toBe('authorize');
  });
  it('requires the real parent fragment even when a frame ID is unique', () => {
    const model = checkout();
    const auth = model.navigation.localLayouts.authorize;
    auth.references[0].parentFragmentId = 'auth-loop';
    expect(() => resolveOccurrence(model, [...sub, ['ref', 'bank-ref']])).toThrow();
    expect(resolveOccurrence(model, [...sub, ['fragment', 'auth-loop'], ['ref', 'bank-ref']]).model.diagramId).toBe('bank');
  });
  it('preserves child exceptions across collapsed parents and depth changes', () => {
    let nav = changeMode(checkout().navigation, sub, 'compact');
    nav = changeDepth(changeMode(nav, second, 'collapsed'), 1, true);
    nav = changeMode(nav, second, 'expanded');
    expect(effectiveMode(nav, second, 1)).toBe('expanded');
    expect(effectiveMode(nav, sub, 2)).toBe('compact');
    expect(effectiveMode(nav, [...first, ['ref', 'authorize-ref']], 2)).toBe('collapsed');
  });
  it('retains the parent route when saving a portable child and restores the local route', () => {
    const model = checkout(), spec = childWindow(model);
    const child = { ...resolveWindowModel(spec), navigationOrigin: { source: spec.source, path: spec.path },
      navigationContext: spec.context };
    const local = [['diagram', 'payment'], ['ref', 'authorize-ref']];
    expect(absolutePath(child, local)).toEqual(sub);
    expect(localPath(child, sub)).toEqual(local);
    expect(() => localPath(child, [...first, ['ref', 'authorize-ref']])).toThrow();
    child.navigation = changeMode(child.navigation, local, 'faded');
    const snap = capture(emptySession(), 'sequence', child, { camera, focusPath: local });
    expect(snap.work.display.focusPath).toEqual(sub);
    expect(snap.work.display.frames[0].path).toEqual(sub);
    expect(materialize(snap.revision, snap.work).navigation.frames[JSON.stringify(local)]).toBe('faded');
  });
  it('decodes an older window key and derives context from the actual parent', () => {
    const spec = childWindow(checkout());
    delete spec.path;
    spec.key = JSON.stringify([spec.key, 'window-id']);
    spec.context.bindings = [['Processor', 'wrong']];
    const restored = readViewFile(makeViewFile(spec));
    expect(restored.spec.path).toEqual(second);
    expect(restored.spec.context.bindings[0]).toEqual(['Processor', 'Order']);
  });
  it('will not guess a source from a detached child title', () => {
    const child = { ...checkout(), navigationContext: { parentTitle: 'Checkout', bindings: [] } };
    expect(() => absolutePath(child, root)).toThrow(/來源路徑/);
  });
  it('keeps every mode, camera and parent viewport out of the behavioral revision', () => {
    const s = emptySession(), model = checkout();
    const a = capture(s, 'sequence', model, { camera, focusPath: root });
    const saved = saveView(s, a, 'Top');
    model.showFrame = false;
    model.navigation.externalContext = false;
    model.navigation = changeDepth(changeMode(model.navigation, first, 'hidden'), 3, true);
    const b = capture(saved, 'sequence', model, { camera, focusPath: sub, returnViews });
    expect(b.revision).toBe(a.revision);
    expect(b.work.display).toMatchObject({ depth: 3, returnViews, showFrame: false, externalContext: false });
    expect(materialize(b.revision,b.work).navigation.frames).toEqual({[JSON.stringify(first)]:'hidden'});
    expect(materialize(a.revision,a.work).navigation.frames).toEqual({});
  });
  it('creates a new revision for a child layout edit without mutating the source definition', () => {
    const s = emptySession(), model = checkout();
    const a = capture(s,'sequence',model,{ camera,focusPath: first });
    const saved = saveView(s,a,'First');
    const original = model.navigation.localLayouts.payment;
    model.navigation.localLayouts.payment = moveLifeline(original,'Gateway',810);
    const b = capture(saved,'sequence',model,{ camera,focusPath: second });
    expect(b.revision.revisionId).not.toBe(a.revision.revisionId);
    expect(a.revision.localLayouts.payment.lifelines[1].x).toBe(750);
    expect(b.revision.localLayouts.payment.lifelines[1].x).toBe(810);
    expect(b.revision.drawing.interactionDefinitions).toEqual(a.revision.drawing.interactionDefinitions);
  });
  it('rejects invalid parent viewport history', () => {
    expect(() => validateTrail(sub, returnViews)).not.toThrow();
    expect(() => validateTrail(sub, [...returnViews].reverse())).toThrow();
    expect(() => validateTrail(sub, [{length:1, viewport: {zoom:0,panX:0,panY:0}}])).toThrow();
  });
  it.each(['root','lost reference','broken binding','missing layout','wrong target','invalid depth','hidden ancestor','scale'])(
    'rejects %s before restoring the project', problem => {
      const data = project();
      expect(() => validateProject(data)).not.toThrow();
      const view = data.views[0], revision = data.revisions[0];
      if (problem === 'root') view.display.focusPath[0][1] = 'other';
      if (problem === 'lost reference') view.display.focusPath[2][1] = 'other';
      if (problem === 'broken binding') revision.drawing.references[1].participantBindings.Gateway = 'other';
      if (problem === 'missing layout') delete revision.localLayouts.authorize;
      if (problem === 'wrong target') revision.drawing.interactionDefinitions.payment.diagramId = 'wrong';
      if (problem === 'invalid depth') view.display.depth = 4;
      if (problem === 'hidden ancestor') view.display.frames.push({path:second,mode:'hidden'});
      if (problem === 'scale') view.camera.scale = 65;
      expect(() => validateProject(data)).toThrow();
    });
});
