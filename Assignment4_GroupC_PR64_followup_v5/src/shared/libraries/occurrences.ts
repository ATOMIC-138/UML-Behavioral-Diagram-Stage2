import type { Library, RecordData } from './model';
import { parseProcess, type ProcessNode } from '../../conversion/processLanguage';
import type { Kind, Session } from '../namedViews/types';
import { asWork, materialize, resolveRevision } from '../namedViews/store';

export type CanvasKind = Kind | 'interaction-overview';
type Data = Record<string, unknown>;
export type Canvas = { kind: CanvasKind; location: string; key: string; drawing: Data };
export type Occurrence = {
  key: string; id: string; element: string; location: string;
  sequenceReference?: boolean;
  canvas?: Canvas; source?: { text: string; start: number; end: number };
};
export type Results = { entries: Occurrence[]; issues: string[] };
const codes = { sequence: 'SD', activity: 'AD', 'state-machine': 'SMD', 'interaction-overview': 'IOD' };
const fields = (value: unknown): Data => value && typeof value === 'object' ? value as Data : {};
const list = (value: unknown): RecordData[] => Array.isArray(value) ? value : [];

export function projectCanvases(session: Session, read: (kind: CanvasKind) => Data | undefined) {
  const canvases: Canvas[] = [];
  const issues: string[] = [];
  for (const kind of Object.keys(codes) as CanvasKind[]) {
    try {
      const drawing = read(kind);
      if (!drawing) issues.push(codes[kind] + ' workspace unavailable.');
      else if (!drawing.closed) canvases.push({ drawing, kind, key: kind, location: codes[kind] + ' · current' });
    } catch { issues.push(codes[kind] + ' workspace could not be inspected.'); }
  }
  const saved = [
    ...session.views.map(v => ({ work: asWork(v), key: 'view:' + v.id, label: v.name + ' · ' + v.id })),
    ...session.parked.map(p => ({ work: p.work, key: 'parked:' + p.id, label: 'parked · ' + p.id })),
  ];
  for (const { work, key, label } of saved) {
    try {
      const drawing = materialize(resolveRevision(session, work), work);
      canvases.push({ drawing, kind: work.kind, key, location: codes[work.kind] + ' · ' + label });
    } catch { issues.push('Unavailable revision for ' + label); }
  }
  return { canvases, issues };
}

function elements({ kind, drawing }: Canvas) {
  return list(kind === 'sequence' ? drawing.messages : kind === 'state-machine' ? drawing.edges : drawing.nodes);
}

function binding(kind: CanvasKind, item: RecordData) {
  if (kind === 'sequence') return item.siteId;
  if (kind === 'state-machine') {
    const behavior = fields(fields(item.interaction).behavior);
    const legacy = fields(fields(item.augmentedInteraction).behavior);
    return fields(behavior.attributes).librarySiteId ?? fields(legacy.attributes).librarySiteId;
  }
  return item.librarySiteId ?? fields(item.libraryBinding).siteId;
}

