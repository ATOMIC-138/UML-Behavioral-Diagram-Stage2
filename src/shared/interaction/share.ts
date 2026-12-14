/**
 * Edit sharing: diagram elements that reference the same interaction id show the same definition.
 *
 * Each editor keeps its own element data (its renderer and layout read it unchanged); the shared
 * definition lives in the document's interaction library. When an element is edited, the fields that
 * changed are written to the definition and copied to every other element with the same id.
 * Only edited fields move, and only to elements that agreed with the edited one before the edit:
 * diverging legacy data is never rewritten (not on load, not on edit), and fields an editor does not
 * own (e.g. SD caller / callee for an SMD transition) are kept in the definition untouched.
 * Saving from the shared interaction editor (`applyDefinition`) is the explicit way to align all uses.
 *
 * The algorithm is common; what differs per diagram is the `ElementAdapter` (./diagrams.ts).
 */
import { compactDefinition, refreshImpliedCall } from './adapters';
import type { DiagramKind, InteractionDefinition, InteractionLibrary } from './types';

/** Paths of the definition fields an element kind can own. */
export type FieldPath =
  | 'name' | 'caller' | 'callee' | 'operation' | 'arguments' | 'returnValue' | 'signature'
  | 'guard' | 'pre' | 'post'
  | 'behavior.specification' | 'behavior.reference' | 'behavior.expression'
  | 'smd.triggers' | 'smd.inheritedGuards' | 'smd.inheritedSources' | 'smd.smdName' | 'smd.displayMode'
  | 'extra.attributes'
  | 'sd.messageSort'
  | 'ad.kind' | 'ad.type' | 'ad.state' | 'ad.keyword';

export type FieldValues = Partial<Record<FieldPath, unknown>>;

