/** Inspector panels of the shared IBD editor for declarations beyond plain parts, ports and connectors. */
import { useState } from 'react';
import {
  acceptProposal, addBoundReference, addConnectorProperty, addNote, associationEnds, bindablePaths, proposalsOn, rebindReference,
  redefineValue, removeConnectorProperty, removeNote, setPropertySpecificType, specializeProperty, updateNote,
} from '../../ibd/declarations';
import { setDefaultValue, updateConnector } from '../../ibd/canonical';
import { bindLegacyType, missingPorts, unresolvedTypes, type LegacyType } from '../../ibd/legacyImport';
import type { ConnectorOccurrence, IbdScene, NoteOccurrence } from '../../ibd/derived/generate';
import { featuresOf, isSpecializationOf, multiplicityText, nameOf, parseMultiplicity, qualifiedName, typeLabel, usagesOf } from '../../ibd/derived/queries';
import { updateFeature } from '../../ibd/canonical';
import type { Connector, IbdModel, Id, Port, Property } from '../../ibd/derived/types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Lib = Record<string, any>;
export interface PanelProps {
  lib: Lib;
  model: IbdModel;
  /** Runs a canonical edit through the shared history. */
  run: (change: (lib: Lib) => Lib, message?: string) => boolean;
}
const byId = (list: any[] | undefined, id: unknown) => (list ?? []).find((x) => x.id === id);
const pathText = (model: IbdModel, path: Id[]) => path.map((id) => nameOf(model, id) || `(${typeLabel(model, model.properties.find((p) => p.id === id)?.typeId)})`).join('.');

// ---------------------------------------------------------------------------------------------- v1 names

export function LegacyPanel({ lib, model, run }: PanelProps) {
  const rows = unresolvedTypes(lib);
  if (!rows.length) return null;
  return (
    <section className="ibd-legacy" aria-label="Unresolved v1 names">
      <h3>Unresolved v1 names（待綁定的舊名稱）: {rows.length}</h3>
      <p className="ibd-muted">Names from the imported file are never matched automatically. Choose the declaration each one means.</p>
      {rows.map((row) => <LegacyRow key={row.id} row={row} lib={lib} model={model} run={run} />)}
    </section>
  );
}

function LegacyRow({ row, lib, model, run }: PanelProps & { row: LegacyType }) {
  const forPort = row.usedBy.some((u) => u.port);
  const [target, setTarget] = useState('');
  const [conjugated, setConjugated] = useState(row.text.trim().startsWith('~'));
  const kinds = forPort ? ['interfaceBlock', 'interface', 'block', 'valueType', 'signal', 'dataType'] : ['block', 'actor'];
  const targets = lib.definitions.filter((d: any) => kinds.includes(d.kind) && typeof d.legacyName !== 'string');
  const missing = target && byId(lib.definitions, target) ? missingPorts(lib, row.id, target) : [];
  const label = `${row.text || '(empty)'} — ${row.usedBy.map((u) => u.name || '(unnamed)').join(', ')}`;
  return (
    <fieldset>
      <legend>{label}</legend>
      <select aria-label={`Declaration for ${label}`} value={target} onChange={(e) => setTarget(e.target.value)}>
        <option value="">choose a declaration…</option>
        {targets.map((d: any) => <option key={d.id} value={d.id}>{qualifiedName(model, d.id)}{row.sameName.some((s) => s.id === d.id) ? ' (same name)' : ''}</option>)}
      </select>
      {forPort && <label className="ibd-check"><input type="checkbox" checked={conjugated} aria-label={`Conjugated ${label}`} onChange={(e) => setConjugated(e.target.checked)} />conjugated ~</label>}
      {missing.length > 0 && <p className="ibd-warning">{nameOf(model, target)} lacks port {missing.join(', ')}: binding declares it there, for every use.（會在共用型別新增 port）</p>}
      <button type="button" aria-label={`Bind ${label}`} disabled={!target}
        onClick={() => run((l) => bindLegacyType(l, row.id, target, { addMissing: missing.length > 0, ...(forPort ? { conjugated } : {}) }), `Bound ${row.text}.（已綁定）`)}>
        {missing.length ? 'Bind and add ports' : 'Bind'}
      </button>
    </fieldset>
  );
}

