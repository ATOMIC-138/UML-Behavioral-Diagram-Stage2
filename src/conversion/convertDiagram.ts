import { DIAGRAM_FORMATS, type DiagramKind, type DiagramProcessAlgebra } from '../shared/diagramContract';
import { analyzeSource, convertSource } from './core/application/workflow';
import type { DiagramType } from './core/shared/types';
import { readBehavior } from './behavior';
import { projectSmdRecords } from './smdRecords';
import { flowDocument } from './flowDocuments';
import { revisedSequence } from './revisedSequence.js';
import { sequenceDocument } from './sequenceDocument';
import { record, validateConversionContext } from './source';
import { checkProcessDocument, diagramCheckOptions, expandRecordedReferences } from './processDocument';
import { formatProcessDiagnostic } from './processCompatibility';
import type { ActivityProjection } from '../activity/semanticIntegration';

const types = { 'state-machine': 'SMD', sequence: 'SD', activity: 'AD' } as const satisfies Partial<Record<DiagramKind, DiagramType>>;
export type ConvertibleDiagramKind = keyof typeof types;

export function isConvertible(kind: DiagramKind): kind is ConvertibleDiagramKind {
  return Object.hasOwn(types, kind);
}

export interface DiagramConversion {
  kind: ConvertibleDiagramKind;
  name: string;
  file: string;
  /** Transient handoff for the direct AD preview. Layout/project files remain separate. */
  activityProjection?: ActivityProjection;
}

// Reject a missing definition even if the target builder returned the rest of the diagram.
function requireSequenceReferenceDefinitions(document: ReturnType<typeof sequenceDocument>) {
  const catalog = ('interactionDefinitions' in document ? document.interactionDefinitions : undefined) ?? {};
  for (const diagram of [document, ...Object.values(catalog)]) {
    for (const reference of diagram.references ?? []) {
      const target = reference.targetDiagramId;
      if (typeof target === 'string' && !Object.hasOwn(catalog, target)) {
        throw new Error(`Named reference "${target}" cannot be rendered because the Sequence builder did not produce its definition.`);
      }
    }
  }
  return document;
}

function buildDiagram(project: DiagramProcessAlgebra, from: ConvertibleDiagramKind, to: ConvertibleDiagramKind, allowSame: boolean): DiagramConversion {
  const sourceType = types[from];
  const targetType = types[to];
  try {
    if (from === to && !allowSame) throw new Error('Choose a different target diagram type.');
    if (allowSame) {
      const checked = checkProcessDocument(project.source, targetType, diagramCheckOptions(project));
      // Recorded documents may use the earlier program grammar, whose operator
      // precedence predates the revised language. Its converter validates that
      // grammar and its target rules before building any output.
      if (!checked.compatible) throw new Error(checked.diagnostics.map(formatProcessDiagnostic).join(' '));
    }
    if (!(allowSame && from === 'state-machine' && to === 'state-machine') && record(project.context.smdRecords).mode === 'authoredPaths')
      throw new Error('Editor-authored SMD paths describe a transition relation, not an executable process. Cross-diagram translation requires behavioral PA.');
    validateConversionContext(project);
    // The native Pretty editors allow one bare expression. The shared converter expects named equations.
    const source = project.source.trim();
    const equations = /^\p{L}[\p{L}\p{N}_]*\s*=|^_[\p{L}\p{N}_]*\s*=/u.test(source)
      ? source : `Process = ${source}`;
    if (allowSame && from === 'state-machine' && to === 'state-machine') {
      const analysis = analyzeSource(record(project.context.smdRecords).version === 1 ? expandRecordedReferences(equations, diagramCheckOptions(project)) : equations);
      if (!analysis.ast) {
        const messages = analysis.diagnostics.filter(({ severity }) => severity !== 'information')
          .map(({ code, message }) => `${code}: ${message}`);
        throw new Error(`Revised process algebra check passed, but the current preview converter does not support this syntax yet. ${messages.join(' ')}`);
      }
      const { name, body, definitions } = readBehavior(analysis.ast);
      const converted = { ...project, name: project.name || name };
      const document = projectSmdRecords(converted, body) ?? flowDocument(converted, body, definitions, 'state-machine', true);
      return { kind: to, name: converted.name, file: JSON.stringify({ ...document, format: DIAGRAM_FORMATS[to] }) };
    }
    const sdPreview = allowSame && to === 'sequence';
    const input = sdPreview ? expandRecordedReferences(equations, diagramCheckOptions(project)) : equations;
    const result = convertSource(input, sourceType, targetType);
    if (sdPreview && (project.context.processId || project.context.afo || project.context.coregions ||
        project.context.messageUsages || (Array.isArray(project.context.participants) &&
          result.diagnostics.some(d => d.code.startsWith('PARSE_'))))) {
      const model = revisedSequence(project);
      return { kind: to, name: project.name, file: JSON.stringify(model) };
    }
    if (result.status !== 'success' || !result.targetAst || result.output === null) {
      const errors = result.diagnostics.filter((diagnostic) => diagnostic.severity !== 'information');
      const messages = errors
        .map(({ code, message, equationName }) => `${code}${equationName ? ` (${equationName})` : ''}: ${message}`);
      if (allowSame && errors.some((diagnostic) => diagnostic.code.startsWith('PARSE_'))) {
        throw new Error(`Revised process algebra check passed, but the current preview converter does not support this syntax yet. ${messages.join(' ')}`);
      }
      throw new Error(messages.join(' ') || 'The selected conversion is unsupported.');
    }
    const { name, body, definitions } = readBehavior(result.targetAst);
    const converted = { ...project, name: project.name || name, source: sdPreview ? project.source : result.output };
    const document = to === 'sequence'
      ? requireSequenceReferenceDefinitions(sequenceDocument(converted, body, definitions))
      : flowDocument(converted, body, definitions, to);
    return { kind: to, name: converted.name, file: JSON.stringify({ ...document, format: DIAGRAM_FORMATS[to] }) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${sourceType} → ${targetType}: ${message}`, { cause: error });
  }
}

export function convertDiagram(project: DiagramProcessAlgebra, from: ConvertibleDiagramKind, to: ConvertibleDiagramKind): DiagramConversion { return buildDiagram(project, from, to, false); }

export function generateProcessDiagram(project: DiagramProcessAlgebra, target: ConvertibleDiagramKind): DiagramConversion { return buildDiagram(project, target, target, true); }

