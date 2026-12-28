import { DIAGRAM_FORMATS, type DiagramKind, type DiagramProcessAlgebra } from '../shared/diagramContract';
import { analyzeSource, convertSource } from './core/application/workflow';
import { provideConversionDocument } from './core/semantic/to-conversion-document';
import type { DiagramType } from './core/shared/types';
import { readBehavior, type Behavior } from './behavior';
import { readRevisedBehavior } from './revisedBehavior';
import { projectSmdRecords } from './smdRecords';
import { flowDocument } from './flowDocuments';
import { hasSequenceExtensions, revisedSequence } from './revisedSequence.js';
import { sequenceDocument } from './sequenceDocument';
import { record, validateConversionContext } from './source';
import { checkProcessDocument, diagramCheckOptions, expandRecordedReferences } from './processDocument';
import { formatProcessDiagnostic, type CheckOptions } from './processCompatibility';
import { activityCheck } from '../activity/weakSequence';
import { resolveActivityReferences } from '../activity/sharedSync';
import { projectionEngine } from '#activity-projection';
import { saveActivity } from '../activity/semanticPersistence';
import { generateActivityProjection, type ActivityEditorInput, type ActivityProjection } from '../activity/semanticIntegration';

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

type PreviewSyntax = Pick<CheckOptions, 'allowRecordedPrecedence'>;

function interactionParticipantMap(context: Record<string, unknown>): Record<string, string[]> {
  const source = record(context.interactions ?? context);
  const result: Record<string, string[]> = {};
  for (const [name, raw] of Object.entries(source)) {
    const item = record(raw);
    const participants = [item.from, item.sender, item.to, item.receiver]
      .filter((value): value is string => typeof value === 'string' && value.length > 0);
    if (participants.length) result[name] = [...new Set(participants)];
  }
  return result;
}

