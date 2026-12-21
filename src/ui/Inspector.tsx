/** Property editor for the selected vertex, transition or region. Edits apply as you type. */
import { useId, useMemo, useRef, useState } from 'react';
import { addOrthogonalRegion, updateEdge, updateNode, updateRegion, type ElementKind } from '../editor/editorActions';
import type { Selection } from '../editor/useDiagramInteraction';
import { listDeclaredOperations, listDeclaredSignals, useOptionalStructure } from './mns/structureContext';
import type {
  InternalTransition,
  LayoutDirection,
  RegionNode,
  RegionRole,
  StateBehaviors,
  StateMachineDocument,
  StateNode,
  TransitionEventKind,
  TransitionTrigger,
  TransitionEdge,
} from '../types/graph';
import { VERTEX_OPTIONS, vertexChoiceOf, vertexFields } from './elementOptions';

export interface InspectorProps {
  doc: StateMachineDocument | null;
  selection: Selection | null;
  direction: LayoutDirection;
  onChange: (doc: StateMachineDocument) => void;
  onToggleCollapse: (regionId: string, collapsed: boolean) => void;
  /** Absent where elements cannot be removed. */
  onDelete?: (kind: ElementKind, id: string) => void;
  onOpenSubmachine?: (id: string) => void;
}

function TextField(props: { label: string; value: string | undefined; list?: string; onChange: (value: string | undefined) => void }) {
  return (
    <label className="field">
      <span>{props.label}</span>
      <input
        type="text"
        list={props.list}
        value={props.value ?? ''}
        onChange={(event) => props.onChange(event.target.value || undefined)}
      />
    </label>
  );
}

/**
 * Several values in one box, one per line or comma separated. The box keeps what
 * was typed, so a half-finished line is not tidied away while typing.
 */
/** Split comma-separated lists while preserving parenthesized parameter lists like update(x, y). */
function splitBalanced(text: string, separator: '\n' | ','): string[] {
  if (separator === '\n') return text.split('\n').map((item) => item.trim()).filter(Boolean);
  const items: string[] = [];
  let current = '';
  let depth = 0;
  for (const ch of text) {
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if ((ch === ')' || ch === ']' || ch === '}') && depth > 0) depth--;
    if (ch === ',' && depth === 0) {
      const trimmed = current.trim();
      if (trimmed) items.push(trimmed);
      current = '';
      continue;
    }
    current += ch;
  }
  const tail = current.trim();
  if (tail) items.push(tail);
  return items;
}

function ListField(props: {
  label: string;
  value: string[] | undefined;
  separator: '\n' | ',';
  onChange: (value: string[] | undefined) => void;
}) {
  const lines = props.separator === '\n';
  const format = (items: string[] | undefined) => items?.join(lines ? '\n' : ', ') ?? '';
  const parse = (text: string) => {
    const items = splitBalanced(text, props.separator);
    return items.length > 0 ? items : undefined;
  };
  const [draft, setDraft] = useState(() => format(props.value));
  const canonical = format(props.value);
  const lastCanonical = useRef(canonical);
  if (canonical !== lastCanonical.current) {
    lastCanonical.current = canonical;
    if (format(parse(draft)) !== canonical) setDraft(canonical);
  }
  const edit = (text: string) => {
    setDraft(text);
    const items = parse(text);
    lastCanonical.current = format(items);
    props.onChange(items);
  };
  return (
    <label className="field">
      <span>{props.label}</span>
      {lines ? (
        <textarea rows={2} value={draft} onChange={(event) => edit(event.target.value)} />
      ) : (
        <input type="text" value={draft} onChange={(event) => edit(event.target.value)} />
      )}
    </label>
  );
}

function Hidden(props: { checked: boolean | undefined; onChange: (value: true | undefined) => void }) {
  return (
    <label className="field-check">
      <input
        type="checkbox"
        checked={props.checked ?? false}
        onChange={(event) => props.onChange(event.target.checked || undefined)}
      />
      不顯示名稱
    </label>
  );
}