// ---------------------------------------------------------------------------------------------- bound references

export function BoundReferenceForm({ lib, model, run, ownerId }: PanelProps & { ownerId: Id }) {
  const [name, setName] = useState('');
  const [path, setPath] = useState('');
  const paths = bindablePaths(lib, ownerId);
  if (!paths.length) return null;
  return (
    <fieldset className="ibd-form">
      <legend>Add bound reference（新增 bound reference）</legend>
      <input aria-label="Bound reference name" placeholder="name" value={name} onChange={(e) => setName(e.target.value)} />
      <select aria-label="Bound path" value={path} onChange={(e) => setPath(e.target.value)}>
        <option value="">bound to…</option>
        {paths.map((p) => <option key={p.join('/')} value={p.join('/')}>{pathText(model, p)}</option>)}
      </select>
      <button type="button" aria-label="Add bound reference" disabled={!path} onClick={() => {
        if (run((l) => addBoundReference(l, ownerId, name.trim(), path.split('/')).lib, 'Bound reference added.（已新增）')) setName('');
      }}>Add</button>
    </fieldset>
  );
}

export function BindingPanel({ lib, model, run, property }: PanelProps & { property: Property }) {
  if (!property.boundTo) return null;
  const current = property.boundTo.join('/');
  const paths = bindablePaths(lib, property.ownerId, property.id);
  return (
    <fieldset className="ibd-form">
      <legend>Bound to（綁定路徑）</legend>
      <select aria-label="Bound to" value={current} onChange={(e) => run((l) => rebindReference(l, property.id, e.target.value.split('/')))}>
        {paths.map((p) => <option key={p.join('/')} value={p.join('/')}>{pathText(model, p)}</option>)}
      </select>
      <input aria-label="Path multiplicity" key={multiplicityText(property.boundMultiplicity)} defaultValue={multiplicityText(property.boundMultiplicity).replace(/^\[|\]$/g, '')}
        onBlur={(e) => {
          const m = parseMultiplicity(e.target.value);
          if (m && multiplicityText(m) !== multiplicityText(property.boundMultiplicity)) run((l) => updateFeature(l, property.id, { pathBounds: m }));
        }} />
    </fieldset>
  );
}

// ---------------------------------------------------------------------------------------------- property-specific type

export function SpecificTypePanel({ model, run, property }: PanelProps & { property: Property }) {
  const [name, setName] = useState('');
  const base = property.specificType?.baseTypeId ?? property.typeId;
  if (!base || !['part', 'reference'].includes(property.kind) || property.boundTo) return null;
  const local = property.specificType ? property.typeId! : null;
  const specializations = model.classifiers.filter((c) => c.id !== base && isSpecializationOf(model, c.id, base));
  const values = local ? featuresOf(model, local, 'properties').filter(({ record }) => record.kind === 'value') : [];
  return (
    <fieldset className="ibd-form">
      <legend>Type for this property only（只屬於此 property 的型別）</legend>
      <select aria-label="Property-specific type" value={local ?? ''} onChange={(e) => run((l) => setPropertySpecificType(l, property.id, e.target.value || null))}>
        <option value="">{typeLabel(model, base)} (shared)</option>
        {specializations.map((c) => <option key={c.id} value={c.id}>{qualifiedName(model, c.id)}</option>)}
      </select>
      {!local && (
        <>
          <input aria-label="New local type name" placeholder={`${nameOf(model, base)}_${property.name || 'local'}`} value={name} onChange={(e) => setName(e.target.value)} />
          <button type="button" aria-label="Create local type" onClick={() => run((l) => specializeProperty(l, property.id, name.trim() || `${nameOf(model, base)}_${property.name || 'local'}`).lib, 'Local type created; other uses keep the shared type.（其他使用處不變）')}>Create</button>
        </>
      )}
      {values.map(({ record, inheritedFrom }) => (
        <label key={record.id} className="ibd-field">
          <span>{record.name}{inheritedFrom ? ' (inherited)' : ' (redefined here)'}</span>
          <input aria-label={`Local value ${record.name}`} key={record.defaultValue ?? ''} defaultValue={record.defaultValue ?? ''}
            onBlur={(e) => e.target.value !== (record.defaultValue ?? '') && run((l) => (inheritedFrom ? redefineValue(l, property.id, record.id, e.target.value) : setDefaultValue(l, record.id, e.target.value)), 'Redefined for this property only.（只改此處）')} />
        </label>
      ))}
    </fieldset>
  );
}