function buildDiagram(project: DiagramProcessAlgebra, from: ConvertibleDiagramKind, to: ConvertibleDiagramKind, allowSame: boolean, syntax?: PreviewSyntax): DiagramConversion {
  const sourceType = types[from];
  const targetType = types[to];
  try {
    if (from === to && !allowSame) throw new Error('Choose a different target diagram type.');
    if (allowSame && to === 'activity' && project.context.library) {
      project = { ...project, context: resolveActivityReferences(project.source, project.context) };
    }
    // Cross-diagram conversion also needs the caller's named definitions. In
    // particular, keep context-only `ref Prepare` definitions available to the
    // semantic converter after the source has been normalized.
    const checkOptions = { ...diagramCheckOptions(project), ...(allowSame ? syntax : {}) };
    if (allowSame) {
      // A library process has its own usage sites. Its caller's interaction
      // table is not a declaration of the callee's local names.
      if (to === 'activity' && project.context.library && project.context.processId)
        checkOptions.interactions = undefined;
      const checked = activityCheck(checkProcessDocument(project.source, targetType, checkOptions), project.context);
      // Recorded documents may use the earlier program grammar, whose operator
      // precedence predates the revised language. Its converter validates that
      // grammar and its target rules before building any output.
      if (!checked.compatible) throw new Error(checked.diagnostics.map(formatProcessDiagnostic).join(' '));
      if (to === 'activity' && project.hasNativeObjectFlows && !project.context.objectFlows)
        throw Error('Supply the Activity object flow bindings before regenerating.');
      if (to === 'activity' && record(project.context.smdRecords).mode !== 'authoredPaths') {
        const { input, projection } = generateActivityProjection(project, 'smart', projectionEngine(), { checked,
          sharedNamedPreview: () => {
            const { body, definitions } = readRevisedBehavior(project.source, 'AD', checkOptions);
            return flowDocument(project, body, definitions, 'activity') as ActivityEditorInput;
          },
        });
        const snapshot = saveActivity({ ...input, meta: { ...input.meta, commonGuards: true }, format: DIAGRAM_FORMATS.activity, version: 2 }, projection);
        // Keep the common guard spelling alongside the editor's bracketed label.
        const edges = snapshot.edges.map(edge => ({
          ...edge, guard: typeof edge.label === 'string' && !edge.loopBounds
            ? edge.label.replace(/^\[(.*)\]$/s, '$1') : edge.label,
        }));
        return { kind: to, name: project.name, file: JSON.stringify({ ...snapshot, edges }), activityProjection: projection };
      }
    }
    if (!(allowSame && from === 'state-machine' && to === 'state-machine') && record(project.context.smdRecords).mode === 'authoredPaths')
      throw new Error('Editor-authored SMD paths describe a transition relation, not an executable process. Cross-diagram translation requires behavioral PA.');
    validateConversionContext(project);
    // Resolve recorded definitions for cross-diagram conversions as well as previews.
    // Keep preview-only compatibility checks separate from the conversion grammar.
    const referenceOptions = checkOptions ?? diagramCheckOptions(project);
    // The native Pretty editors allow one bare expression. The shared converter expects named equations.
    const source = project.source.trim();
    let equations = source;
    if (!/^\p{L}[\p{L}\p{N}_]*\s*=|^_[\p{L}\p{N}_]*\s*=/u.test(source)) {
      let entry = 'Process';
      while (referenceOptions.definitions && Object.hasOwn(referenceOptions.definitions, entry)) entry += '_';
      equations = `${entry} = ${source}`;
    }
    const expanded = expandRecordedReferences(equations, checkOptions);
    if (allowSame && from === 'state-machine' && to === 'state-machine') {
      let parsed: { name: string; body: Behavior; definitions: Map<string, Behavior> };
      const analysis = analyzeSource(expanded);
      if (analysis.ast) {
        try {
          parsed = readBehavior(analysis.ast);
        } catch {
          parsed = readRevisedBehavior(expanded, 'SMD', checkOptions);
        }
      } else {
        parsed = readRevisedBehavior(expanded, 'SMD', checkOptions);
      }
      const { name, body, definitions } = parsed;
      const converted = { ...project, name: project.name || name };
      const document = projectSmdRecords(converted, body) ?? flowDocument(converted, body, definitions, 'state-machine', true);
      return { kind: to, name: converted.name, file: JSON.stringify({ ...document, format: DIAGRAM_FORMATS[to] }) };
    }
    const sdPreview = allowSame && to === 'sequence';
    if (sdPreview && hasSequenceExtensions(project.context)) {
      const model = requireSequenceReferenceDefinitions(revisedSequence(project, expanded, checkOptions));
      return { kind: to, name: project.name, file: JSON.stringify(model) };
    }
    const participants = interactionParticipantMap(project.context);
    const result = convertSource(expanded, sourceType, targetType, (ast) => {
      const document = provideConversionDocument(ast);
      return Object.keys(participants).length ? { ...document, interactionParticipants: participants } : document;
    });
    let parsed: { name: string; body: Behavior; definitions: Map<string, Behavior> };
    let outputSource: string;
    if (result.status !== 'success' || !result.targetAst || result.output === null) {
      if (allowSame) {
        parsed = readRevisedBehavior(expanded, targetType, checkOptions);
        outputSource = expanded;
      } else {
        const errors = result.diagnostics.filter((diagnostic) => diagnostic.severity !== 'information');
        const messages = errors
          .map(({ code, message, equationName }) => `${code}${equationName ? ` (${equationName})` : ''}: ${message}`);
        throw new Error(messages.join(' ') || 'The selected conversion is unsupported.');
      }
    } else {
      try {
        parsed = readBehavior(result.targetAst);
        outputSource = result.output;
      } catch (legacyError) {
        if (!allowSame) throw legacyError;
        parsed = readRevisedBehavior(expanded, targetType, checkOptions);
        outputSource = expanded;
      }
    }
    const { name, body, definitions } = parsed;
    const converted = { ...project, name: project.name || name, source: sdPreview ? project.source : outputSource };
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

export function generateProcessDiagram(project: DiagramProcessAlgebra, target: ConvertibleDiagramKind, syntax?: PreviewSyntax): DiagramConversion {
  return buildDiagram(project, target, target, true, syntax);
}