function ConnectionPointBindings(props: {
  label: string;
  value: Record<string, string> | undefined;
  onChange: (value: Record<string, string> | undefined) => void;
}) {
  const [localId, setLocalId] = useState('');
  const [definitionId, setDefinitionId] = useState('');
  const bindings = props.value ?? {};
  const write = (next: Record<string, string>) => props.onChange(Object.keys(next).length ? next : undefined);
  return (
    <fieldset>
      <legend>{props.label}</legend>
      {Object.entries(bindings).map(([local, target]) => (
        <div className="field" key={local}>
          <span>{local} → {target}</span>
          <button type="button" onClick={() => {
            const next = { ...bindings };
            delete next[local];
            write(next);
          }}>Remove binding</button>
        </div>
      ))}
      <label className="field"><span>Usage point ID</span><input value={localId} onChange={(event) => setLocalId(event.target.value)} /></label>
      <label className="field"><span>Definition point ID</span><input value={definitionId} onChange={(event) => setDefinitionId(event.target.value)} /></label>
      <button type="button" disabled={!localId.trim() || !definitionId.trim()} onClick={() => {
        write({ ...bindings, [localId.trim()]: definitionId.trim() });
        setLocalId('');
        setDefinitionId('');
      }}>Bind connection point</button>
    </fieldset>
  );
}

function TriggerEventFields(props: {
  value: TransitionTrigger[] | undefined;
  opListId?: string;
  sigListId?: string;
  onChange: (value: TransitionTrigger[] | undefined) => void;
}) {
  const events = props.value ?? [];
  const kinds: TransitionEventKind[] = ['call', 'signal', 'after', 'at', 'when', 'completion'];
  const update = (index: number, patch: Partial<TransitionTrigger>) => {
    const next = events.map((event, i) => i === index ? { ...event, ...patch } : event);
    props.onChange(next.length ? next : undefined);
  };
  const changeKind = (index: number, kind: TransitionEventKind) => {
    const current = events[index];
    const nextEvent: TransitionTrigger = { kind };
    if (kind === 'call' || kind === 'signal') {
      if (current.name !== undefined) nextEvent.name = current.name;
      if (current.arguments !== undefined) nextEvent.arguments = current.arguments;
      if (kind === 'call' && current.operationRefId !== undefined) nextEvent.operationRefId = current.operationRefId;
      if (kind === 'signal' && current.signalRefId !== undefined) nextEvent.signalRefId = current.signalRefId;
    } else if (kind !== 'completion') {
      if (current.expression !== undefined) nextEvent.expression = current.expression;
      if ((kind === 'after' || kind === 'at') && current.unit !== undefined) nextEvent.unit = current.unit;
    }
    const next = events.map((event, i) => i === index ? nextEvent : event);
    props.onChange(next.length ? next : undefined);
  };
  return (
    <fieldset>
      <legend>Typed Trigger Events</legend>
      {events.map((event, index) => (
        <div className="behavior-edit-form" key={`${event.kind}-${index}`}>
          <label className="field"><span>Event kind</span><select value={event.kind} onChange={(e) => changeKind(index, e.target.value as TransitionEventKind)}>
            {kinds.map((kind) => <option key={kind} value={kind}>{kind}</option>)}
          </select></label>
          {(event.kind === 'call' || event.kind === 'signal') ? <>
            <TextField label="Name" value={event.name} onChange={(name) => update(index, { name })} />
            <TextField label="Arguments (comma-separated)" value={event.arguments?.join(', ')} onChange={(value) => {
              const args = value ? splitBalanced(value, ',') : [];
              update(index, { arguments: args.length ? args : undefined });
            }} />
            {event.kind === 'call' && (
              <TextField label="Operation reference ID" list={props.opListId} value={event.operationRefId} onChange={(operationRefId) => update(index, { operationRefId })} />
            )}
            {event.kind === 'signal' && (
              <TextField label="Signal reference ID" list={props.sigListId} value={event.signalRefId} onChange={(signalRefId) => update(index, { signalRefId })} />
            )}
          </> : event.kind !== 'completion' ? <>
            <TextField label="Expression" value={event.expression} onChange={(expression) => update(index, { expression })} />
            {(event.kind === 'after' || event.kind === 'at') && <TextField label="Unit" value={event.unit} onChange={(unit) => update(index, { unit })} />}
          </> : null}
          <button type="button" onClick={() => props.onChange(events.filter((_, i) => i !== index))}>Remove event</button>
        </div>
      ))}
      <button type="button" onClick={() => props.onChange([...events, { kind: 'call' }])}>Add typed event</button>
    </fieldset>
  );
}

function DeleteButton(props: Pick<InspectorProps, 'onDelete'> & { kind: ElementKind; id: string; label: string }) {
  const { onDelete, kind, id, label } = props;
  return onDelete ? (
    <button type="button" className="danger" onClick={() => onDelete(kind, id)}>
      {label}
    </button>
  ) : null;
}