// One index per inspection. Never cache addresses across project replacements.
export function occurrenceIndex(library: Library, canvases: Canvas[]) {
  const index = new Map<string, Results>();
  function bucket(id: string) {
    if (!index.has(id)) index.set(id, { entries: [], issues: [] });
    return index.get(id)!;
  }
  const processes = new Map(library.processes.map(p => [p.id, p]));
  const spans = new Map<string, number>();
  const syntax = new Map<string, { interactions: ProcessNode[]; refs: ProcessNode[] }>();
  function parsedAnchors(owner: RecordData) {
    if (!syntax.has(owner.id)) {
      const result = { interactions: [] as ProcessNode[], refs: [] as ProcessNode[] };
      function visit(node: ProcessNode) {
        if (node.kind === 'interaction') result.interactions.push(node);
        if (node.kind === 'ref') result.refs.push(node);
        node.children.forEach(visit);
        node.attributes?.forEach(attribute => attribute.bodies.forEach(visit));
      }
      const { ast } = parseProcess(String(owner.expression));
      if (ast) visit(ast);
      result.interactions.sort((a,b) => a.operator.span.start.offset - b.operator.span.start.offset);
      syntax.set(owner.id, result);
    }
    return syntax.get(owner.id)!;
  }
  const span = (owner: unknown, item: RecordData) => JSON.stringify([owner, item.start, item.end]);
  const countSpan = (owner: unknown, item: RecordData) => {
    const key = span(owner, item);
    spans.set(key, (spans.get(key) ?? 0) + 1);
  };
  for (const owner of library.processes) for (const ref of list(owner.references)) countSpan(owner.id, ref);
  for (const usage of library.usages) for (const site of list(usage.sites)) countSpan(site.processId, site);
  function anchor(owner: RecordData, call: RecordData, targets: Results[], reference = false) {
    const text = String(owner.expression);
    const { start, end, token } = call;
    const parsed = parsedAnchors(owner);
    const matching = (reference ? parsed.refs.map(n => n.reference) : parsed.interactions.map(n => n.operator))
      .filter(n => n?.text === token);
    const position = matching.findIndex(n => n?.span.start.offset === start && n?.span.end.offset === end);
    if (position < 0 || (!reference && call.ordinal !== position) ||
        spans.get(span(owner.id, call)) !== 1 ||
        typeof start !== 'number' || typeof end !== 'number' || !Number.isInteger(start) ||
        !Number.isInteger(end) || start < 0 || end <= start || end > text.length || text.slice(start, end) !== token) {
      for (const result of targets) result.issues.push('Missing or stale PA anchor ' + call.id);
      return;
    }
    for (const result of targets) result.entries.push({
      key: JSON.stringify(['PA', owner.id, call.id, start, end]), id: call.id, element: owner.id,
      location: 'PA · ' + owner.name + ' · ' + owner.id, source: { text, start, end },
    });
  }
  for (const owner of library.processes) for (const ref of list(owner.references)) {
    if (typeof ref.targetProcessId === 'string' && processes.has(ref.targetProcessId))
      anchor(owner, ref, [bucket(ref.targetProcessId)], true);
  }
  type Site = { site: RecordData; usage: RecordData; targets: Results[] };
  const sites = new Map<string, Site>();
  const legacy = new Map<string, Site[]>();
  const address = (kind: unknown, diagram: unknown, element: unknown) => JSON.stringify([kind, diagram, element]);
  const found = new Set<string>();
  for (const usage of library.usages) {
    const interaction = library.interactions.find(i => i.id === usage.interactionId);
    const condition = library.conditions.find(c => c.id === usage.conditionId);
    for (const site of list(usage.sites)) {
      const keys = new Set([usage.id, usage.interactionId, usage.conditionId, interaction?.operationRefId,
        condition?.propertyId, interaction?.processId, fields(site.bindings).receiverRoleId, fields(site.bindings).roleId]);
      const targets = [...keys].filter((v): v is string => typeof v === 'string').map(bucket);
      const link = { site, usage, targets };
      sites.set(site.id, link);
      if (site.legacy && site.diagramId && site.element) {
        const key = address(site.diagram, site.diagramId, site.element);
        legacy.set(key, [...legacy.get(key) ?? [], link]);
      }
      const owner = processes.get(String(site.processId));
      if (owner && site.processId === owner.id) {
        anchor(owner, site, targets);
        found.add(site.id);
      }
    }
  }
  for (const canvas of canvases) {
    const { kind, drawing, location } = canvas;
    const items = elements(canvas);
    const diagramId = kind === 'sequence' ? drawing.diagramId : fields(drawing.metadata).modelId;
    const libraryLink = fields(fields(fields(drawing.meta).context).libraryLink);
    // The official Sequence projection uses the owner's reference ID as the
    // frame ID. A local ref with a similar title is not a project binding.
    if (kind === 'sequence' && libraryLink.libraryId === library.libraryId && typeof libraryLink.processId === 'string') {
      const owner = processes.get(libraryLink.processId);
      const frames = list(drawing.references);
      for (const ref of list(owner?.references)) {
        if (typeof ref.targetProcessId !== 'string' || !processes.has(ref.targetProcessId)) continue;
        const result = bucket(ref.targetProcessId);
        const matches = frames.filter(f => f.id === ref.id);
        if (matches.length !== 1) {
          result.issues.push(location + ' · missing or ambiguous SD reference ' + ref.id);
          continue;
        }
        result.entries.push({ id: ref.id, element: ref.id, key: JSON.stringify([canvas.key, 'ref', ref.id]),
          location, canvas, sequenceReference: true });
      }
    }
    const counts = new Map<unknown, number>();
    const ids = new Map<string, number>();
    for (const item of items) {
      ids.set(item.id, (ids.get(item.id) ?? 0) + 1);
      const site = binding(kind, item);
      if (site) counts.set(site, (counts.get(site) ?? 0) + 1);
    }
    const candidates = new Map<string, { item: RecordData; targets: Results[] }[]>();
    function add(id: string, item: RecordData, targets: Results[]) {
      const group = candidates.get(id) ?? [];
      group.push({ item, targets });
      candidates.set(id, group);
    }
    for (const item of items) {
      if ((kind === 'interaction-overview' && item.kind === 'Interaction Use' || kind === 'activity') &&
          typeof item.targetProcessId === 'string' && processes.has(item.targetProcessId)) {
        const result = bucket(item.targetProcessId);
        if (typeof item.referenceId === 'string' && item.referenceId.trim()) add(item.referenceId, item, [result]);
        else result.issues.push(location + ' · missing reference ID on ' + item.id);
      }
      if (kind === 'interaction-overview') continue;
      const direct = binding(kind, item);
      const native = fields(item.libraryBinding);
      const matches = direct != null ? [sites.get(String(direct))] :
        legacy.get(address(codes[kind], diagramId, item.id)) ?? [];
      for (const match of matches) {
        if (!match) continue;
        const { site, usage, targets } = match;
        if (matches.length !== 1 || (direct != null && (direct !== site.id || counts.get(direct) !== 1)) ||
            (site.legacy && direct == null && (!site.localId ||
              site.localId !== (kind === 'state-machine' ? item.sourceInteractionId ?? item.id : item.interaction ?? item.id))) ||
            (site.diagram && site.diagram !== codes[kind]) ||
            (libraryLink.libraryId && libraryLink.libraryId !== library.libraryId) ||
            (libraryLink.processId && site.processId && site.processId !== libraryLink.processId) ||
            (site.diagramId && site.diagramId !== diagramId) || (site.element && site.element !== item.id) ||
            (native.libraryId && native.libraryId !== library.libraryId) ||
            (native.interactionId && native.interactionId !== usage.interactionId) ||
            (native.conditionId !== undefined && native.conditionId !== usage.conditionId) ||
            (native.usageId && native.usageId !== usage.id) || (native.siteId && native.siteId !== site.id)) {
          for (const result of targets) result.issues.push(location + ' · ambiguous or stale site ' + site.id);
          continue;
        }
        add(site.id, item, targets);
      }
    }
    for (const [id, group] of candidates) {
      for (const { item, targets } of group) for (const result of targets) {
        if (group.length !== 1 || !item.id || ids.get(item.id) !== 1) {
          result.issues.push(location + ' · ambiguous occurrence ' + id);
          continue;
        }
        found.add(id);
        result.entries.push({ key: JSON.stringify([canvas.key, id, item.id]), id, element: item.id, location, canvas });
      }
    }
  }
  for (const { site, targets } of sites.values()) if (!found.has(site.id))
    for (const result of targets) result.issues.push('No verified location for site ' + site.id);
  return index;
}
