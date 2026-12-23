import { useEffect, useRef, useState } from 'react';
import { checkProcessDocument, diagramCheckOptions } from '../conversion/processDocument';
import { formatProcessDiagnostic, type CheckOptions, type ProcessCheck, type ProcessTarget } from '../conversion/processCompatibility';
import { generateProcessDiagram } from '../conversion/convertDiagram';
import type { ConvertibleDiagramKind, DiagramConversion } from '../conversion/convertDiagram';
import type { DiagramProcessAlgebra } from '../shared/diagramContract';
import { DIAGRAM_FORMATS } from '../shared/diagramContract';
import { generateActivityProjection, type ActivityEditorInput } from '../activity/semanticIntegration';
import { loadActivityEngine } from '../activity/loadActivityEngine';
import { useOptionalStructure } from './mns/structureContext';

const kinds: Record<Exclude<ProcessTarget, 'IOD'>, ConvertibleDiagramKind> = {
  SD: 'sequence', SMD: 'state-machine', AD: 'activity',
};
export function ProcessInspector({ initialTarget, loadCurrent, onGenerated }: {
  initialTarget: ProcessTarget;
  loadCurrent: () => DiagramProcessAlgebra | null | undefined;
  onGenerated: (result: DiagramConversion) => void;
}) {
  const [source, setSource] = useState('i1 alt[g1,g2] i2');
  const [target, setTarget] = useState<ProcessTarget>(initialTarget);
  const [result, setResult] = useState<ProcessCheck | null>(null);
  const [project, setProject] = useState<DiagramProcessAlgebra | null>(null);
  const [notice, setNotice] = useState('');
  const [definition, setDefinition] = useState('');
  const [contextText, setContextText] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const structure = useOptionalStructure();
  useEffect(() => { setTarget(initialTarget); setResult(null); setDefinition(''); }, [initialTarget]);
  function attachStructureLibrary() {
    if (!structure?.lib) return;
    try {
      const base = contextText.trim() ? JSON.parse(contextText) : (project?.context ?? {});
      if (!base || typeof base !== 'object' || Array.isArray(base)) throw new Error('Check context must be a JSON object.');
      setContextText(JSON.stringify({ ...base, structureLibrary: structure.lib }, null, 2));
      setResult(null);
      setNotice('Attached the active v2 Structure Library to the check context.');
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    }
  }
  const options = (): CheckOptions => {
    if (contextText.trim()) {
      const value = JSON.parse(contextText) as CheckOptions;
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Check context must be a JSON object.');
      for (const item of Object.values(value.definitions ?? {})) {
        if (!item || typeof item.source !== 'string' || !['interaction','SD','SMD','AD','IOD'].includes(item.kind)) {
          throw new Error('Each definition needs a kind and source.');
        }
      }
      if (value.inlineInteractions && (!Array.isArray(value.inlineInteractions) ||
        value.inlineInteractions.some(b => !Number.isInteger(b.start) || !Number.isInteger(b.end) || b.start < 0 || b.end < b.start))) {
        throw new Error('Inline boundaries need valid start and end offsets.');
      }
      return { ...value, ...diagramCheckOptions({ name: project?.name ?? 'Process', source, context: value as Record<string, unknown> }) };
    }
    return project ? diagramCheckOptions(project) : {};
  };
  function check() {
    try {
      const next = checkProcessDocument(source, target, options());
      setResult(next); setDefinition(''); setNotice('');
      return next;
    } catch (e) {
      setResult(null); setNotice(e instanceof Error ? e.message : String(e));
      return null;
    }
  }
  function load() {
    try {
      const current = loadCurrent();
      if (!current) { setNotice('The current diagram has no recorded process expression.'); return; }
      setProject(current); setSource(current.source); setContextText(JSON.stringify(current.context, null, 2)); setResult(null); setDefinition('');
      setNotice((current.context.smdRecords as { mode?: string } | undefined)?.mode === 'authoredPaths'
        ? 'Loaded structural PA authored by diagram editing; the original behavior expression is retained in model records. Cross-diagram conversion requires behavioral PA.'
        : 'Loaded the recorded expression.');
    } catch (e) { setNotice(String(e)); }
  }
  async function generate() {
    const checked = check();
    if (!checked?.compatible || target === 'IOD') return;
    try {
      const model = {
        name: project?.name ?? 'Process', source, context: contextText.trim() ? JSON.parse(contextText) as Record<string, unknown> : project?.context ?? {},
      };
      if (target === 'AD') {
        if (!window.ActivityUML) await loadActivityEngine();
        if (!window.ActivityUML) throw new Error('Activity diagram engine is unavailable.');
        const { input: diagram, projection } = generateActivityProjection(model, 'smart', window.ActivityUML, {
          checked,
          sharedNamedPreview: () => JSON.parse(generateProcessDiagram(model, 'activity').file) as ActivityEditorInput,
        });
        onGenerated({
          kind: 'activity', name: model.name, activityProjection: projection,
          file: JSON.stringify({ ...diagram, format: DIAGRAM_FORMATS.activity, version: 2 }),
        });
      } else {
        onGenerated(generateProcessDiagram(model, kinds[target]));
      }
    } catch (e) { setNotice(e instanceof Error ? e.message : String(e)); }
  }
  return <details className="process-inspector">
    <summary>Process Algebra · syntax and diagram compatibility</summary>
    <div className="process-inspector-body">
      <label>Process expression
        <textarea ref={input} value={source} rows={4} spellCheck={false}
          placeholder="e.g. i1 alt[g1,g2] i2 or i1 alt[g1,g2] i2 alt[g3] i3 alt[-] i4"
          onChange={e => { setSource(e.target.value); setResult(null); setDefinition(''); setNotice(''); }} />
      </label>
      <div className="process-inspector-actions">
        <button type="button" onClick={load}>Load current diagram</button>
        <label htmlFor="process-target-select">Target</label>
        <select id="process-target-select" value={target} onChange={e => { setTarget(e.target.value as ProcessTarget); setResult(null); setDefinition(''); }}>
          {(['SD','SMD','AD','IOD'] as const).map(t => <option key={t}>{t}</option>)}
        </select>
        <button type="button" onClick={check}>Check</button>
        <button type="button" disabled={target === 'IOD'} onClick={generate}>Generate preview</button>
      </div>
      <details>
        <summary>Model records, definitions and IOD boundaries</summary>
        <label>Optional model/check context (JSON)
          <textarea rows={4} value={contextText} spellCheck={false}
            placeholder={'{"definitions":{"ChargeCard":{"kind":"interaction","source":"i1"}}}'}
            onChange={e => { setContextText(e.target.value); setResult(null); setNotice(''); }} />
        </label>
        <button type="button" disabled={structure?.lib?.version !== 2} onClick={attachStructureLibrary}>
          Attach active Structure Library
        </button>
      </details>
      {notice && <p role="status">{notice}</p>}
      {result && <div aria-live="polite">
        <p>{result.validSyntax ? 'Valid process algebra.' : 'Syntax error.'} {result.validSyntax && (result.compatible ? 'Compatible with the selected diagram.' : 'The selected diagram cannot display this expression.')}</p>
        <ul>{result.diagnostics.map((d, i) => <li key={i}>
          <button type="button" onClick={() => {
            if (d.path?.length) setDefinition(d.source);
            else {
              setDefinition(''); input.current?.focus();
              input.current?.setSelectionRange(d.span.start.offset, d.span.end.offset);
            }
          }}>{formatProcessDiagnostic(d)}{d.origin ? ' Model element: ' + d.origin : ''}</button>
          {d.path?.length ? <button type="button" onClick={() => {
            setDefinition(d.source);
            requestAnimationFrame(() => {
              const el = document.getElementById('process-definition-source') as HTMLTextAreaElement | null;
              el?.focus(); el?.setSelectionRange(d.span.start.offset, d.span.end.offset);
            });
          }}>Locate in definition</button> : null}
        </li>)}</ul>
        {definition && <textarea id="process-definition-source" aria-label="Referenced definition" readOnly value={definition} rows={3} />}
      </div>}
    </div>
  </details>;
}

