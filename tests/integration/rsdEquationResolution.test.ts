import { expect, it } from 'vitest';
import fixture from '../../fixtures/rs-order-conversion.smd.json';
import { generateProcessDiagram } from '../../src/conversion/convertDiagram';
import { checkProcessDocument, diagramCheckOptions } from '../../src/conversion/processDocument';

const targets = [
  ['SD', 'sequence'],
  ['SMD', 'state-machine'],
  ['AD', 'activity'],
] as const;

for (const [target, kind] of targets) {
  const project = (source: string) => ({
    name: 'Order',
    source,
    context: {
      ...structuredClone(fixture.meta.context),
      definitions: {
        Prepare: { kind: target, source: 'ref Step' },
        Step: { kind: target, source: 'i2 . C' },
      },
    },
  });

  it(target + ' rejects duplicate local definitions before choosing a reference body', () => {
    const p = project('Main = ref Prepare\r\nPrepare = i1\r\n  Prepare = i2');
    expect(checkProcessDocument(p.source, target, diagramCheckOptions(p))).toMatchObject({
      compatible: false,
      diagnostics: [{
        code: 'SEMANTIC_DUPLICATE_EQUATION', text: 'Prepare',
        span: { start: { line: 3, column: 3 }, end: { line: 3, column: 10 } },
      }],
    });
    expect(() => generateProcessDiagram(p, kind)).toThrow(/Line 3, column 3.*Duplicate/);
  });

  it(target + ' permits a single local override and transitive context references', () => {
    for (const source of ['Main = ref Prepare\nPrepare = i1 . C', 'ref Prepare']) {
      const p = project(source);
      const before = structuredClone(p);
      expect(checkProcessDocument(source, target, diagramCheckOptions(p)).compatible).toBe(true);
      expect(JSON.parse(generateProcessDiagram(p, kind).file).format).toBeTruthy();
      expect(p).toEqual(before);
    }
  });

  it(target + ' blocks a missing nested reference without building a placeholder', () => {
    const p = project('ref Prepare');
    p.context.definitions.Prepare.source = 'ref Missing';
    expect(checkProcessDocument(p.source, target, diagramCheckOptions(p)).compatible).toBe(false);
    expect(() => generateProcessDiagram(p, kind)).toThrow(/Missing/);
  });
}