export interface ElementAdapter<E> {
  diagram: DiagramKind;
  /** The definition fields this element kind stores itself. */
  fields: readonly FieldPath[];
  /** The interaction id the element refers to, if any. */
  idOf(element: E): string | undefined;
  /** The element's view of its definition (only owned fields are significant). */
  read(element: E): InteractionDefinition;
  /** The element with the given fields replaced (absent / undefined value = cleared). */
  write(element: E, values: FieldValues): E;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export function getField(def: InteractionDefinition, path: FieldPath): unknown {
  const [head, tail] = path.split('.') as [string, string | undefined];
  const value = (def as unknown as Record<string, unknown>)[head];
  if (!tail) return value;
  return value && typeof value === 'object' ? (value as Record<string, unknown>)[tail] : undefined;
}

/** A copy of `def` with `path` set (or removed when `value` is undefined / empty). */
export function setField(def: InteractionDefinition, path: FieldPath, value: unknown): InteractionDefinition {
  const empty = value === undefined || value === '' || (Array.isArray(value) && value.length === 0);
  const [head, tail] = path.split('.') as [string, string | undefined];
  const out = { ...def } as unknown as Record<string, unknown>;
  if (!tail) {
    if (empty) delete out[head];
    else out[head] = value;
  } else {
    const part = { ...((out[head] as Record<string, unknown> | undefined) ?? {}) };
    if (empty) delete part[tail];
    else part[tail] = value;
    if (Object.keys(part).length) out[head] = part;
    else delete out[head];
  }
  return out as unknown as InteractionDefinition;
}

/** The owned fields of a definition, as values to write into an element. */
export function ownedValues<E>(adapter: ElementAdapter<E>, def: InteractionDefinition, fields = adapter.fields): FieldValues {
  return Object.fromEntries(fields.map((f) => [f, getField(def, f)]));
}

/** `base` with `fields` taken from `from`, recomputing operation parts implied by a changed name / signature. */
export function mergeFields(base: InteractionDefinition, from: InteractionDefinition, fields: readonly FieldPath[]): InteractionDefinition {
  let next = base;
  for (const f of fields) next = setField(next, f, getField(from, f));
  if (fields.includes('name') || fields.includes('signature')) next = refreshImpliedCall(base, next);
  return compactDefinition(next);
}

export interface ShareResult<E> {
  library: InteractionLibrary;
  /** Other elements to update, with the values to write (apply with `adapter.write` or the editor's own update). */
  updates: Array<{ element: E; values: FieldValues }>;
  /** Fields that changed in the edit (empty = nothing to share). */
  changed: FieldPath[];
}

/**
 * Shares an edit of one element: `before` → `after`. `elements` are the editor's elements of this
 * kind (including `after` or the element `after` replaces); `sameElement` identifies them.
 */
export function shareElementEdit<E>(
  adapter: ElementAdapter<E>,
  elements: readonly E[],
  library: InteractionLibrary,
  before: E,
  after: E,
  sameElement: (a: E, b: E) => boolean,
): ShareResult<E> {
  const id = adapter.idOf(after);
  const none: ShareResult<E> = { library, updates: [], changed: [] };
  if (!id) return none;
  const now = adapter.read(after);
  if (adapter.idOf(before) !== id) {
    // Linked to another (or a new) interaction: register it, but do not push anything to others.
    if (library[id]) return none;
    return { ...none, library: { ...library, [id]: mergeFields({ id }, now, adapter.fields) } };
  }
  const was = adapter.read(before);
  const changed = adapter.fields.filter((f) => !same(getField(was, f), getField(now, f)));
  if (!changed.length) return none;
  const definition = mergeFields(library[id] ?? mergeFields({ id }, was, adapter.fields), now, changed);
  // A field moves to another element only where that element agreed with the edited one before the
  // edit: copies that already differ (legacy data, ids shared by accident) are left as they are.
  const updates = elements
    .filter((e) => !sameElement(e, after) && !sameElement(e, before) && adapter.idOf(e) === id)
    .map((element) => {
      const current = adapter.read(element);
      const fields = changed.filter(
        (f) => same(getField(current, f), getField(was, f)) && !same(getField(current, f), getField(definition, f)),
      );
      return { element, values: ownedValues(adapter, definition, fields) };
    })
    .filter((u) => Object.keys(u.values).length > 0);
  return { library: { ...library, [id]: definition }, updates, changed };
}

/**
 * Applies a whole definition (e.g. saved from the shared interaction editor): the library entry is
 * replaced and every element referring to it gets all of its owned fields.
 */
export function applyDefinition<E>(
  adapter: ElementAdapter<E>,
  elements: readonly E[],
  library: InteractionLibrary,
  definition: InteractionDefinition,
): ShareResult<E> {
  const firstUse = elements.find((e) => adapter.idOf(e) === definition.id);
  const previous = library[definition.id] ?? (firstUse ? adapter.read(firstUse) : undefined);
  const renamed = previous && (previous.name !== definition.name || previous.signature !== definition.signature);
  const def = compactDefinition(renamed ? refreshImpliedCall(previous, definition) : definition);
  const updates = elements
    .filter((e) => adapter.idOf(e) === def.id)
    .map((element) => ({ element, values: ownedValues(adapter, def) }));
  return { library: { ...library, [def.id]: def }, updates, changed: [...adapter.fields] };
}

/** Writes `updates` into an immutable element list. */
export function applyUpdates<E>(adapter: ElementAdapter<E>, elements: readonly E[], updates: ShareResult<E>['updates']): E[] {
  if (!updates.length) return [...elements];
  const byElement = new Map(updates.map((u) => [u.element, u.values]));
  return elements.map((e) => (byElement.has(e) ? adapter.write(e, byElement.get(e)!) : e));
}

/** A fresh interaction id not used in `library` (`i1`, `i2`, …). */
export function newInteractionId(library: InteractionLibrary, taken: Iterable<string> = []): string {
  const used = new Set([...Object.keys(library), ...taken]);
  let n = used.size + 1;
  while (used.has(`i${n}`)) n++;
  return `i${n}`;
}
