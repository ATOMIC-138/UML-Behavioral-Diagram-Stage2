import { DIAGRAM_FORMATS, type DiagramKind, type DiagramProcessAlgebra } from '../shared/diagramContract';
import { convertSource } from './core/application/workflow';
import type { DiagramType } from './core/shared/types';
import { readBehavior } from './behavior';
import { flowDocument } from './flowDocuments';
import { sequenceDocument } from './sequenceDocument';
import { validateConversionContext } from './source';

export type ConvertibleDiagramKind = Exclude<DiagramKind, 'block-definition'>;
const types: Record<ConvertibleDiagramKind, DiagramType> = { 'state-machine': 'SMD', sequence: 'SD', activity: 'AD' };

export function isConvertible(kind: DiagramKind): kind is ConvertibleDiagramKind {
  return Object.hasOwn(types, kind);
}

export interface DiagramConversion {
  kind: ConvertibleDiagramKind;
  name: string;
  file: string;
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

export function convertDiagram(project: DiagramProcessAlgebra, from: ConvertibleDiagramKind, to: ConvertibleDiagramKind): DiagramConversion {
  const sourceType = types[from];
  const targetType = types[to];
  try {
    if (from === to) throw new Error('Choose a different target diagram type.');
    validateConversionContext(project.context);
    // The native Pretty editors allow one bare expression. The shared converter expects named equations.
    const source = project.source.trim();
    const equations = /^\p{L}[\p{L}\p{N}_]*\s*=|^_[\p{L}\p{N}_]*\s*=/u.test(source)
      ? source : `Process = ${source}`;
    const result = convertSource(equations, sourceType, targetType);
    if (result.status !== 'success' || !result.targetAst || result.output === null) {
      const messages = result.diagnostics.filter((diagnostic) => diagnostic.severity !== 'information')
        .map(({ code, message, equationName }) => `${code}${equationName ? ` (${equationName})` : ''}: ${message}`);
      throw new Error(messages.join(' ') || 'The selected conversion is unsupported.');
    }
    const { name, body, definitions } = readBehavior(result.targetAst);
    const converted = { ...project, name: project.name || name, source: result.output };
    const document = to === 'sequence'
      ? requireSequenceReferenceDefinitions(sequenceDocument(converted, body, definitions))
      : flowDocument(converted, body, definitions, to);
    return { kind: to, name: converted.name, file: JSON.stringify({ ...document, format: DIAGRAM_FORMATS[to] }) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${sourceType} → ${targetType}: ${message}`, { cause: error });
  }
}