// ---------------------------------------------------------------------------------------------- type details and behavior links

/** Everything the type declares, used or not, without listing it in the part box. */
export function TypeDetails({ lib, model, run, typeId, onOpenBehavior }: PanelProps & { typeId: Id; onOpenBehavior?: (kind: string) => void }) {
  const operations = featuresOf(model, typeId, 'operations');
  const behaviors = byId(model.classifiers, typeId)?.behaviors ?? [];
  const proposals = proposalsOn(lib, typeId);
  return (
    <>
      {operations.length > 0 && (
        <details>
          <summary>{operations.length} declared operations, {operations.filter(({ record }) => usagesOf(model, record.id).length).length} used（已宣告的操作）</summary>
          <ul className="ibd-list" aria-label="Declared operations">
            {operations.map(({ record, inheritedFrom }) => <li key={record.id}>{inheritedFrom ? '^' : ''}{record.kind === 'reception' ? '«signal» ' : ''}{record.name}() — {usagesOf(model, record.id).length || 'no'} uses</li>)}
          </ul>
        </details>
      )}
      {behaviors.length > 0 && (
        <ul className="ibd-list" aria-label="Linked behaviors">
          {behaviors.map((b: any) => (
            <li key={b.id}>{b.name}{onOpenBehavior && ([['state-machine', 'SMD'], ['sequence', 'SD'], ['activity', 'AD']] as const).map(([kind, label]) => <button key={kind} type="button" onClick={() => onOpenBehavior(kind)}>Open {label}</button>)}</li>
          ))}
        </ul>
      )}
      {proposals.length > 0 && (
        <>
          <h4>Proposed by interactions（互動推測，尚未宣告）</h4>
          <ul className="ibd-list" aria-label="Proposed features">
            {proposals.map((f) => <li key={f.id}>{f.kind} {f.name} <button type="button" aria-label={`Declare ${f.name}`} onClick={() => run((l) => acceptProposal(l, f.id), `Declared ${f.name}.（已宣告）`)}>Declare</button></li>)}
          </ul>
        </>
      )}
    </>
  );
}

/** Direction of each operation / reception of an interface; it applies to every port typed by it. */
export function DirectedFeatures({ lib, model, run, port }: PanelProps & { port: Port }) {
  if (!['interfaceBlock', 'interface'].includes(byId(lib.definitions, port.typeId)?.kind)) return null;
  const rows = featuresOf(model, port.typeId, 'operations');
  if (!rows.length) return null;
  return (
    <fieldset className="ibd-form">
      <legend>Directed features of {typeLabel(model, port.typeId)}（介面操作方向，共用）</legend>
      {rows.map(({ record }) => (
        <label key={record.id} className="ibd-field"><span>{record.name}()</span>
          <select aria-label={`Direction of ${record.name}`} value={byId(lib.features, record.id)?.featureDirection ?? 'provided'} onChange={(e) => run((l) => updateFeature(l, record.id, { featureDirection: e.target.value }))}>
            <option value="provided">provided</option><option value="required">required</option><option value="combined">provided and required</option>
          </select>
        </label>
      ))}
    </fieldset>
  );
}

// ---------------------------------------------------------------------------------------------- connectors

