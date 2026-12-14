/**
 * The interaction library of a document: one definition per interaction id, referenced by any
 * number of diagram elements. Reading accepts every existing `context` shape; usages tell which
 * elements in which diagrams share a definition, so an edit can reach all of them.
 */
import { compactDefinition, readDefinition, writeDefinition, type DefinitionDialect } from './adapters';
import type { DiagramKind, InteractionDefinition, InteractionLibrary } from './types';

type Raw = Record<string, unknown>;
const isRecord = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);

/** Keys of an AD context that are not interaction definitions (PrettyAD `normalizeContext`). */
const AD_RESERVED = new Set(['interactions', 'objectFlows', 'notes', 'options']);
/** Keys of an SD pretty context that are not interaction definitions. */
const SD_RESERVED = new Set(['participants', 'references', 'title', 'lifelines']);

/** True when `context` stores definitions at the top level rather than inside `interactions`. */
export function isShorthandInteractionContext(context: unknown): boolean {
  if (!isRecord(context) || isRecord(context.interactions)) return false;
  return Object.keys(context).some((k) => !AD_RESERVED.has(k) && !SD_RESERVED.has(k));
}

/**
 * Reads the definitions of a process-algebra `context`:
 *  - `{ interactions: { i1: … } }` (SD, AD, conversion), or
 *  - the AD shorthand where definitions sit at the top level (`{ i1: "Receive Order" }`).
 */
export function readInteractionLibrary(context: unknown): InteractionLibrary {
  if (!isRecord(context)) return {};
  const source = isRecord(context.interactions)
    ? context.interactions
    : Object.fromEntries(Object.entries(context).filter(([k]) => !AD_RESERVED.has(k) && !SD_RESERVED.has(k)));
  const library: InteractionLibrary = {};
  for (const [id, raw] of Object.entries(source)) library[id] = readDefinition(id, raw);
  return library;
}

/** Writes a library as `context.interactions` for the SD or the AD editor. */
export function writeInteractionLibrary(library: InteractionLibrary, target: DefinitionDialect): Raw {
  return Object.fromEntries(Object.entries(library).map(([id, def]) => [id, writeDefinition(def, target)]));
}

export interface LibraryConflict {
  id: string;
  field: string;
  kept: unknown;
  incoming: unknown;
}

/**
 * Merges `incoming` into `base` (e.g. the SD and AD contexts of one project). Fields missing in the
 * base are filled in; when both define a field differently the base value is kept and the
 * difference is reported instead of being silently overwritten.
 */
export function mergeInteractionLibraries(
  base: InteractionLibrary,
  incoming: InteractionLibrary,
): { library: InteractionLibrary; conflicts: LibraryConflict[] } {
  const library: InteractionLibrary = { ...base };
  const conflicts: LibraryConflict[] = [];
  for (const [id, next] of Object.entries(incoming)) {
    const current = library[id];
    if (!current) {
      library[id] = next;
      continue;
    }
    const merged: Raw = { ...current };
    for (const [field, value] of Object.entries(next)) {
      const kept = (current as unknown as Raw)[field];
      if (kept === undefined) merged[field] = value;
      else if (isRecord(kept) && isRecord(value)) {
        const part: Raw = { ...kept };
        for (const [k, v] of Object.entries(value)) {
          if (part[k] === undefined) part[k] = v;
          else if (JSON.stringify(part[k]) !== JSON.stringify(v)) conflicts.push({ id, field: `${field}.${k}`, kept: part[k], incoming: v });
        }
        merged[field] = part;
      } else if (JSON.stringify(kept) !== JSON.stringify(value)) conflicts.push({ id, field, kept, incoming: value });
    }
    library[id] = compactDefinition(merged as unknown as InteractionDefinition);
  }
  return { library, conflicts };
}

/** A diagram element that refers to an interaction definition. */
export interface InteractionUsage {
  diagram: DiagramKind;
  /** Id of the SMD transition, SD message, or AD node. */
  elementId: string;
}

/**
 * Which elements use which interaction:
 *  - SMD transitions via `sourceInteractionId`
 *  - SD messages via `interaction`
 *  - AD nodes via `interaction` (actions) and `ref` (call behavior)
 */
export function collectInteractionUsages(diagrams: {
  smdEdges?: ReadonlyArray<{ id: string; sourceInteractionId?: string }>;
  sdMessages?: ReadonlyArray<{ id: string; interaction?: string }>;
  adNodes?: ReadonlyArray<{ id: string; interaction?: string; ref?: string }>;
}): Map<string, InteractionUsage[]> {
  const usages = new Map<string, InteractionUsage[]>();
  const add = (id: string | undefined, usage: InteractionUsage) => {
    if (!id) return;
    if (!usages.has(id)) usages.set(id, []);
    usages.get(id)!.push(usage);
  };
  for (const e of diagrams.smdEdges ?? []) add(e.sourceInteractionId, { diagram: 'smd', elementId: e.id });
  for (const m of diagrams.sdMessages ?? []) add(m.interaction, { diagram: 'sd', elementId: m.id });
  for (const n of diagrams.adNodes ?? []) {
    add(n.interaction, { diagram: 'ad', elementId: n.id });
    if (n.ref && n.ref !== n.interaction) add(n.ref, { diagram: 'ad', elementId: n.id });
  }
  return usages;
}
