import { describe, expect, it, vi } from 'vitest';
import { ReferenceRegistry } from '../../src/references/referenceRegistry';
import { isValidLayoutModel } from '../../src/sequence/persistence/storage.js';
import { PROJECT_KINDS, prepareProject, readProject, serializeProject, type ProjectKind } from '../../src/shared/projectDocument';
import type { DiagramWorkspaceHandle } from '../../src/shared/diagramContract';

function setup() {
  const restore = vi.fn();
  const workspaces = Object.fromEntries(PROJECT_KINDS.map(kind => [kind, {
    importJsonText: vi.fn(), fitToView: vi.fn(),
    exportProjectSnapshot: () => ({ kind }),
    prepareProjectSnapshot: vi.fn(() => restore),
  }])) as unknown as Record<ProjectKind, DiagramWorkspaceHandle>;
  const project = JSON.parse(serializeProject(workspaces, 'internal-block'));
  return { restore, workspaces, project };
}
describe('project documents', () => {
  it('saves and restores all six diagrams and the active tab', () => {
    const { restore, workspaces, project } = setup();
    expect(Object.keys(project.diagrams)).toEqual([...PROJECT_KINDS]);
    const prepared = prepareProject(project, workspaces);
    expect(prepared.activeDiagram).toBe('internal-block');
    expect(restore).not.toHaveBeenCalled();
    prepared.restore();
    expect(restore).toHaveBeenCalledTimes(6);
  });
  it('opens a five-diagram project without replacing the IBD', () => {
    const { workspaces, project } = setup();
    delete project.diagrams['internal-block'];
    project.activeDiagram = 'interaction-overview';
    prepareProject(project, workspaces).restore();
    expect(workspaces['internal-block'].prepareProjectSnapshot).not.toHaveBeenCalled();
  });
  it('opens old three-diagram projects without replacing absent diagrams', () => {
    const { restore, workspaces, project } = setup();
    delete project.diagrams['block-definition'];
    delete project.diagrams['interaction-overview'];
    delete project.diagrams['internal-block'];
    project.activeDiagram = 'activity';
    prepareProject(project, workspaces).restore();
    expect(restore).toHaveBeenCalledTimes(3);
  });
  it('rejects malformed snapshots and unsupported versions', () => {
    const { project } = setup();
    expect(() => readProject({ ...project, version: 99 })).toThrow();
    project.diagrams['block-definition'] = null;
    expect(() => readProject(project)).toThrow();
  });
  it('does not restore any diagram if preparation fails', () => {
    const { restore, workspaces, project } = setup();
    workspaces['interaction-overview'].prepareProjectSnapshot = () => { throw new Error('invalid IOD'); };
    expect(() => prepareProject(project, workspaces)).toThrow('invalid IOD');
    expect(restore).not.toHaveBeenCalled();
  });
});

describe('ReferenceRegistry.validateDefinitions', () => {
  it('trims valid names and preserves process algebra expressions', () => {
    expect(
      ReferenceRegistry.validateDefinitions([
        { name: '  AuthFlow  ', processAlgebra: '  login -> STOP  ' },
      ]),
    ).toEqual([{ name: 'AuthFlow', processAlgebra: '  login -> STOP  ' }]);
  });

  it('rejects non-arrays, blank fields, and duplicate names', () => {
    expect(() => ReferenceRegistry.validateDefinitions('bad')).toThrow('Invalid project reference definitions.');
    expect(() => ReferenceRegistry.validateDefinitions([{ name: '   ', processAlgebra: 'STOP' }])).toThrow(
      'Reference name must not be empty.',
    );
    expect(() => ReferenceRegistry.validateDefinitions([{ name: 'RefA', processAlgebra: '   ' }])).toThrow(
      'Process-algebra definition must not be empty.',
    );
    expect(() =>
      ReferenceRegistry.validateDefinitions([
        { name: 'RefA', processAlgebra: 'a -> STOP' },
        { name: '  RefA  ', processAlgebra: 'b -> STOP' },
      ]),
    ).toThrow('Duplicate reference name "RefA".');
  });
});

describe('isValidLayoutModel', () => {
  const validModel = {
    diagramId: 'seq-1',
    lifelines: [{ id: 'l1', x: 40 }],
    messages: [{ id: 'm1', interaction: 'ping', sender: 'l1', receiver: 'l1', y: 80 }],
    fragments: [{ id: 'f1', type: 'alt', x: 10, y: 20, width: 100, height: 60 }],
    references: [],
    notes: [],
    activations: [],
  };

  it('accepts a valid sequence layout model', () => {
    expect(isValidLayoutModel(validModel)).toBe(true);
  });

  it('rejects negative fragment dimensions or non-array optional collections', () => {
    expect(
      isValidLayoutModel({
        ...validModel,
        fragments: [{ id: 'f1', type: 'alt', x: 10, y: 20, width: -1, height: 60 }],
      }),
    ).toBe(false);
    expect(isValidLayoutModel({ ...validModel, notes: {} })).toBe(false);
    expect(isValidLayoutModel({ ...validModel, references: 'bad' })).toBe(false);
  });
});
