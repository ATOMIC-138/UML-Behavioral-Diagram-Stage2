export const libraryFormat = 'uml-sysml-libraries';
export const collections = ['processes', 'interactions', 'conditions', 'structure', 'usages'] as const;
export type Collection = typeof collections[number];
export type RecordData = Record<string, unknown> & { id: string; name?: string };
type ImportSource = {
  libraryId: string; recordId: string; localId: string;
  rename?: ProcessRename;
  occurrences?: { sourceId: string; localId: string }[];
};
export type Library = Record<Collection, RecordData[]> & {
  importSources?: ImportSource[];
  format: typeof libraryFormat;
  version: 1;
  libraryId: string;
};

export function emptyLibrary(libraryId: string = crypto.randomUUID()): Library {
  return { format: libraryFormat, version: 1, libraryId, processes: [], interactions: [],
    conditions: [], structure: [], usages: [] };
}

export function isLibrary(value: unknown): boolean {
  return object(value) && value.format === libraryFormat;
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function id(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

export function readLibrary(value: unknown): Library {
  if (!object(value) || value.format !== libraryFormat || value.version !== 1 || !id(value.libraryId)) {
    throw new Error('Unsupported library format or version.');
  }
  const ids = new Set<string>();
  const checkId = (entry: unknown) => {
    if (!object(entry) || !id(entry.id)) throw new Error('Each record and occurrence requires an ID.');
    if (ids.has(entry.id)) throw new Error('Duplicate library ID: ' + entry.id);
    ids.add(entry.id);
  };
  for (const kind of collections) {
    const rows = value[kind];
    if (!Array.isArray(rows)) throw new Error('Expected a collection: ' + kind);
    for (const row of rows) {
      checkId(row);
      if (row.name !== undefined && typeof row.name !== 'string') throw new Error(row.id + ': invalid name.');
      if (kind === 'processes' && (!id(row.name) || typeof row.expression !== 'string' || !Array.isArray(row.references))) {
        throw new Error(row.id + ': a process requires a name, expression and references.');
      }
      if (kind === 'conditions' && (!Array.isArray(row.triggers) || (row.guard !== null && typeof row.guard !== 'string'))) {
        throw new Error(row.id + ': a condition requires triggers and a nullable guard.');
      }
      if (kind === 'usages' && (!id(row.interactionId) || !Array.isArray(row.sites) ||
        (row.conditionId !== null && !id(row.conditionId)) || (row.wrapper !== null &&
          (!object(row.wrapper) || !['pre', 'post'].some(key => typeof row.wrapper[key] === 'string') ||
            ['pre', 'post'].some(key => row.wrapper[key] !== undefined && typeof row.wrapper[key] !== 'string'))))) {
        throw new Error(row.id + ': a usage requires an interaction, nullable condition and wrapper, and sites.');
      }
      if (kind === 'processes') row.references.forEach(checkId);
      if (kind === 'usages') {
        row.sites.forEach(checkId);
        for (const site of row.sites) {
          if (site.activityInterrupts !== undefined && (!Array.isArray(site.activityInterrupts) || site.activityInterrupts.some((item:unknown)=>
            !object(item) || !['processId','occurrenceId','regionId','exitEdgeId','sourceOccurrenceId','targetOccurrenceId'].every(key=>id(item[key])) ||
            item.occurrenceId!==site.id || item.processId!==site.processId ||
            (['observedEdgeId','observedSourceOccurrenceId','observedTargetOccurrenceId'].some(k=>item[k]!==undefined) &&
              (!['observedEdgeId','observedSourceOccurrenceId','observedTargetOccurrenceId'].every(k=>id(item[k])) || item.observedSourceOccurrenceId!==site.id)) || !Array.isArray(item.memberOccurrenceIds) ||
            !item.memberOccurrenceIds.length || !item.memberOccurrenceIds.every(id) || new Set(item.memberOccurrenceIds).size!==item.memberOccurrenceIds.length ||
            !item.memberOccurrenceIds.includes(String(item.occurrenceId)) || !item.memberOccurrenceIds.includes(String(item.sourceOccurrenceId)) || item.memberOccurrenceIds.includes(String(item.targetOccurrenceId)))))
            throw Error(site.id+': invalid AD interrupt metadata.');
          if (site.sequenceOrderings === undefined) continue;
          if (!Array.isArray(site.sequenceOrderings) || site.sequenceOrderings.some((item: unknown) =>
              !object(item) || !['nativeOrderingId','diagramId','beforeOccurrenceId','afterOccurrenceId','beforeElement','afterElement'].every(key=>id(item[key])) ||
              item.beforeOccurrenceId !== site.id || !['send','receive'].includes(String(item.beforeEnd)) ||
              !['send','receive'].includes(String(item.afterEnd)) ||
              (item.scope !== null && (!object(item.scope) || !['frame','operand'].includes(String(item.scope.kind)) || !id(item.scope.element)))))
            throw Error(site.id + ': invalid SD ordering metadata.');
        }
      }
    }
  }
  if (value.importSources !== undefined) {
    const seen = new Set<string>();
    if (!Array.isArray(value.importSources)) throw Error('Invalid import sources.');
    for (const s of value.importSources) {
      if (!object(s) || !id(s.libraryId) || !id(s.recordId) || !id(s.localId) ||
          (s.rename !== undefined && (!object(s.rename) || !id(s.rename.oldName) || !id(s.rename.newName))) ||
          (s.occurrences !== undefined && (!Array.isArray(s.occurrences) ||
            s.occurrences.some(p => !object(p) || !id(p.sourceId) || !id(p.localId)))))
        throw Error('Invalid import source.');
      const key = JSON.stringify([s.libraryId, s.recordId]);
      if (seen.has(key)) throw Error('Duplicate import source: ' + key);
      seen.add(key);
    }
  }
  return structuredClone(value) as Library;
}

type Link = { field: string; target: string; kind?: Collection };
const targetKinds: Record<string, Collection> = {
  processId: 'processes', targetProcessId: 'processes', interactionId: 'interactions',
  conditionId: 'conditions', usageId: 'usages', operationId: 'structure', typeId: 'structure',
};
const otherReferences = new Set(['ownerId', 'propertyId', 'targetId', 'occurrenceId', 'siteId',
  'beforeOccurrenceId', 'afterOccurrenceId', 'sourceOccurrenceId', 'targetOccurrenceId', 'observedSourceOccurrenceId', 'observedTargetOccurrenceId', 'signalId', 'parameterId', 'roleId', 'portId',
  'operationRefId', 'signalRefId', 'receiverTypeId', 'receiverRoleId', 'sourceId', 'subjectId',
  'baseTypeId', 'localTypeId', 'unitId', 'quantityKindId', 'classifierId', 'redefinesId',
  'definingFeatureId', 'defaultLiteralId', 'associationId', 'behaviorId']);
const referenceLists = new Set(['parameterIds', 'literalIds', 'redefinedIds', 'slotIds',
  'memberOccurrenceIds', 'participantIds', 'connectorPropertyIds', 'portPath', 'providedInterfaceIds', 'requiredInterfaceIds']);

function walk(value: unknown, visit: (record: Record<string, unknown>, key: string, child: unknown) => void) {
  if (Array.isArray(value)) {
    value.forEach(child => walk(child, visit));
  } else if (object(value)) {
    for (const [key, child] of Object.entries(value)) {
      visit(value, key, child);
      walk(child, visit);
    }
  }
}

function links(row: RecordData): Link[] {
  const result: Link[] = [];
  walk(row, (_, key, child) => {
    const kind = Object.hasOwn(targetKinds, key) ? targetKinds[key] : undefined;
    if (id(child) && (kind || otherReferences.has(key))) result.push({ field: key, target: child, kind });
    if (referenceLists.has(key) && Array.isArray(child)) {
      for (const target of child.filter(id)) result.push({ field: key, target });
    }
  });
  return result;
}

function index(library: Library) {
  const result = new Map<string, { kind: Collection; row: RecordData }>();
  for (const kind of collections) {
    for (const row of library[kind]) {
      const entry = { kind, row };
      result.set(row.id, entry);
      const occurrences = kind === 'processes' ? row.references : kind === 'usages' ? row.sites : [];
      for (const occurrence of occurrences as RecordData[]) result.set(occurrence.id, entry);
    }
  }
  return result;
}

export function libraryIssues(library: Library): string[] {
  const indexed = index(library);
  const issues: string[] = [];
  const names = new Set<string>();
  for (const row of library.processes) {
    const name = processKey(row);
    if (names.has(name)) issues.push('Duplicate process name in scope: ' + row.name);
    names.add(name);
  }
  for (const kind of collections) {
    for (const row of library[kind]) {
      if (kind === 'conditions' && row.propertyId != null && !id(row.propertyId))
        issues.push(row.id + '.propertyId: expected a structural property ID');
      if (kind==='usages') for (const site of row.sites as RecordData[]) {
        for (const r of (site.activityInterrupts??[]) as RecordData[]) {
          for (const siteId of [r.occurrenceId,r.sourceOccurrenceId,r.targetOccurrenceId,...r.memberOccurrenceIds as string[], ...[r.observedSourceOccurrenceId,r.observedTargetOccurrenceId].filter(Boolean)]) {
            const target=indexed.get(String(siteId));
            const hit=target?.kind==='usages' && (target.row.sites as RecordData[]).find(s=>s.id===siteId);
            if(!hit || hit.processId!==r.processId) issues.push(site.id+'.activityInterrupts: occurrence not in the same process '+siteId);
          }
        }
      }
      for (const link of links(row)) {
        const target = indexed.get(link.target);
        if (!target || (link.kind && (target.kind !== link.kind || target.row.id !== link.target))) {
          issues.push(row.id + '.' + link.field + ': unresolved target ' + link.target);
        } else if (['occurrenceId','beforeOccurrenceId','afterOccurrenceId','sourceOccurrenceId','targetOccurrenceId','observedSourceOccurrenceId','observedTargetOccurrenceId','memberOccurrenceIds'].includes(link.field) &&
            (target.row.id === link.target || !['usages','processes'].includes(target.kind))) {
          issues.push(row.id + '.' + link.field + ': expected a stable occurrence ID, got ' + link.target);
        } else if (kind === 'conditions' && link.field === 'propertyId' &&
            (target.kind !== 'structure' || target.row.id !== link.target ||
             (target.row.recordFamily !== undefined && target.row.recordFamily !== 'features') ||
             typeof target.row.kind !== 'string' || !['part', 'reference', 'value', 'property'].includes(target.row.kind))) {
          issues.push(row.id + '.propertyId: expected a structural property, got ' + link.target);
        }
      }
    }
  }
  return issues;
}

export function usesOf(library: Library, recordId: string) {
  return collections.flatMap(kind => library[kind].filter(row => links(row).some(link => link.target === recordId))
    .map(row => ({ kind, row })));
}

export function exportRecords(library: Library, roots?: readonly string[]): Library {
  if (!roots) return structuredClone(library);
  const result = structuredClone(library);
  for (const kind of collections) result[kind] = [];
  const indexed = index(library);
  // Traverse usage headers and sites separately. A process only owns its own
  // occurrences, while an explicit usage root includes all its sites.
  const visited = new Set<string>();
  const pending = [...roots];
  const emitted = new Map<string, RecordData>();
  while (pending.length) {
    const target = pending.pop()!;
    if (visited.has(target)) continue;
    visited.add(target);
    const entry = indexed.get(target);
    if (!entry) continue;
    const { kind, row } = entry;
    if (kind === 'usages') {
      const { sites, ...header } = row;
      let copy = emitted.get(row.id);
      if (!copy) {
        copy = { ...structuredClone(header), sites: [] };
        emitted.set(row.id, copy);
        result.usages.push(copy);
        pending.push(...links(header).map(link => link.target));
      }
      if (target === row.id) pending.push(...(sites as RecordData[]).map(site => site.id).reverse());
      else {
        const site = (sites as RecordData[]).find(item => item.id === target)!;
        (copy.sites as RecordData[]).push(structuredClone(site));
        pending.push(...links(site).map(link => link.target));
      }
      continue;
    }
    if (emitted.has(row.id)) continue;
    emitted.set(row.id, row);
    result[kind].push(structuredClone(row));
    pending.push(...links(row).map(link => link.target));
    if (kind === 'processes') {
      for (const usage of library.usages) {
        for (const site of usage.sites as RecordData[]) if (site.processId === row.id) pending.push(site.id);
      }
    }
  }
  for (const usage of result.usages) {
    const original = indexed.get(usage.id)!.row.sites as RecordData[];
    const ids = new Set((usage.sites as RecordData[]).map(site => site.id));
    usage.sites = structuredClone(original.filter(site => ids.has(site.id)));
  }
  if (result.importSources) {
    const included = index(result);
    result.importSources = result.importSources.filter(s => emitted.has(s.localId));
    for (const source of result.importSources) {
      if (source.occurrences) source.occurrences = source.occurrences.filter(pair => included.has(pair.localId));
    }
  }
  return result;
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (!object(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
}

type ProcessRename = { oldName: string; newName: string };
function processKey(row: RecordData) {
  return JSON.stringify([row.scope ?? '', row.name]);
}

function occurrences(kind: Collection, row: RecordData): RecordData[] {
  return (kind === 'processes' ? row.references : kind === 'usages' ? row.sites : []) as RecordData[];
}

// Translate an incoming batch together so reference tokens, offsets and IUT sites
// follow the same ID mapping during preview, first import and later reimports.
function translate(incoming: Library, remap: Map<string, string>, renamedProcesses: Map<string, ProcessRename>) {
  if (!remap.size && !renamedProcesses.size) return incoming;
  const next = structuredClone(incoming);
  const copiedProcessSiteShifts = new Map<string, Array<{ end: number; delta: number }>>();
  for (const kind of collections) for (const copy of next[kind]) {
    const originalId = copy.id;
    const originalRefTargets = kind === 'processes' && Array.isArray(copy.references)
      ? (copy.references as RecordData[]).map(ref => typeof ref.targetProcessId === 'string' ? ref.targetProcessId : '')
      : [];
    walk(copy, (record, key, value) => {
      if (id(value) && remap.has(value) &&
        (key === 'id' || Object.hasOwn(targetKinds, key) || otherReferences.has(key))) {
        record[key] = remap.get(value);
      }
      if (referenceLists.has(key) && Array.isArray(value)) {
        record[key] = value.map(item => id(item) ? remap.get(item) ?? item : item);
      }
    });
    if (kind === 'processes') {
      const renamedSelf = renamedProcesses.get(originalId);
      if (renamedSelf && copy.name === renamedSelf.oldName) copy.name = renamedSelf.newName;
      if (typeof copy.expression === 'string' && Array.isArray(copy.references)) {
        const refs = copy.references as RecordData[];
        const renames = refs
          .map((ref, idx) => ({ ref, target: renamedProcesses.get(originalRefTargets[idx]) }))
          .filter((entry): entry is { ref: RecordData; target: ProcessRename } =>
            Boolean(entry.target) &&
            typeof entry.ref.start === 'number' &&
            typeof entry.ref.end === 'number' &&
            entry.ref.token === entry.target!.oldName)
          .sort((a, b) => (b.ref.start as number) - (a.ref.start as number));
        if (renames.length > 0) {
          let expression = copy.expression;
          const shifts: Array<{ end: number; delta: number }> = [];
          for (const { ref, target } of renames) {
            const start = ref.start as number;
            const end = ref.end as number;
            if (start < 0 || !Number.isInteger(start) || !Number.isInteger(end) ||
                end > expression.length || expression.slice(start, end) !== target.oldName)
              throw Error('Stale process reference ' + ref.id + ' in ' + originalId);
            const delta = target.newName.length - (end - start);
            expression = expression.slice(0, start) + target.newName + expression.slice(end);
            ref.token = target.newName;
            ref.end = start + target.newName.length;
            if (delta !== 0) {
              for (const otherRef of refs) {
                if (otherRef !== ref && typeof otherRef.start === 'number' && typeof otherRef.end === 'number' && otherRef.start >= end) {
                  otherRef.start += delta;
                  otherRef.end += delta;
                }
              }
              shifts.push({ end, delta });
            }
          }
          copy.expression = expression;
          if (shifts.length > 0) copiedProcessSiteShifts.set(copy.id, shifts);
        }
      }
    }
  }
  if (copiedProcessSiteShifts.size > 0) {
    for (const usage of next.usages) {
      if (!Array.isArray(usage.sites)) continue;
      for (const site of usage.sites as RecordData[]) {
        const shifts = typeof site.processId === 'string' ? copiedProcessSiteShifts.get(site.processId) : undefined;
        if (!shifts || typeof site.start !== 'number' || typeof site.end !== 'number') continue;
        for (const shift of shifts) {
          if (site.start >= shift.end) {
            site.start += shift.delta;
            site.end += shift.delta;
          }
        }
      }
    }
  }
  return next;
}

export function previewImport(current: Library, incoming: Library) {
  const existing = index(current);
  const sources = new Map((current.importSources ?? [])
    .filter(s => s.libraryId === incoming.libraryId && existing.get(s.localId)?.row.id === s.localId)
    .map(s => [s.recordId, s]));
  const remap = new Map<string, string>();
  const renames = new Map<string, ProcessRename>();
  for (const source of sources.values()) {
    if (source.recordId !== source.localId) remap.set(source.recordId, source.localId);
    for (const pair of source.occurrences ?? []) remap.set(pair.sourceId, pair.localId);
    if (source.rename) renames.set(source.recordId, source.rename);
  }
  const translated = translate(incoming, remap, renames);
  const names = new Map(current.processes.map(row => [processKey(row), row]));
  return collections.flatMap(kind => translated[kind].map((row, i) => {
    const original = incoming[kind][i];
    const sourceId = original.id;
    const found = existing.get(row.id);
    // A copied dependency must not silently rebind an unchanged shared caller.
    // Prefer its exact original links on repeat imports of that same caller.
    if (found && found.kind === kind && sources.has(sourceId) &&
        JSON.stringify(canonical(found.row)) === JSON.stringify(canonical(original))) row = original;
    const named = kind === 'processes' ? names.get(processKey(row)) : undefined;
    const nameConflict = named && named.id !== row.id ? named : undefined;
    if (kind === 'processes' && !named) names.set(processKey(row), row);
    const status = nameConflict ? 'conflict' : !found ? 'new' : found.kind === kind &&
      JSON.stringify(canonical(found.row)) === JSON.stringify(canonical(row)) ? 'identical' : 'conflict';
    return { kind, row, sourceId, tracked: sources.has(sourceId), existing: found?.row ?? named,
      nameConflict, idConflict: !!found, status };
  }));
}

type Decision = 'keep' | 'update' | 'copy';

export function mergeLibrary(current: Library, incoming: Library, decisions: ReadonlyMap<string, Decision>) {
  const next = structuredClone(current);
  const existing = index(current);
  const changes = previewImport(current, incoming);
  const remap = new Map<string, string>();
  const usedProcessKeys = new Set(current.processes.map(processKey));
  for (const change of changes) {
    if (change.kind === 'processes' && change.status !== 'conflict') usedProcessKeys.add(processKey(change.row));
  }
  const renamedProcesses = new Map<string, ProcessRename>();
  const replacedFromOtherCollection = new Map<string, Collection>();
  for (const { kind, status, row, sourceId, nameConflict, idConflict } of changes) {
    if (status !== 'conflict') continue;
    const decision = decisions.get(sourceId);
    if (!decision) throw new Error('Choose an import action for ' + sourceId);
    if (nameConflict && (decision === 'update' || (!idConflict && decision === 'keep')))
      throw Error('Duplicate process name in scope: ' + row.name + '. Import under a unique name or cancel.');
    if (decision === 'copy') {
      // A spelling collision alone never requires replacing a stable ID.
      if (idConflict) {
        remap.set(row.id, crypto.randomUUID());
        for (const occurrence of occurrences(kind, row)) remap.set(occurrence.id, crypto.randomUUID());
      }
      if (kind === 'processes' && typeof row.name === 'string' && usedProcessKeys.has(processKey(row))) {
        const base = /^[A-Za-z_]\w*$/.test(row.name) ? row.name : 'Process';
        let candidate = base + '_copy';
        let suffix = 2;
        while (usedProcessKeys.has(processKey({ ...row, name: candidate }))) {
          candidate = base + '_copy' + suffix++;
        }
        renamedProcesses.set(row.id, { oldName: row.name, newName: candidate });
        usedProcessKeys.add(processKey({ ...row, name: candidate }));
      }
    } else if (decision === 'update') {
      const found = existing.get(row.id);
      if (found && found.row.id !== row.id) throw Error('Cannot update ' + row.id + ': ID collides with an occurrence.');
      if (found && found.kind !== kind) replacedFromOtherCollection.set(row.id, found.kind);
    }
  }

  const batch = emptyLibrary(incoming.libraryId);
  for (const { kind, row } of changes) batch[kind].push(row);
  const translated = translate(batch, remap, renamedProcesses);
  const byId = index(readLibrary(translated));
  const original = index(incoming);
  const sources = new Map((next.importSources ?? []).map(s => [JSON.stringify([s.libraryId, s.recordId]), s]));
  for (const { kind, status, row, sourceId } of changes) {
    if (status === 'conflict' && decisions.get(sourceId) === 'keep') continue;
    const copy = byId.get(remap.get(row.id) ?? row.id)!.row;
    const previousCollection = replacedFromOtherCollection.get(row.id);
    if (previousCollection) next[previousCollection] = next[previousCollection].filter(entry => entry.id !== row.id);
    if (status !== 'identical') {
      const position = next[kind].findIndex(entry => entry.id === copy.id);
      if (position === -1) next[kind].push(copy);
      else next[kind][position] = copy;
    }
    const raw = original.get(sourceId)!.row;
    const source: ImportSource = { libraryId: incoming.libraryId, recordId: sourceId, localId: copy.id };
    if (kind === 'processes' && raw.name !== copy.name)
      source.rename = { oldName: raw.name!, newName: copy.name! };
    const local = occurrences(kind, copy);
    const pairs = occurrences(kind, raw).map((entry, i) => ({ sourceId: entry.id, localId: local[i].id }))
      .filter(pair => pair.sourceId !== pair.localId);
    if (pairs.length) source.occurrences = pairs;
    sources.set(JSON.stringify([source.libraryId, sourceId]), source);
  }
  if (sources.size) next.importSources = [...sources.values()];
  const checked = readLibrary(next);
  const issues = libraryIssues(checked);
  if (issues.length) throw new Error(issues.join('\n'));
  return checked;
}

export function splitUsage(library: Library, usageId: string, siteId: string,
  changes: Pick<RecordData, 'conditionId' | 'wrapper'>): Library {
  const usage = library.usages.find(row => row.id === usageId);
  const sites = usage?.sites as RecordData[] | undefined;
  const site = sites?.find(row => row.id === siteId);
  if (!usage || !sites || !site) throw new Error('The selected occurrence was not found.');
  const process = library.processes.find(row => row.id === site.processId);
  let processes = library.processes;
  const newId = sites.length === 1 ? usageId : 'i_' + crypto.randomUUID().replaceAll('-', '_');
  const nextName = sites.length > 1 && typeof usage.name === 'string' && usage.name.trim()
    ? `${usage.name} (${site.id})`
    : usage.name;
  const next = { ...usage, ...changes, id: newId, ...(nextName !== undefined ? { name: nextName } : {}), sites: [site] };
  if (process && newId !== usageId) {
    const expression = String(process.expression);
    const { start, end, token } = site;
    if (typeof start !== 'number' || typeof end !== 'number' || expression.slice(start, end) !== token) {
      throw new Error('The process source changed. Refresh the occurrence anchor before editing this use.');
    }
    const delta = newId.length - (end - start);
    next.sites = [{ ...site, token: newId, ordinal: 0, end: start + newId.length }];
    processes = processes.map(row => row.id === process.id ? { ...row,
      expression: expression.slice(0, start) + newId + expression.slice(end),
      references: (row.references as RecordData[]).map(ref =>
        typeof ref.start === 'number' && typeof ref.end === 'number' && ref.start >= end
          ? { ...ref, start: ref.start + delta, end: ref.end + delta } : ref),
    } : row);
    library = { ...library, usages: library.usages.map(row => ({ ...row,
      sites: (row.sites as RecordData[]).map(item => item.processId === process.id &&
        typeof item.start === 'number' && typeof item.end === 'number' && item.start >= end
        ? { ...item, start: item.start + delta, end: item.end + delta,
            ...(item.token === token && typeof item.ordinal === 'number' && item.ordinal > 0
              ? { ordinal: item.ordinal - 1 } : {}) } : item),
    })) };
  }
  const usages = library.usages.map(row => row.id !== usageId ? row :
    sites.length === 1 ? next : { ...row, sites: (row.sites as RecordData[]).filter(item => item.id !== siteId) });
  const updated = readLibrary({ ...library, processes, usages: sites.length === 1 ? usages : [...usages, next] });
  const issues = libraryIssues(updated);
  if (issues.length) throw new Error(issues.join('\n'));
  return updated;
}

// Member 4 can supply additional protected IDs for parked or unopened views.
// A split is allowed because the site identity moves with its bindings.
export function removedSites(before: Library, after: Library, additional: readonly string[] = []) {
  const retained = new Set(after.usages.flatMap(row => (row.sites as RecordData[]).map(site => site.id)));
  return before.usages.flatMap(row => (row.sites as RecordData[]).filter(site =>
    (site.diagram || site.processId || additional.includes(site.id)) && !retained.has(site.id)));
}

export function occurrenceImpact(library: Library, id: string) {
  return library.usages.filter(u => [u.id,u.conditionId,u.interactionId].includes(id))
    .flatMap(u => (u.sites as RecordData[]).map(site => ({
      id: site.id, usageId: u.id, diagram: site.diagram, element: site.element,
      diagramId: site.diagramId, processId: site.processId, token: site.token,
    })));
}