const BEHAVIOR_LISTS = [
  { key: 'entry', label: 'entry（每行一項）' },
  { key: 'do', label: 'do（每行一項）' },
  { key: 'exit', label: 'exit（每行一項）' },
  { key: 'defer', label: 'defer（每行一項）' },
] as const;

function BehaviorFields(props: {
  value: StateBehaviors | undefined;
  onChange: (value: StateBehaviors | undefined) => void;
  onOpenReference?: (id: string) => void;
}) {
  const set = (changes: StateBehaviors) => {
    const next = Object.fromEntries(
      Object.entries({ ...props.value, ...changes }).filter(([, item]) => item !== undefined),
    ) as StateBehaviors;
    props.onChange(Object.keys(next).length > 0 ? next : undefined);
  };
  return (
    <fieldset>
      <legend>Behaviors</legend>
      {BEHAVIOR_LISTS.map(({ key, label }) => (
        <ListField
          key={key}
          label={label}
          separator={'\n'}
          value={props.value?.[key]}
          onChange={(items) => set({ [key]: items })}
        />
      ))}
      <TextField label="invariant" value={props.value?.invariant} onChange={(invariant) => set({ invariant })} />
      <details>
        <summary>Process definition references</summary>
        {(['entry', 'do', 'exit'] as const).map(phase => (
          <div key={phase}>
            <ListField label={phase + ' process IDs'} separator={'\n'} value={props.value?.processReferences?.[phase]}
              onChange={items => set({ processReferences: { ...props.value?.processReferences, [phase]: items ?? [] } })} />
            {props.onOpenReference && (props.value?.processReferences?.[phase] ?? []).map(refId => (
              <button key={refId} type="button" onClick={() => props.onOpenReference!(refId)}>
                Open {phase} definition: {refId}
              </button>
            ))}
          </div>
        ))}
      </details>
    </fieldset>
  );
}

function InternalTransitionFields(props: {
  doc: StateMachineDocument;
  value: InternalTransition[] | undefined;
  onChange: (value: InternalTransition[] | undefined) => void;
}) {
  const items = props.value ?? [];
  const set = (id: string, changes: Partial<InternalTransition>) =>
    props.onChange(
      items.map((item) => {
        if (item.id !== id) return item;
        // Typing a part replaces the imported wording, which would otherwise hide it.
        const next = { ...item, ...changes, sourceText: undefined };
        return Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)) as unknown as InternalTransition;
      }),
    );
  const add = () => {
    const taken = new Set(
      [...props.doc.nodes, ...props.doc.regions].flatMap((item) => item.internalTransitions ?? []).map((t) => t.id),
    );
    let n = 1;
    while (taken.has(`user-internal-${n}`)) n++;
    props.onChange([...items, { id: `user-internal-${n}`, triggers: ['event'] }]);
  };
  return (
    <fieldset>
      <legend>內部轉移</legend>
      {items.map((item) => (
        <div key={item.id} className="internal-transition">
          <ListField
            label="Triggers"
            separator=","
            value={item.triggers}
            onChange={(triggers) => set(item.id, { triggers })}
          />
          <TextField label="Guard" value={item.guard} onChange={(guard) => set(item.id, { guard })} />
          <TextField label="Effect" value={item.effect} onChange={(effect) => set(item.id, { effect })} />
          <button
            type="button"
            onClick={() => {
              const rest = items.filter((other) => other.id !== item.id);
              props.onChange(rest.length > 0 ? rest : undefined);
            }}
          >
            刪除此內部轉移
          </button>
        </div>
      ))}
      <button type="button" onClick={add}>
        新增內部轉移
      </button>
    </fieldset>
  );
}

