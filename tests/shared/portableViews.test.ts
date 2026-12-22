import { describe, expect, it, vi } from 'vitest';
import fixture from '../../examples/named-views/Presentation.project.json';
import { exportView, importOptions, mergeView, needsProject, readViewFile, stageLocatedProject, withLocatedRevision } from '../../src/shared/namedViews/portable';
import { unpack, validateProject } from '../../src/shared/namedViews/project';
import { emptySession, materialize, resolveRevision } from '../../src/shared/namedViews/store';
import { prepareProject, PROJECT_KINDS } from '../../src/shared/projectDocument';
import { readProcessAlgebra } from '../../src/conversion/source';
import type { DiagramWorkspaceHandle } from '../../src/shared/diagramContract';
import type { NamedView, ProjectV2 } from '../../src/shared/namedViews/types';

const project = () => structuredClone(fixture) as unknown as ProjectV2;
const current = () => unpack(project()).session;
const lookup = (id: string) => project().views.find(v => v.id === id)!;
const packet = (v: NamedView) => JSON.parse(exportView(current(), v));

describe('portable named view files', () => {
  it.each(['s-focus','q-second','a-layout'])('round-trips %s without drawings or duplicate list entries', id => {
    const s = current(), v = lookup(id);
    const file = packet(v);
    expect(file).toEqual({ format: 'uml-named-view', version: 1, view: v });
    expect(JSON.stringify(file)).not.toMatch(/"(drawing|localLayouts|nodes|resources|source)":/);
    const read = readViewFile(file);
    expect(mergeView(s, read, 'open').session).toBe(s);
    const base = { ...s, views: s.views.filter(x => x.id !== id) };
    const result = mergeView(base, read, 'add');
    expect(result.session.views.at(-1)).toEqual(v);
    expect(result.session.revisions).toBe(base.revisions);
    expect(result.session.status).toBe('dirty');
  });

  it('locates only the missing revision in the same project', () => {
    const s = current(), v = lookup('a-layout');
    const partial = { ...s, views: s.views.filter(x => x.revisionId !== v.revisionId),
      revisions: s.revisions.filter(x => x.revisionId !== v.revisionId) };
    expect(needsProject(partial, v)).toBe(true);
    expect(() => withLocatedRevision(partial, emptySession(), v)).toThrow();
    const found = withLocatedRevision(partial, s, v);
    expect(found.heads).toBe(partial.heads);
    expect(found.views).toBe(partial.views);
    expect(needsProject(found, v)).toBe(false);
    expect(needsProject(partial, v)).toBe(true);
  });

  it('stages a located project without rolling back the newer working diagram', () => {
    const p = project(), v = lookup('a-layout');
    const s = withLocatedRevision(emptySession(), current(), v);
    const staged = stageLocatedProject(p, s, v);
    validateProject(staged);
    expect(staged.diagrams.activity.revisionId).toBe('a2');
    expect(staged.parked[0].work).toEqual(p.diagrams.activity);
    expect(p).toEqual(project());
  });

  it('copies or replaces only on explicit choice and preserves the destination ID', () => {
    const s = current(), old = lookup('s-focus'), incoming = { ...old, id: 'another' };
    expect(() => mergeView(s, incoming, 'add')).toThrow();
    expect(() => mergeView(s, incoming, 'copy', old.name)).toThrow();
    const copy = mergeView(s, incoming, 'copy', 'Control');
    expect(copy.target.id).not.toBe(old.id);
    expect(copy.session.views.slice(0,-1)).toEqual(s.views);
    expect(mergeView(s, incoming, 'replace').target.id).toBe(old.id);
    expect(s).toEqual(current());
  });

  it('never replaces another diagram or silently resolves two different collisions', () => {
    const s = current();
    for (const id of ['a-detail','s-overview']) {
      const v = { ...lookup('s-focus'), id };
      expect(importOptions(s,v).existing).toBeUndefined();
      expect(() => mergeView(s,v,'replace')).toThrow();
      expect(mergeView(s,v,'copy','Copy').session.views.length).toBe(s.views.length+1);
    }
  });

  it.each(['version','view version','blank','kind','drawing','scale','range','center','width','scroll','payload','focus','frames','path','depth'])(
    'rejects %s without changing the working session', issue => {
      const s = current(), before = structuredClone(s);
      const f = packet(lookup('q-second')), v = f.view;
      switch (issue) {
        case 'version': f.version = 2; break;
        case 'view version': v.version = 2; break;
        case 'blank': v.name = ' '; break;
        case 'kind': v.kind = 'activity'; break;
        case 'drawing': v.diagramId = 'unknown'; break;
        case 'scale': v.camera.scale = 0; break;
        case 'range': v.camera.scale = 65; break;
        case 'center': v.camera.center.x++; break;
        case 'width': v.camera.canvas.width = -1; break;
        case 'scroll': v.camera.scroll = [{}]; break;
        case 'payload': v.drawing = {}; break;
        case 'focus': v.display.focusPath[1][1] = 'unknown'; break;
        case 'frames': v.display.frames[0].mode = 'wrong'; break;
        case 'path': v.display.frames[0].path = null; break;
        case 'depth': v.display.depth = 4; break;
      }
      expect(() => importOptions(s, readViewFile(f))).toThrow();
      expect(s).toEqual(before);
    });

  it('rejects a missing root or hidden branch rather than opening the whole diagram', () => {
    const s = current();
    for (const id of ['a-layout','a-detail']) expect(() => needsProject(s, { ...lookup(id), revisionId: 'a3' })).toThrow(/區域/);
  });

  it('rejects a broken binding on a sibling even when no saved view visits it', () => {
    const p = structuredClone(fixture);
    const seq = p.revisions.find(r => r.kind === 'sequence')!;
    seq.drawing.references![0].participantBindings.Processor = 'absent';
    p.views = p.views.filter(v => v.kind !== 'sequence');
    expect(() => validateProject(p)).toThrow(/綁定/);
  });

  it('prepares historical native documents before any live change', () => {
    const apply = vi.fn();
    const editors = {} as Record<typeof PROJECT_KINDS[number], DiagramWorkspaceHandle>;
    for (const k of PROJECT_KINDS) editors[k] = {
      importJsonText() {}, fitToView() {}, prepareProjectSnapshot(_raw, work) {
        if (work?.revisionId === 'a1') throw Error('broken');
        return apply;
      },
    };
    expect(() => prepareProject(project(), editors, () => apply)).toThrow(/a1/);
    expect(apply).not.toHaveBeenCalled();
    expect(() => prepareProject({ ...project(), version: 1 }, editors)).toThrow(/v2/);
  });

  it('keeps source text, stale status and library definitions local to their revisions', () => {
    const s = current();
    const doc = (id: string) => materialize(resolveRevision(s,lookup(id)),lookup(id));
    const a = doc('eq-view'), b = doc('eq-edited'), c = doc('s-focus');
    expect(readProcessAlgebra('A',a.meta)?.source).toBeTruthy();
    expect(() => readProcessAlgebra('B',b.meta)).toThrow(/changed/);
    expect(readProcessAlgebra('C',c.meta)).toBeNull();
    expect(a.metadata).toEqual(b.metadata);
    expect(a.metadata).toMatchObject({ referenceDefinitions: [{ name:'OrderSupport' }] });
    expect(s).toEqual(current());
  });
});
