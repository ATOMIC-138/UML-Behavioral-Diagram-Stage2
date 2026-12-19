import { describe, expect, it } from 'vitest';
import { parseProcess } from '../../src/conversion/processLanguage';
import { checkProcess, formatProcessDiagnostic } from '../../src/conversion/processCompatibility';
import { checkProcessDocument } from '../../src/conversion/processDocument';
import { generateProcessDiagram } from '../../src/conversion/convertDiagram';

describe('revised process language', () => {
  it('checks input before generating an existing diagram preview', () => {
    const project = { name: 'Example', source: 'i1 strict i2', context: {} };
    expect(generateProcessDiagram(project, 'activity').kind).toBe('activity');
    expect(() => generateProcessDiagram({ ...project, source: 'entry(i1 : pseudo(deepH))' }, 'sequence'))
      .toThrow(/entry.*pseudo/s);
    expect(project.source).toBe('i1 strict i2');
  });
  it.each([
    'i1 seq (i2 par i3)',
    '(i1 seq i2) strict (i3 par i4)',
    'i1 alt[g1,g2] i2 alt[g3] i3 alt[-] i4',
    '([expansion[parallel,"orders"]]: ref ProcessOrder)',
    'entry(i1 seq i2 : pseudo(deepH))',
    'fork(i1 . C, i2 >> C) strict join[done]',
    '([swimlanes["Team":"A","B"],inlane["Team":"A"],interrupt[e:i1],defer[e],invariant[ready]]: i1)',
    '(neg: (opt[ready]: i1))',
    'pseudo(fork: i1, i2)',
    'raise["Failure"]',
  ])('parses %s', source => {
    const result = parseProcess(source);
    expect(result.diagnostics).toEqual([]);
    expect(result.ast).not.toBeNull();
  });

  it('retains grouping, operator spellings, guards and attributes', () => {
    const chain = parseProcess('i1 >> i2 . i3 strict i4').ast!;
    expect(chain.operators?.map(o => o.text)).toEqual(['>>','.','strict']);
    expect(chain.operators?.map(o => o.span.start.column)).toEqual([4,10,15]);
    const alt = parseProcess('i1 alt[g1,g2] i2 alt[g3] i3 alt[-] i4').ast!;
    expect(alt.guards?.map(g => g.text)).toEqual(['g1','g2','g3','-']);
    const attr = parseProcess('([expansion[parallel,"orders"]]: ref ProcessOrder)').ast!.attributes![0];
    expect(attr.mode).toBe('parallel');
    expect(attr.binding).toBe('"orders"');
  });

  it.each([
    ['i1 seq (i2 par )', 16],
    ['i1 alt i2 par i3', 11],
    ['i1 trailing', 4],
    ['([expansion[wrong]]: i1)', 13],
    ['i1\ntrailing', 1],
  ])('rejects malformed input %s', (source, column) => {
    const result = parseProcess(source as string);
    expect(result.ast).toBeNull();
    expect(result.diagnostics[0].span.start.column).toBe(column);
  });

  it('separates syntax from compatibility and preserves input across targets', () => {
    const source = 'entry(i1 : pseudo(deepH))';
    const sd = checkProcess(source, 'SD');
    expect(sd.validSyntax).toBe(true);
    expect(sd.compatible).toBe(false);
    expect(sd.diagnostics.map(d => [d.text, d.span.start.column])).toEqual([['entry',1],['pseudo',12]]);
    expect(checkProcess(source, 'SMD')).toMatchObject({ source, compatible: true });
    expect(checkProcess('i1 strict i2', 'SD').compatible).toBe(true);
    expect(checkProcess('i1 strict i2', 'AD').compatible).toBe(true);
    expect(checkProcess('i1 seq (i2 par )', 'SD').diagnostics.every(d => d.code === 'PROCESS_SYNTAX')).toBe(true);
  });

  it('checks IOD references and inline SD contents in their respective roles', () => {
    const definitions = {
      ChargeCard: { kind: 'interaction' as const, source: 'i1' },
      RejectPayment: { kind: 'AD' as const, source: 'i2' },
    };
    const source = 'ref ChargeCard alt ref RejectPayment';
    const result = checkProcess(source, 'IOD', { definitions });
    expect(result.diagnostics).toMatchObject([{ code: 'PROCESS_REFERENCE_TYPE', text: 'RejectPayment' }]);
    expect(checkProcess(source, 'IOD', { definitions: {
      ...definitions, RejectPayment: { kind: 'SD', source: '(neg: i2)' },
    } }).compatible).toBe(true);
    const inline = '(neg: i1 par i2)';
    expect(checkProcess(inline, 'IOD', { inlineInteractions: [{ start: 0, end: inline.length }] }).compatible).toBe(true);
    expect(checkProcess('entry(i1 : i2)', 'IOD', { inlineInteractions: [{ start: 0, end: 14 }] }).compatible).toBe(false);
  });

  it('reports missing definitions and recursion in context without hiding other paths', () => {
    const missing = checkProcess('ref MissingOrder', 'AD');
    expect(missing.diagnostics[0]).toMatchObject({ code: 'PROCESS_UNDEFINED_REFERENCE', text: 'MissingOrder',
      span: { start: { line: 1, column: 5 } } });
    const result = checkProcess('ref A alt ref B', 'SD', { definitions: {
      A: { kind: 'SD', source: 'ref A' },
      B: { kind: 'SD', source: 'entry(i1 : pseudo(deepH))', origin: 'node-b' },
    } });
    expect(result.diagnostics.map(d => d.code)).toEqual(['PROCESS_RECURSIVE_REFERENCE','PROCESS_UNSUPPORTED','PROCESS_UNSUPPORTED']);
    expect(result.diagnostics[1]).toMatchObject({ origin: 'node-b', path: ['SD:B'] });
  });

  it('locates document and generated source diagnostics without mutating input', () => {
    const source = 'First = i1\nSystem = entry(i1 : pseudo(deepH))';
    const result = checkProcessDocument(source, 'SD', { sourceMap: [{ start: 20, end: source.length, elementId: 'state-1' }] });
    expect(result.diagnostics[0].span.start).toMatchObject({ line: 2, column: 10 });
    expect(result.diagnostics[0].origin).toBe('state-1');
    expect(formatProcessDiagnostic(result.diagnostics[0])).toContain('Line 2, column 10');
    expect(result.source).toBe(source);
  });

  it('supports default preview expression and clearly reports unsupported revised syntax in legacy converter', () => {
    const project = { name: 'Default', source: 'i1 alt[g1,g2] i2', context: {} };
    expect(generateProcessDiagram(project, 'state-machine').kind).toBe('state-machine');
    expect(generateProcessDiagram(project, 'activity').kind).toBe('activity');
    expect(generateProcessDiagram({
      ...project,
      context: { interactions: { i1: { from: 'A', to: 'B' }, i2: { from: 'B', to: 'A' } } },
    }, 'sequence').kind).toBe('sequence');
    expect(() => generateProcessDiagram({ ...project, source: 'i1 alt[g1,g2] i2 alt[g3] i3 alt[-] i4' }, 'state-machine'))
      .toThrow(/preview converter does not support this syntax yet/i);
  });

  it('checks attribute bodies in the enclosing role for IOD', () => {
    const result = checkProcess('([interrupt[e: raise["Fail"]]]: i1)', 'IOD');
    expect(result.compatible).toBe(false);
    expect(result.diagnostics.map(d => d.text)).toEqual(['interrupt[e: raise["Fail"]]', 'raise']);
  });

  it('ignores equation-like lines inside brackets and preserves caller definition kinds', () => {
    const multiline = 'i1 alt[a,\nb = 1] i2';
    expect(checkProcessDocument(multiline, 'SD')).toMatchObject({ validSyntax: true, compatible: true });
    const typed = checkProcessDocument(
      'RejectPayment = i2\nMain = ref RejectPayment',
      'IOD',
      { definitions: { RejectPayment: { kind: 'AD', source: 'i2' } } },
    );
    expect(typed.diagnostics).toMatchObject([{ code: 'PROCESS_REFERENCE_TYPE', text: 'RejectPayment' }]);
  });

  it('validates legacy augmented behavior[ref ...] targets and suggests SD/AD alternatives', () => {
    const missing = checkProcess('(-,-,name[i1],behavior[ref MissingProc])', 'SD');
    expect(missing.diagnostics).toMatchObject([{ code: 'PROCESS_UNDEFINED_REFERENCE', text: 'MissingProc' }]);
    expect(formatProcessDiagnostic(checkProcess('i1 seq i2', 'AD').diagnostics[0])).toContain('Sequence Diagram');
    expect(formatProcessDiagnostic(checkProcess('raise["Fail"]', 'SD').diagnostics[0])).toContain('Activity Diagram');
  });
});