function VertexForm({
  doc,
  node,
  direction,
  onChange,
  onDelete,
  onOpenSubmachine,
}: InspectorProps & { doc: StateMachineDocument; node: StateNode }) {
  const set = (patch: Parameters<typeof updateNode>[2]) => onChange(updateNode(doc, node.id, patch, direction));
  const choice = vertexChoiceOf(node);
  return (
    <>
      <h2>狀態屬性</h2>
      <label className="field">
        <span>類型</span>
        <select
          value={choice}
          onChange={(event) => {
            const next = VERTEX_OPTIONS.find((option) => option.value === event.target.value);
            if (next) set(vertexFields(next.value));
          }}
        >
          {VERTEX_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <TextField label="名稱" value={node.label} onChange={(label) => set({ label })} />
      <Hidden checked={node.anonymous} onChange={(anonymous) => set({ anonymous })} />
      {choice === 'state' && (
        <label className="field-check">
          <input
            type="checkbox"
            checked={node.showCompositeIndicator ?? false}
            onChange={(event) => set({ showCompositeIndicator: event.target.checked || undefined })}
          />
          顯示複合狀態指標 (⊕)
        </label>
      )}
      {choice === 'submachine' && (
        <>
          <TextField
            label="子狀態機名稱"
            value={node.submachine?.displayName}
            onChange={(displayName) =>
              set({ submachine: { id: node.submachine?.id ?? `${node.id}-ref`, displayName } })
            }
          />
          <TextField
            label="參照 ID"
            value={node.submachine?.id}
            onChange={(id) => set({ submachine: { ...node.submachine, id: id ?? `${node.id}-ref` } })}
          />
          {onOpenSubmachine && node.submachine?.id && (
            <button type="button" onClick={() => onOpenSubmachine(node.submachine!.id)}>Open submachine definition</button>
          )}
          <ConnectionPointBindings
            label="Entry point bindings"
            value={node.submachine?.entryPointBindings}
            onChange={(entryPointBindings) => set({ submachine: { ...node.submachine!, entryPointBindings } })}
          />
          <ConnectionPointBindings
            label="Exit point bindings"
            value={node.submachine?.exitPointBindings}
            onChange={(exitPointBindings) => set({ submachine: { ...node.submachine!, exitPointBindings } })}
          />
        </>
      )}
      {(choice === 'state' || choice === 'submachine') && (
        <>
          <BehaviorFields value={node.behaviors} onChange={(behaviors) => set({ behaviors })} onOpenReference={onOpenSubmachine} />
          <InternalTransitionFields
            doc={doc}
            value={node.internalTransitions}
            onChange={(internalTransitions) => set({ internalTransitions })}
          />
        </>
      )}
      <DeleteButton onDelete={onDelete} kind="node" id={node.id} label="刪除此狀態" />
    </>
  );
}

function TransitionForm({
  doc,
  edge,
  onChange,
  onDelete,
}: InspectorProps & { doc: StateMachineDocument; edge: TransitionEdge }) {
  const set = (patch: Parameters<typeof updateEdge>[2]) => onChange(updateEdge(doc, edge.id, patch));
  const structure = useOptionalStructure();
  const opListId = useId();
  const sigListId = useId();
  const declaredOps = useMemo(() => listDeclaredOperations(structure?.lib ?? null), [structure?.lib]);
  const declaredSignals = useMemo(() => listDeclaredSignals(structure?.lib ?? null), [structure?.lib]);
  return (
    <>
      <h2>轉移屬性</h2>
      <p className="hint">
        {edge.source} → {edge.target}
      </p>
      {declaredOps.length > 0 && (
        <datalist id={opListId}>
          {declaredOps.map((op) => <option key={op.id} value={op.id}>{op.signature}</option>)}
        </datalist>
      )}
      {declaredSignals.length > 0 && (
        <datalist id={sigListId}>
          {declaredSignals.map((sig) => <option key={sig.id} value={sig.id}>{sig.name}</option>)}
        </datalist>
      )}
      <label className="field">
        <span>Transition kind</span>
        <select value={edge.transitionKind ?? 'external'} onChange={(event) => set({ transitionKind: event.target.value as 'external' | 'local' })}>
          <option value="external">External</option>
          <option value="local">Local</option>
        </select>
      </label>
      <ListField
        label="Triggers（逗號分隔）"
        separator=","
        value={edge.triggers}
        onChange={(triggers) => set({ triggers })}
      />
      <TriggerEventFields
        value={edge.triggerEvents}
        opListId={declaredOps.length > 0 ? opListId : undefined}
        sigListId={declaredSignals.length > 0 ? sigListId : undefined}
        onChange={(triggerEvents) => set({ triggerEvents })}
      />
      <TextField label="Guard" value={edge.guard} onChange={(guard) => set({ guard })} />
      <label className="field">
        <span>Effect</span>
        <textarea rows={2} value={edge.effect ?? ''} onChange={(event) => set({ effect: event.target.value || undefined })} />
      </label>
      {doc.meta?.protocol === true && (
        <fieldset>
          <legend>Protocol Transition Contract</legend>
          {(['operation', 'operationRefId', 'precondition', 'postcondition'] as const).map((key) => (
            <TextField
              key={key}
              label={key === 'operationRefId' ? 'Operation reference ID' : key[0].toUpperCase() + key.slice(1)}
              list={key === 'operationRefId' && declaredOps.length > 0 ? opListId : undefined}
              value={edge.protocolContract?.[key]}
              onChange={(value) => {
                const contract = { ...edge.protocolContract, [key]: value };
                const next = Object.fromEntries(Object.entries(contract).filter(([, item]) => item !== undefined));
                set({ protocolContract: Object.keys(next).length ? next : undefined });
              }}
            />
          ))}
        </fieldset>
      )}
      <TextField label="標籤文字" value={edge.label} onChange={(label) => set({ label })} />
      <p className="hint">填了 Triggers、Guard 或 Effect 時，圖上顯示它們的組合，不顯示標籤文字。</p>
      {edge.sourceText !== undefined && (
        <>
          <TextField label="原始文字" value={edge.sourceText} onChange={(sourceText) => set({ sourceText })} />
          <p className="hint">匯入時的原文，優先顯示；修改 Triggers、Guard 或 Effect 會取代它。</p>
        </>
      )}
      <DeleteButton onDelete={onDelete} kind="edge" id={edge.id} label="刪除此轉移" />
    </>
  );
}

function RegionForm({
  doc,
  region,
  direction,
  onChange,
  onToggleCollapse,
  onDelete,
  onOpenSubmachine,
}: InspectorProps & { doc: StateMachineDocument; region: RegionNode }) {
  const set = (patch: Parameters<typeof updateRegion>[2]) => onChange(updateRegion(doc, region.id, patch));
  const orthogonal = region.role === 'orthogonal-region';
  // A state that already has parallel regions stays a composite state.
  const split = doc.regions.some((item) => item.parentId === region.id && item.role === 'orthogonal-region');
  return (
    <>
      <h2>區域屬性</h2>
      <label className="field">
        <span>類型</span>
        {/* A region without a role is drawn, and listed, as a composite state. */}
        <select value={region.role ?? 'composite'} onChange={(event) => set({ role: event.target.value as RegionRole })}>
          <option value="composite">複合狀態</option>
          {/* An imported machine can have parallel regions at the top level, with no parent. */}
          {(orthogonal || (region.parentId !== null && !split)) && <option value="orthogonal-region">正交區域</option>}
        </select>
      </label>
      <TextField label="名稱" value={region.label} onChange={(label) => set({ label })} />
      <Hidden checked={region.anonymous} onChange={(anonymous) => set({ anonymous })} />
      {!orthogonal && (
        <>
          <div className="inspector-actions">
            <button type="button" onClick={() => onToggleCollapse(region.id, !region.collapsed)}>
              {region.collapsed ? '展開' : '收合'}
            </button>
            {!region.collapsed && (
              <button type="button" onClick={() => onChange(addOrthogonalRegion(doc, region.id, direction).doc)}>
                新增正交區域
              </button>
            )}
          </div>
          <BehaviorFields value={region.behaviors} onChange={(behaviors) => set({ behaviors })} onOpenReference={onOpenSubmachine} />
          <InternalTransitionFields
            doc={doc}
            value={region.internalTransitions}
            onChange={(internalTransitions) => set({ internalTransitions })}
          />
        </>
      )}
      <DeleteButton onDelete={onDelete} kind="region" id={region.id} label="刪除此區域" />
    </>
  );
}

function selectedForm(props: InspectorProps) {
  const { doc, selection } = props;
  if (!doc || !selection) return null;
  if (selection.type === 'edge') {
    const edge = doc.edges.find((item) => item.id === selection.id);
    return edge ? <TransitionForm key={edge.id} {...props} doc={doc} edge={edge} /> : null;
  }
  const node = selection.type === 'node' ? doc.nodes.find((item) => item.id === selection.id) : undefined;
  if (node) return <VertexForm key={node.id} {...props} doc={doc} node={node} />;
  // A selected region, or the circle standing for a collapsed one.
  const region = doc.regions.find((item) => item.id === selection.id);
  return region ? <RegionForm key={region.id} {...props} doc={doc} region={region} /> : null;
}

export function Inspector(props: InspectorProps) {
  return (
    <aside className="inspector" aria-label="屬性">
      {selectedForm(props) ?? <p className="hint">點選節點、連線或區域後，可以在這裡編輯屬性。</p>}
    </aside>
  );
}