export function AssociationEndSelect({ lib, run, connector, index }: PanelProps & { connector: Connector; index: 0 | 1 }) {
  const ends = associationEnds(lib, connector.typeId);
  if (!ends.length) return null;
  const key = index === 0 ? 'source' : 'target';
  return (
    <label className="ibd-field"><span>End {index + 1} association end（綁定的 association 端）</span>
      <select aria-label={`End ${index + 1} association end`} value={connector.ends[index].associationEndId ?? ''}
        onChange={(e) => run((l) => updateConnector(l, connector.id, (k) => ({ ...k, [key]: { ...k[key], associationEndId: e.target.value || undefined } })))}>
        <option value="">(not bound)</option>
        {ends.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
      </select>
    </label>
  );
}

export function ConnectorPropertyPanel({ lib, run, occ }: PanelProps & { occ: ConnectorOccurrence }) {
  const [name, setName] = useState('');
  if (occ.property) {
    return (
      <p>Connector property: {occ.property.label} <button type="button" aria-label="Remove connector property" onClick={() => run((l) => removeConnectorProperty(l, occ.property!.id), 'Connector property removed; the connector stays.')}>✕</button></p>
    );
  }
  if (byId(lib.definitions, occ.connector.typeId)?.kind !== 'associationBlock') return null;
  return (
    <fieldset className="ibd-form">
      <legend>Connector property</legend>
      <input aria-label="Connector property name" placeholder="name" value={name} onChange={(e) => setName(e.target.value)} />
      <button type="button" aria-label="Add connector property" onClick={() => run((l) => addConnectorProperty(l, occ.connector.id, name), 'Connector property added.（已新增）')}>Add</button>
    </fieldset>
  );
}

// ---------------------------------------------------------------------------------------------- notes

export function NoteForm({ run, contextId, anchor, onAdded }: PanelProps & { contextId: Id; anchor?: string; onAdded?: (id: Id) => void }) {
  const [body, setBody] = useState('');
  const [kind, setKind] = useState<'comment' | 'constraint'>('comment');
  return (
    <fieldset className="ibd-form">
      <legend>{anchor ? 'Attach a note（附加註解）' : 'Add a note（新增註解）'}</legend>
      <textarea aria-label="Note text" value={body} onChange={(e) => setBody(e.target.value)} />
      <select aria-label="Note kind" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
        <option value="comment">comment</option><option value="constraint">constraint {'{ }'}</option>
      </select>
      <button type="button" aria-label="Add note" disabled={!body.trim()} onClick={() => {
        let made = '';
        if (run((l) => { const r = addNote(l, contextId, body.trim(), kind, anchor ? [anchor] : []); made = r.id; return r.lib; }, 'Note added.（已新增註解）')) {
          setBody('');
          onAdded?.(made);
        }
      }}>Add</button>
    </fieldset>
  );
}

export function NotePanel({ model, run, scene, note, onRemoved }: PanelProps & { scene: IbdScene; note: NoteOccurrence; onRemoved: () => void }) {
  const stored = model.comments.find((c) => c.id === note.id);
  if (!stored) return null;
  const elements = [
    ...scene.parts.map((p) => ({ id: p.key, name: p.label })),
    ...scene.ports.map((p) => ({ id: p.key, name: `port ${pathText(model, p.path)}` })),
    ...scene.connectors.map((c) => ({ id: c.connector.id, name: `connector ${c.label || c.connector.id}` })),
  ];
  const nameFor = (id: string) => elements.find((e) => e.id === id)?.name ?? id;
  return (
    <>
      <h3>{stored.kind === 'constraint' ? 'Constraint（限制）' : 'Note（註解）'}</h3>
      <textarea aria-label="Edit note" key={stored.body} defaultValue={stored.body} onBlur={(e) => e.target.value.trim() && e.target.value !== stored.body && run((l) => updateNote(l, note.id, { body: e.target.value }))} />
      <ul className="ibd-list" aria-label="Annotated elements">
        {stored.annotated.map((id) => <li key={id}>{nameFor(id)} <button type="button" aria-label={`Detach ${nameFor(id)}`} onClick={() => run((l) => updateNote(l, note.id, { annotated: stored.annotated.filter((x) => x !== id) }))}>✕</button></li>)}
      </ul>
      <select aria-label="Attach to" value="" onChange={(e) => e.target.value && run((l) => updateNote(l, note.id, { annotated: [...stored.annotated, e.target.value] }))}>
        <option value="">+ attach to…</option>
        {elements.filter((e) => !stored.annotated.includes(e.id)).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
      </select>
      <button type="button" className="ibd-danger" aria-label="Delete note" onClick={() => { if (run((l) => removeNote(l, note.id), 'Note deleted.（已刪除）')) onRemoved(); }}>Delete note</button>
    </>
  );
}
