/*
 * Document model: normalisation of input from other teams, persistence
 * (serialise / restore without re-layout) and pure editing operations used
 * by the interactive editor. Works in the browser and in Node.
 *
 * This is the ONE representation of an activity diagram in the integrated
 * editor. Nodes carry the UML kinds and attributes of the PrettyAD symbol
 * library (pins, object type, state, join specification, ...); edges carry
 * their UML kind (control / object / interrupt / exception); interruptible
 * regions, structured nodes and notes are stored alongside.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./layout-engine.js'), require('./uml-bridge.js'));
  else root.ActivityModel = factory(root.ActivityLayout, root.ActivityUML);
}(typeof self !== 'undefined' ? self : this, function (AL, UML) {
  'use strict';

  const FORMAT = 'activity-diagram-layout';
  const VERSION = 2;
  const EDGE_KINDS = ['control', 'object', 'interrupt', 'exception'];
  function edgeKind(v) {
    if (v == null || v === '') return null;
    const k = String(v).toLowerCase().replace(/[\s_-]/g, '').replace(/(flow|edge)$/, '');
    if (EDGE_KINDS.includes(k)) return k;
    if (k === 'data') return 'object';
    if (k === 'interrupting') return 'interrupt';
    if (k === 'exceptionhandler') return 'exception';
    return null;
  }
  const REGION_KINDS = ['interruptible', 'structured', 'expansion'];
  const HEADER_H = AL.DEFAULTS.laneHeaderHeight;
  const MIN_LANE_W = 100;

  const clone = o => JSON.parse(JSON.stringify(o));
  const num = v => (v === null || v === undefined || v === '' ? NaN : Number(v));
  const pick = (o, keys) => { for (const k of keys) if (o && o[k] !== undefined && o[k] !== null) return o[k]; return undefined; };

  // ============================================================ normalise --
  /**
   * Accepts the formats other teams are likely to produce:
   *  - lanes as strings or objects ({id, name|label|title, order, width})
   *  - nodes with lane|swimlane|laneId|partition, label|name|text, type|kind
   *  - edges with from|source|src, to|target|dst, label|guard, waypoints|points
   * Returns {doc, warnings}.
   */
  function normalize(input) {
    const warnings = [];
    if (typeof input === 'string') input = JSON.parse(input);
    if (!input || typeof input !== 'object') throw new Error('Diagram must be a JSON object');
    let src = input.diagram && !input.nodes ? input.diagram : input;
    // PrettyAD Diagram Model (static renderer, process algebra): convert first
    if (UML && UML.isPadModel(src)) src = UML.fromPadModel(src, src.meta);
    const lanesIn = src.lanes || src.swimlanes || src.partitions || [];
    const nodesIn = src.nodes || src.activities || [];
    const edgesIn = src.edges || src.flows || src.transitions || [];

    const lanes = [];
    const laneIds = new Set();
    lanesIn.forEach((l, i) => {
      const o = typeof l === 'string' ? { id: l, name: l } : Object.assign({}, l);
      o.id = String(pick(o, ['id', 'name', 'label', 'title']) ?? ('L' + (i + 1)));
      o.name = String(pick(o, ['name', 'label', 'title']) ?? o.id);
      const ord = num(o.order);
      o.order = Number.isFinite(ord) ? ord : i;
      const w = num(o.width);
      if (Number.isFinite(w) && w > 0) o.width = w; else delete o.width;
      o._i = i;
      if (laneIds.has(o.id)) { warnings.push(`Duplicate lane id "${o.id}" ignored`); return; }
      laneIds.add(o.id);
      lanes.push(o);
    });

    const nodes = [];
    const nodeIds = new Set();
    nodesIn.forEach((n, i) => {
      const o = Object.assign({}, n);
      o.id = String(pick(o, ['id', 'key', 'name']) ?? ('N' + (i + 1)));
      o.label = String(pick(o, ['label', 'name', 'text', 'title']) ?? '');
      // `kind` is the UML node kind in PrettyAD models, where `type` is the
      // classifier of an object node ("order : Order")
      const kind = o.kind, typ = pick(o, ['type', 'nodeType']);
      if (typeof kind === 'string' && AL.TYPES.includes(kind)) {
        o.type = kind;
        if (typ !== undefined && !AL.TYPES.includes(typ) && !o.objectType) o.objectType = String(typ);
      } else o.type = AL.normType(typ ?? kind);
      delete o.kind; delete o.nodeType;
      if (Array.isArray(o.pins) && UML) o.pins = o.pins.map(UML.cleanPin); else delete o.pins;
      if (o.type !== 'action' && o.label === o.id && /^(start|end|initial|final|fork|join|merge)/i.test(o.id)) o.label = '';
      let lane = pick(o, ['lane', 'swimlane', 'laneId', 'partition']);
      delete o.swimlane; delete o.laneId; delete o.partition;
      if (lane && typeof lane === 'object') lane = lane.id;
      if (lane === undefined && !lanesIn.length) lane = '__main';
      else if (lane === undefined) {
        lane = '__unassigned';
        warnings.push(`Node "${o.id}" has no lane; put into "(unassigned)"`);
      }
      lane = String(lane);
      if (!laneIds.has(lane)) {
        if (lanesIn.length && lane !== '__unassigned') warnings.push('Unknown lane "' + lane + '" for ' + o.id);
        laneIds.add(lane);
        if (lane === '__main') lanes.push({ id: lane, name: '', implicit: true, order: Infinity, _i: lanes.length });
        else lanes.push({ id: lane, name: lane === '__unassigned' ? '(unassigned)' : lane, order: Infinity, _i: lanes.length });
      }
      o.lane = lane;
      for (const k of ['x', 'y', 'width', 'height']) {
        const v = num(o[k]);
        if (Number.isFinite(v) && (k === 'x' || k === 'y' || v > 0)) o[k] = v;
        else {
          if (o[k] != null) warnings.push('Invalid ' + k + ' on ' + o.id + ', using layout value');
          delete o[k];
        }
      }
      if (nodeIds.has(o.id)) { warnings.push(`Duplicate node id "${o.id}" ignored`); return; }
      nodeIds.add(o.id);
      nodes.push(o);
    });

    // interruptible regions / structured nodes: membership only, the box follows the members
    const regions = [];
    for (const [i, r] of (src.regions || []).entries()) {
      if (!r || typeof r !== 'object') continue;
      const id = String(r.id || ('R' + (i + 1)));
      if (nodeIds.has(id) || regions.some(x => x.id === id)) { warnings.push(`Duplicate region id "${id}" ignored`); continue; }
      const o = Object.assign({}, r, { id });
      o.kind = REGION_KINDS.includes(r.kind) ? r.kind : (r.type === 'structured' ? 'structured' : 'interruptible');
      o.members = (r.members || []).concat(r.children || []).map(String);
      delete o.children; delete o.type; delete o.collapsedBox;
      for (const k of ['x', 'y', 'w', 'h', 'width', 'height']) delete o[k];
      if (Array.isArray(o.pins) && UML) o.pins = o.pins.map(UML.cleanPin); else delete o.pins;
      regions.push(o);
    }
    const regionIds = new Set(regions.map(r => r.id));
    for (const r of regions) r.members = r.members.filter(m => nodeIds.has(m) || (regionIds.has(m) && m !== r.id));
    const endpoint = id => nodeIds.has(id) || regionIds.has(id);

    const edges = [];
    // Recover only source-confirmed legacy loop labels, never arbitrary constraints.
    let legacyLoops;
    const edgeIds = new Set();
    edgesIn.forEach((e, i) => {
      const o = Object.assign({}, e);
      o.from = pick(o, ['from', 'source', 'src', 'start']);
      o.to = pick(o, ['to', 'target', 'dst', 'end']);
      delete o.source; delete o.target; delete o.src; delete o.dst;
      if (o.from && typeof o.from === 'object') o.from = o.from.id;
      if (o.to && typeof o.to === 'object') o.to = o.to.id;
      o.from = String(o.from); o.to = String(o.to);
      if (!endpoint(o.from) || !endpoint(o.to)) {
        warnings.push(`Edge ${o.id || i + 1} (${o.from} → ${o.to}) refers to an unknown node and was dropped`);
        return;
      }
      let id = String(pick(o, ['id']) ?? ('E' + (i + 1)));
      if (edgeIds.has(id)) warnings.push('Duplicate edge id "' + id + '" renamed');
      while (edgeIds.has(id)) id += '_';
      edgeIds.add(id);
      o.id = id;
      for (const field of ['sourcePort','targetPort']) {
        const port = o[field];
        if (port && (!['top','bottom','left','right'].includes(port.side) ||
            (port.ratio != null && (!Number.isFinite(port.ratio) || port.ratio < 0 || port.ratio > 1)))) {
          warnings.push('Invalid ' + field + ' on ' + id + ', routing again');
          delete o[field];
        }
      }
      // label = guard (drawn at the source end); name = exception type / interrupt name
      const nativeLabel = src.meta?.commonGuards === true;
      const guard = nativeLabel ? o.label : pick(o, ['guard', 'label']);
      if (o.probability !== undefined && (!Number.isFinite(o.probability) || o.probability < 0 || o.probability > 1))
        throw Error('Invalid edge probability on ' + id);
      const name = o.name ?? (!nativeLabel && o.guard !== undefined && o.label !== undefined && o.label !== o.guard ? o.label : undefined);
      if (guard !== undefined && guard !== '') o.label = String(guard); else delete o.label;
      if (name !== undefined && name !== '') o.name = String(name); else delete o.name;
      delete o.guard;
      // kind is canonical; flowType / edgeType / type spellings such as "objectFlow"
      // (Group I&P files) or "ControlFlow" are accepted on import.
      const kind = edgeKind(o.kind) || edgeKind(o.flowType) || edgeKind(o.edgeType) || edgeKind(o.type) || 'control';
      o.kind = kind;
      if (kind === 'control' && o.loopBounds === undefined && src.meta?.source?.processAlgebra &&
          /^\{(?:min = \d+, )?max = \d+\}$/.test(o.constraint)) {
        if (!legacyLoops) {
          const { processAlgebra, context } = src.meta.source;
          try {
            legacyLoops = UML.fromProcessAlgebra(processAlgebra, context, 'smart').edges.filter(edge => edge.loopBounds);
          } catch { legacyLoops = []; } // Older source dialects may no longer parse.
        }
        const match = legacyLoops.find(edge => edge.id === o.id && edge.from === o.from &&
          edge.to === o.to && edge.constraint === o.constraint);
        if (match) {
          o.loopBounds = match.loopBounds;
          delete o.constraint;
        }
      }
      if (o.loopBounds !== undefined) {
        if (kind !== 'control') throw Error('Loop bounds require a control flow');
        const label = UML.PrettyAD.loopBoundLabel(o.loopBounds);
        // The PA builder also supplies a display label. Keep only user constraints here.
        // Older loop editors also read the generated label in constraint.
        o.loopBounds = { ...o.loopBounds };
      }
      delete o.type; delete o.flowType; delete o.edgeType;
      const wps = pick(o, ['waypoints', 'points', 'bendpoints']);
      delete o.points; delete o.bendpoints;
      o.waypoints = Array.isArray(wps) ? wps.map(p => Array.isArray(p) ? { x: +p[0], y: +p[1] } : { x: +p?.x, y: +p?.y })
        .filter(p => Number.isFinite(p.x) && Number.isFinite(p.y)) : [];
      if (wps != null && (!Array.isArray(wps) || wps.length !== o.waypoints.length))
        warnings.push('Invalid waypoints on ' + id + ', discarded invalid coordinates');
      if (Array.isArray(wps) && pick(e, ['points']) && o.waypoints.length >= 2 && !e.waypoints) {
        // a full polyline (endpoints included) was given
        o.waypoints = o.waypoints.slice(1, -1);
      }
      o.manual = !!o.manual;
      edges.push(o);
    });

    const notes = [];
    for (const [i, q] of (src.notes || src.comments || []).entries()) {
      if (!q) continue;
      const o = typeof q === 'string' ? { text: q } : Object.assign({}, q);
      o.id = String(o.id || ('Q' + (i + 1)));
      while (nodeIds.has(o.id) || regionIds.has(o.id) || notes.some(x => x.id === o.id)) o.id += '_';
      o.text = String(pick(o, ['text', 'body', 'label']) ?? '');
      delete o.body; delete o.label;
      if (o.attachTo != null) o.attachTo = String(o.attachTo);
      if (o.attachTo && !endpoint(o.attachTo)) delete o.attachTo;
      for (const k of ['x', 'y', 'width', 'height']) {
        const v = num(o[k]);
        if (Number.isFinite(v)) o[k] = v; else delete o[k];
      }
      notes.push(o);
    }

    lanes.sort((a, b) => (a.order - b.order) || (a._i - b._i));
    lanes.forEach((l, i) => { l.order = i; delete l._i; });
    const doc = { lanes, nodes, regions, edges, notes, meta: Object.assign({}, src.meta || {}) };
    // Group I&P subactivity hierarchies: membership by node id, validated by ActivityHierarchy.
    if (src.hierarchies != null) {
      if (!Array.isArray(src.hierarchies)) throw new Error('Invalid hierarchy records.');
      doc.hierarchies = clone(src.hierarchies);
    }
    if (input.name && !doc.meta.name) doc.meta.name = input.name;
    if (input.title && !doc.meta.title) doc.meta.title = input.title;
    validateCombined(doc);
    return { doc, warnings };
  }

  function hasLayout(doc) {
    return doc.nodes.length > 0 && doc.nodes.every(n => Number.isFinite(n.x) && Number.isFinite(n.y));
  }

  // ============================================================ geometry --
  function sortedLanes(doc) { return doc.lanes.slice().sort((a, b) => a.order - b.order); }

  function ensureCollections(doc) {
    if (!Array.isArray(doc.regions)) doc.regions = [];
    if (!Array.isArray(doc.notes)) doc.notes = [];
    if (!doc.meta) doc.meta = {};
    return doc;
  }
  /** A diagram without swimlanes has one implicit lane that is not drawn. */
  function isImplicit(doc) { return doc.lanes.length === 1 && !!doc.lanes[0].implicit; }

  /** Recomputes lane x from order + width (lanes are contiguous, starting at x = 0). */
  function syncLanes(doc) {
    ensureCollections(doc);
    const lanes = sortedLanes(doc);
    let x = 0;
    lanes.forEach((l, i) => {
      l.order = i;
      if (!(l.width > 0)) l.width = AL.DEFAULTS.minLaneWidth;
      if (l.implicit && lanes.length === 1) l.width = Math.max(AL.DEFAULTS.minLaneWidth * 2, Math.ceil(contentRight(doc) + 60));
      l.x = x; x += l.width;
    });
    doc.lanes = lanes;
    const h = contentHeight(doc);
    lanes.forEach(l => { l.height = h; });
    return doc;
  }
  function contentHeight(doc) {
    let maxY = Math.max(HEADER_H + 200, doc.meta?.partitionBands?.at(-1)?.bottom || 0);
    for (const n of doc.nodes) maxY = Math.max(maxY, n.y + n.height + AL.DEFAULTS.bottomMargin);
    for (const e of doc.edges) for (const p of e.waypoints || []) maxY = Math.max(maxY, p.y + AL.DEFAULTS.bottomMargin);
    for (const q of doc.notes || []) if (Number.isFinite(q.y)) maxY = Math.max(maxY, q.y + q.height + AL.DEFAULTS.bottomMargin);
    for (const r of doc.regions || []) { const b = UML.regionBox(doc, r); if (b) maxY = Math.max(maxY, b.y + b.height + AL.DEFAULTS.bottomMargin); }
    return Math.ceil(maxY);
  }
  function contentRight(doc) {
    let maxX = 0;
    for (const n of doc.nodes) if (Number.isFinite(n.x)) maxX = Math.max(maxX, UML.extentBox(n).x + UML.extentBox(n).width);
    for (const e of doc.edges) for (const p of e.waypoints || []) maxX = Math.max(maxX, p.x);
    for (const q of doc.notes || []) if (Number.isFinite(q.x)) maxX = Math.max(maxX, q.x + q.width);
    for (const region of doc.regions || []) if (region.kind === 'expansion') {
      const box = UML.regionBox(doc, region);
      if (box) maxX = Math.max(maxX, box.x + box.width);
    }
    return maxX;
  }
  /** Node, or region used as an edge endpoint (structured node). */
  function shapeById(doc, id) { return UML.shapeById(doc, id); }
  function regionById(doc, id) { return (doc.regions || []).find(r => r.id === id); }
  function noteById(doc, id) { return (doc.notes || []).find(q => q.id === id); }
  /** Regions that contain the node, directly or through nested regions. */
  function regionsOf(doc, nodeId) {
    const out = [];
    let frontier = [nodeId];
    while (frontier.length) {
      const next = [];
      for (const r of doc.regions || []) if (!out.includes(r.id) && r.members.some(m => frontier.includes(m))) { out.push(r.id); next.push(r.id); }
      frontier = next;
    }
    return out;
  }
  /** Ports of an edge, with pins resolved freshly from the owner's pin list. */
  function edgePorts(doc, edge, s, t) {
    const sp = edge.sourcePin ? UML.pinPort(s, edge.sourcePin) : null;
    const tp = edge.targetPin ? UML.pinPort(t, edge.targetPin) : null;
    return [sp || edge.sourcePort, tp || edge.targetPort];
  }
  function laneById(doc, id) { return doc.lanes.find(l => l.id === id); }
  function nodeById(doc, id) { return doc.nodes.find(n => n.id === id); }
  function laneAtX(doc, x) {
    const lanes = sortedLanes(doc);
    for (const l of lanes) if (x >= l.x && x < l.x + l.width) return l;
    if (!lanes.length) return null;
    return x < lanes[0].x ? lanes[0] : lanes[lanes.length - 1];
  }
  function edgePoints(doc, edge) {
    const s = shapeById(doc, edge.from), t = shapeById(doc, edge.to);
    if (!s || !t) return [];
    const [sp, tp] = edgePorts(doc, edge, s, t);
    return AL.edgePolyline(Object.assign({}, edge, { sourcePort: sp, targetPort: tp }), s, t);
  }
  // Remap only the display copy. The saved graph retains all members and pin endpoints.
  function handlerView(doc, collapsed) {
    if (!collapsed?.length) return doc;
    const view = clone(doc);
    const hidden = new Map();
    const hide = (region, owner) => {
      for (const id of region.members) {
        if (hidden.has(id)) continue;
        hidden.set(id, owner);
        const child = regionById(doc, id);
        if (child) hide(child, owner);
      }
    };
    // A folded ancestor wins over any folded descendants.
    const folded = view.regions.filter(r => collapsed.includes(r.id));
    for (const region of folded) {
      if (view.regions.some(parent => parent.id !== region.id && collapsed.includes(parent.id) &&
        parent.members.includes(region.id))) continue;
      const box = UML.regionBox(doc, region);
      if (!box) continue;
      hide(region, region.id);
      region.collapsedBox = { ...box, height: Math.min(54, box.height) };
      region.label = '▸ ' + (region.label || region.id);
      region.members = [];
    }
    view.nodes = view.nodes.filter(n => !hidden.has(n.id));
    view.regions = view.regions.filter(r => !hidden.has(r.id));
    for (const r of view.regions) r.members = r.members.filter(id => !hidden.has(id));
    view.edges = view.edges.filter(edge => {
      const from = hidden.get(edge.from), to = hidden.get(edge.to);
      if ((from || to) && (from || edge.from) === (to || edge.to)) return false;
      if (from) { edge.from = from; delete edge.sourcePin; }
      if (to) { edge.to = to; delete edge.targetPin; }
      if (from || to || regionById(view, edge.from) || regionById(view, edge.to)) resetEdge(view, edge);
      return true;
    });
    return view;
  }

  function adjacentFork(doc, join) {
    if (join.type !== 'join') return;
    const links = doc.edges.filter(e => e.from === join.id);
    if (links.length !== 1) return;
    const link = links[0], fork = nodeById(doc, link.to);
    if (fork?.type !== 'fork' || link.kind !== 'control' || link.name || link.label || link.constraint ||
        doc.edges.filter(e => e.to === join.id).length < 2 ||
        doc.edges.filter(e => e.to === fork.id).length !== 1 ||
        doc.edges.filter(e => e.from === fork.id).length < 2) return;
    if ([...(doc.regions || []), ...(doc.hierarchies || [])].some(r => {
      const members = r.members || r.memberNodes || [];
      return members.includes(join.id) !== members.includes(fork.id);
    })) return;
    return fork;
  }

  function validateCombined(doc) {
    for (const n of doc.nodes) {
      if (n.combinedForkId !== undefined && adjacentFork(doc, n)?.id !== n.combinedForkId)
        throw Error('Invalid combined join/fork binding.');
    }
  }

  // The selectable view and SVG share one bar. Keep both original nodes,
  // the internal flow and its route untouched for splitting and undo.
  function combinedView(doc) {
    const pairs = new Map();
    for (const join of doc.nodes) {
      if (join.combinedForkId && nodeById(doc, join.combinedForkId)) pairs.set(join.combinedForkId, join);
    }
    if (!pairs.size) return doc;
    const nodes = doc.nodes.filter(n => !pairs.has(n.id));
    const edges = doc.edges.filter(e => !pairs.has(e.to)).map(edge => {
      const join = pairs.get(edge.from);
      if (!join) return edge;
      const shown = { ...edge, from:join.id };
      // A straight fork exit may no longer line up with the shared bar.
      // Leave the bar normally before bending towards the destination.
      if (!edge.waypoints?.length && edge.sourcePort?.side === 'bottom' && edge.targetPort?.side === 'top') {
        const target = nodeById(doc, edge.to);
        if (target && target.y > join.y + join.height) {
          const start = AL.portPoint(join, edge.sourcePort);
          const end = AL.portPoint(target, edge.targetPort);
          const y = (start.y + end.y) / 2;
          shown.waypoints = [{x:start.x,y}, {x:end.x,y}];
        }
      }
      return shown;
    });
    return { ...doc, nodes, edges };
  }

  function toDrawing(doc, opts) {
    syncLanes(doc);
    const view = combinedView(doc);
    return UML.toPadModel(view, e => edgePoints(view, e), opts);
  }

  // ===================================================== load / save ------
  /**
   * Turns any input into an editable document.
   *  - Saved layout (all nodes have x/y)  -> restored exactly, NO re-layout
   *  - Partially positioned               -> only the missing nodes are placed
   *  - Pure logical data                  -> smart initial layout
   */
  // Boundary boxes are derived from the current body, never independent layout anchors.
  // Derive both bindings from existing object flows. Never key them by display text.
  function expansionBindings(doc, id) {
    const boundary = nodeById(doc, id)?.boundary;
    const owner = boundary && regionById(doc, boundary.regionId);
    if (owner?.kind !== 'expansion') throw Error('Missing expansion owner');
    const rows = [];
    for (const side of ['element', 'collection']) {
      const inside = side === 'element';
      const target = inside === (boundary.dir === 'in');
      const field = target ? 'to' : 'from';
      const pinKey = target ? 'targetPin' : 'sourcePin';
      const choices = [];
      for (const node of doc.nodes) {
        if (node.boundary || owner.members.includes(node.id) !== inside) continue;
        if (doc.regions.some(r => r.kind === 'expansion' && r !== owner && r.members.includes(node.id))) continue;
        const label = (node.label || node.type) + ' [' + node.id + ']';
        if (['object', 'centralBuffer', 'dataStore'].includes(node.type)) {
          choices.push({ nodeId: node.id, label });
        } else {
          for (const pin of node.pins || []) {
            if (pin.dir !== (target ? 'in' : 'out')) continue;
            choices.push({ nodeId: node.id, pinId: pin.id,
              label: label + ' · ' + pin.name + (pin.type ? ' : ' + pin.type : '') + ' [' + pin.id + ']' });
          }
        }
      }
      const edges = doc.edges.filter(e => e.kind === 'object' && e[target ? 'from' : 'to'] === id);
      for (const edge of edges.length ? edges : [null]) {
        rows.push({ side, field, pinKey, edgeId: edge?.id, choices,
          selected: choices.findIndex(c => c.nodeId === edge?.[field] && c.pinId === edge?.[pinKey]) });
      }
    }
    return rows;
  }

  function bindExpansion(doc, id, side, edgeId, nodeId, pinId) {
    const row = expansionBindings(doc, id).find(r => r.side === side && r.edgeId === edgeId);
    const choice = row?.choices.find(c => c.nodeId === nodeId && c.pinId === pinId);
    if (!choice) throw Error('Invalid expansion endpoint');
    const { field, pinKey } = row;
    if (!edgeId) {
      return addEdge(doc, field === 'to' ? id : nodeId, field === 'to' ? nodeId : id,
        { kind: 'object', ...(pinId && { [pinKey]: pinId }) });
    }
    const edge = doc.edges.find(e => e.id === edgeId);
    if (edge[field] === nodeId && edge[pinKey] === pinId) return edge;
    edge[field] = nodeId;
    if (pinId) edge[pinKey] = pinId;
    else delete edge[pinKey];
    resetEdge(doc, edge);
    return edge;
  }

  function attachBoundaries(doc) {
    const streaming = UML.streamingParameters(doc);
    for (const n of doc.nodes) if (n.parameterId && streaming.has(n.parameterId)) {
      const size = UML.symbolSize(n, true);
      n.width = Math.max(n.width, size.width);
      n.height = Math.max(n.height, size.height);
    }
    const frame = UML.activityFrame(doc);
    if (frame) {
      const sides = [[], []];
      for (const n of doc.nodes.filter(n => n.parameterId)) {
        const p = doc.meta.activity.parameters.find(p => p.id === n.parameterId);
        const input = p?.direction === 'in' || (p?.direction === 'inout' && doc.edges.some(e => e.from === n.id));
        sides[input ? 0 : 1].push(n);
      }
      sides.forEach((nodes, side) => {
        const gap = (frame.h - frame.headerH - nodes.reduce((h,n) => h + n.height, 0)) / (nodes.length + 1);
        let y = frame.y + frame.headerH + gap;
        for (const n of nodes) {
          const x = frame.x + side * frame.w - n.width / 2;
          if (x !== n.x || y !== n.y) {
            Object.assign(n, { x, y });
            for (const e of doc.edges) if (e.from === n.id || e.to === n.id) resetEdge(doc, e);
          }
          y += n.height + gap;
        }
      });
    }
    for (const n of doc.nodes) {
      if (!n.boundary) continue;
      const owner = regionById(doc, n.boundary.regionId);
      const box = owner && UML.regionBox(doc, owner);
      if (!box) continue;
      const peers = doc.nodes.filter(p=>p.boundary?.regionId===owner.id && p.boundary.dir===n.boundary.dir);
      const x = box.x + box.width * (peers.indexOf(n)+0.5)/peers.length - 28;
      const y = box.y + (n.boundary.dir === 'in' ? 0 : box.height) - 7;
      if (n.x === x && n.y === y && n.width === 56 && n.height === 14) continue;
      Object.assign(n, { x, y, width: 56, height: 14 });
      for (const e of doc.edges) if (e.from === n.id || e.to === n.id) resetEdge(doc, e);
    }
  }

  // Reserve the left side for control markers. Collection traffic uses top and bottom.
  function placeExpansionControls(doc) {
    for (const r of doc.regions.filter(r => r.kind === 'expansion')) {
      const box = UML.regionBox(doc, r);
      if (!box) continue;
      const shift = Math.max(0, 96 - box.x);
      if (shift && isImplicit(doc)) {
        for (const n of doc.nodes) n.x += shift;
        box.x += shift;
      }
      for (const edge of doc.edges.filter(e => e.kind === 'control')) {
        const start = nodeById(doc, edge.from), end = nodeById(doc, edge.to);
        if (start?.type === 'initial' && regionsOf(doc,edge.to).includes(r.id)) {
          start.x = box.x - 64;
          start.y = end.y - 38;
        }
        if (end && ['connector', 'activityFinal', 'flowFinal'].includes(end.type) && regionsOf(doc,edge.from).includes(r.id)) {
          end.x = box.x - 64;
          end.y = start.y + start.height + 26;
        }
      }
    }
  }

  // One row per clause for unranked actions. Leave explicit lanes and control ranks alone.
  // A nested operand moves as one unit. Its pins and members keep their IDs.
  function placeOperand(doc,id,x,y) {
    const node=nodeById(doc,id);
    const box=node ? UML.extentBox(node) : UML.regionBox(doc,regionById(doc,id));
    const members=node ? [node] : doc.nodes.filter(n=>regionsOf(doc,n.id).includes(id));
    for (const member of members) {
      member.x += x-box.x;
      member.y += y-box.y;
    }
    return box;
  }

  function placeConditionalActions(doc) {
    if (!doc.meta.dataLayout || !isImplicit(doc)) return;
    for (const r of doc.regions) {
      if (!r.conditional || doc.edges.some(e=>e.kind==='control' &&
        (r.members.includes(e.from) || r.members.includes(e.to)))) continue;
      const others = doc.nodes.filter(n=>!r.members.includes(n.id)).map(n=>UML.extentBox(n));
      const left = Math.max(0,...others.map(b=>b.x+b.width)) + 112;
      let top = HEADER_H + 104 + 36*r.conditional.clauses.length;
      for (const c of r.conditional.clauses) {
        let x = left, height = 0;
        for (const id of [...c.test,...c.body]) {
          const box = placeOperand(doc,id,x,top);
          x += box.width + 64;
          height = Math.max(height,box.height);
        }
        top += height + 48;
      }
    }
  }

  // Independent loop actions have no sequential control edges to rank them.
  // Lay them out in execution order without inventing flows in the graph.
  function placeLoopActions(doc) {
    if (!doc.meta.dataLayout || !isImplicit(doc)) return;
    for (const r of doc.regions) {
      const loop = r.loop;
      if (!loop || r.kind!=='structured' || !Array.isArray(loop.setup) ||
          !Array.isArray(loop.test) || !Array.isArray(loop.body)) continue;
      if (doc.edges.some(e=>e.kind==='control' && (r.members.includes(e.from) || r.members.includes(e.to)))) continue;
      const phases = loop.testedFirst ? [loop.setup,loop.test,loop.body] : [loop.setup,loop.body,loop.test];
      const nodes = phases.flat().map(id=>nodeById(doc,id));
      if (nodes.some(n=>!n)) {
        let x=96;
        const top=Math.max(HEADER_H,...doc.nodes.filter(n=>!regionsOf(doc,n.id).includes(r.id)).map(n=>n.y+n.height))+220;
        for (const id of phases.flat()) x+=placeOperand(doc,id,x,top).width+72;
        continue;
      }
      if (!nodes.length) continue;
      const others = doc.nodes.filter(n=>!nodes.includes(n)).map(n=>UML.extentBox(n));
      let x = Math.max(0,...others.map(b=>b.x+b.width)) + 96;
      const y = Math.max(HEADER_H+96, Math.min(...nodes.map(n=>n.y)));
      for (const n of nodes) {
        const box = UML.extentBox(n);
        n.x += x-box.x;
        n.y = y;
        x += box.width + 54;
      }
    }
  }

  function prepare(input, layoutOptions, restoreEmpty = false) {
    const { doc, warnings } = normalize(input);
    let mode;
    if (!hasLayout(doc) && doc.meta.dataLayout === 'structured' && isImplicit(doc) && doc.nodes.length) {
      // Use PrettyAD rank placement for edited graphs without a parser layout tree.
      const placed = UML.PrettyAD.layoutDiagram({
        version: 1,
        nodes: doc.nodes.map(n => ({ ...n, kind: n.type, type: n.objectType, x: undefined, y: undefined })),
        // Container endpoints are derived from their members after rank placement.
        edges: doc.edges.filter(e => !regionById(doc,e.from) && !regionById(doc,e.to))
          .map(e => ({ id: e.id, kind: e.kind, source: e.from, target: e.to })),
      });
      // Reserve the nesting depth above/below each rank before deriving boxes.
      const margins = new Map();
      for (const point of placed.nodes) {
        const depth = regionsOf(doc, point.id).filter(id=>regionById(doc,id).kind==='structured').length;
        const node = nodeById(doc, point.id);
        Object.assign(node, AL.nodeSize(node, true));
        if (depth) margins.set(point.y, Math.max(margins.get(point.y) || 0, UML.layoutMargin(node,depth).y));
      }
      for (const point of placed.nodes) {
        const n = nodeById(doc, point.id);
        n.x = point.x + 170 - n.width / 2;
        n.y = point.y + HEADER_H - n.height / 2;
        for (const [rank, margin] of margins) if (rank <= point.y) n.y += rank === point.y ? margin : 2 * margin;
      }
      placeLoopActions(doc);
      placeConditionalActions(doc);
      placeExpansionControls(doc);
      attachBoundaries(doc);
      for (const edge of doc.edges) resetEdge(doc, edge);
      placeNotes(doc, true);
    }
    if (hasLayout(doc) || (restoreEmpty && doc.nodes.length === 0)) {
      mode = 'restored';
      doc.nodes.forEach(n => {
        if (!(n.width > 0 && n.height > 0)) Object.assign(n, AL.nodeSize(n, true));
      });
      syncLanes(doc);
      doc.edges.forEach(e => {
        if (!e.sourcePort || !e.targetPort) routeEdge(doc, e);
      });
      if (plainLanes(doc)) {
        for (const n of doc.nodes) {
          const lane = laneById(doc, n.lane);
          if (n.x < lane.x || n.x + n.width > lane.x + lane.width || n.y < HEADER_H) {
            warnings.push('Node ' + n.id + ' outside ' + n.lane + ', adjusted to fit');
            constrainNode(doc, n);
            updateEdgesForNode(doc,n.id);
          }
        }
      }
      placeNotes(doc, false);
      syncLanes(doc);
    } else if (doc.nodes.some(n => Number.isFinite(n.x) && Number.isFinite(n.y))) {
      mode = 'partial';
      syncLanes(doc);
      placeMissing(doc);
      placeNotes(doc, false);
    } else {
      mode = 'auto';
      smartLayout(doc, layoutOptions);
    }
    attachBoundaries(doc);
    if (mode === 'restored') doc.meta.layoutState = doc.meta.layoutState || 'restored';
    if (doc.meta.importWarnings) { warnings.push(...doc.meta.importWarnings); delete doc.meta.importWarnings; }
    return { doc, mode, warnings };
  }

  /**
   * Smart initial placement (swimlane-aware Sugiyama) for any document.
   * Edges that start or end at a structured node are laid out through one of
   * its member nodes, then routed to the region's outline; pin edges are
   * routed to their pins; notes are put next to what they annotate.
   */
  // Rank first, then pack each intersection independently in the requested dimension order.
  function layoutPartitions(doc) {
    const view = doc.meta.partitionView;
    const structured = doc.meta.partitionLayout === 'structured';
    const rank = new Map(doc.nodes.map(n => [n.id,n.y]));
    if (structured && doc.nodes.length) {
      const placed = UML.PrettyAD.layoutDiagram({ version:1,
        nodes:doc.nodes.map(n => ({id:n.id,kind:n.type,label:n.label,pins:n.pins})),
        edges:doc.edges.map(e => ({id:e.id,source:e.from,target:e.to,kind:e.kind})),
      });
      for (const n of placed.nodes) rank.set(n.id,n.y);
    }
    for (const l of doc.lanes) l.width = Math.max(l.width, 220, minLaneWidth(doc,l.id));
    syncLanes(doc);
    const rows = new Map(view.assignments.map(a => [a.nodeId,a.row]));
    const bands = doc.meta.partitionBands = [];
    let y = UML.partitionHeader(doc) + HEADER_H;
    for (const row of view.rows.length ? view.rows : [{id:null}]) {
      const top = y, start = y + (row.id ? 48 : 24);
      let bottom = start + 65;
      const cursors = new Map();
      const list = doc.nodes.filter(n => rows.get(n.id) === row.id).sort((a,b) => rank.get(a.id)-rank.get(b.id));
      let lastRank, level = start;
      for (const n of list) {
        const lane = laneById(doc,n.lane);
        if (lastRank !== undefined && rank.get(n.id) !== lastRank) level += structured ? 96 : 84;
        lastRank = rank.get(n.id);
        const extent = UML.extentBox(n);
        n.x = lane.x + (lane.width - n.width) / 2;
        n.y = Math.max(level, cursors.get(lane.id) || start) + (n.y - extent.y);
        cursors.set(lane.id,n.y + extent.height + 42);
        bottom = Math.max(bottom,n.y + extent.height + 36);
      }
      bands.push({id:row.id,top,bottom});
      y = bottom;
    }
    for (const e of doc.edges) resetEdge(doc,e);
  }

  function smartLayout(doc, layoutOptions) {
    ensureCollections(doc);
    const nodeIds = new Set(doc.nodes.map(n => n.id));
    const member = (id, last, seen) => {
      if (nodeIds.has(id)) return id;
      const r = regionById(doc, id);
      if (!r || (seen = seen || new Set()).has(id)) return null;
      seen.add(id);
      const list = last ? r.members.slice().reverse() : r.members;
      for (const m of list) { const v = member(m, last, seen); if (v) return v; }
      return null;
    };
    const special = new Set();
    const edges = [];
    for (const e of doc.edges) {
      if (nodeIds.has(e.from) && nodeIds.has(e.to) && !e.sourcePin && !e.targetPin) { edges.push(e); continue; }
      special.add(e.id);
      const from = member(e.from, true), to = member(e.to, false);
      if (from && to) edges.push(Object.assign({}, e, { from, to }));
    }
    const opts = Object.assign({}, layoutOptions, { nodeMargin: n => UML.layoutMargin(n, regionsOf(doc, n.id).length) });
    if (doc.meta.dataLayout) {
      const margin = opts.nodeMargin;
      opts.nodeMargin = n => {
        const base = margin(n);
        return n.boundary ? { x: 160, y: 0 } : regionsOf(doc, n.id).length ? { x: 150, y: 28 } : base;
      };
      if (doc.meta.dataLayout === 'structured') {
        opts.layerGap = 74;
        opts.laneOrder = 'keep';
      }
    }
    if (doc.meta.partitionView) opts.laneOrder = 'keep';
    const laid = AL.layout({ lanes: sortedLanes(doc), nodes: doc.nodes, edges }, opts);
    const laidEdges = new Map(laid.edges.map(e => [e.id, e]));
    doc.lanes = laid.lanes;
    doc.nodes = laid.nodes;
    doc.edges = doc.edges.map(e => special.has(e.id) ? Object.assign({}, e) : (laidEdges.get(e.id) || e));
    syncLanes(doc);
    for (const id of clearRegions(doc)) for (const e of doc.edges) if (e.from === id || e.to === id) special.add(e.id);
    for (const e of doc.edges) if (special.has(e.id)) resetEdge(doc, e);
    placeLoopActions(doc);
    placeConditionalActions(doc);
    placeExpansionControls(doc);
    if (doc.meta.partitionView) layoutPartitions(doc);
    attachBoundaries(doc);
    if (doc.regions.some(r => r.kind === 'expansion' || r.loop || r.conditional)) for (const edge of doc.edges) resetEdge(doc, edge);
    placeNotes(doc, true);
    doc.meta = Object.assign({}, doc.meta, { lastAutoLayout: laid.layout, layoutState: 'auto' });
    syncLanes(doc);
    return laid.layout;
  }

  /**
   * The layered layout does not know regions, so a node that is not a member
   * can end up inside a region's rectangle (e.g. an interrupt handler placed
   * between the members). Such a node, and every non-member below it, moves
   * down under the region. Returns the ids of the moved nodes.
   */
  function clearRegions(doc) {
    const moved = new Set();
    const inter = (p, q) => p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height;
    for (let pass = 0; pass < 8; pass++) {
      let changed = false;
      for (const r of doc.regions || []) {
        const box = UML.regionBox(doc, r);
        if (!box) continue;
        const inside = new Set(doc.nodes.filter(n => regionsOf(doc, n.id).includes(r.id)).map(n => n.id));
        const intruders = doc.nodes.filter(n => !inside.has(n.id) && inter(box, UML.extentBox(n)));
        if (!intruders.length) continue;
        const shift = (from, dy, keep) => {
          for (const n of doc.nodes) if (!keep(n) && n.y >= from - 0.5) { n.y += dy; moved.add(n.id); }
          for (const e of doc.edges) for (const p of e.waypoints || []) if (p.y >= from - 0.5) p.y += dy;
        };
        // 1. sideways, when the node's lane has room next to the region
        const GAP = 24;
        const blocked = (n, x) => {
          const ext = UML.extentBox(n), dx = x - n.x;
          const me = { x: ext.x + dx - 10, y: ext.y - 10, width: ext.width + 20, height: ext.height + 20 };
          const lane = laneById(doc, n.lane);
          if (lane && !lane.implicit && (x < lane.x + 4 || x + n.width > lane.x + lane.width - 4)) return true;
          if (isImplicit(doc) && x < 4) return true;
          if (doc.nodes.some(o => o !== n && inter(me, UML.extentBox(o)))) return true;
          return (doc.regions || []).some(q => { const bb = UML.regionBox(doc, q); return bb && !regionsOf(doc, n.id).includes(q.id) && inter(me, bb); });
        };
        const rest = [];
        for (const n of intruders) {
          const ext = UML.extentBox(n);
          const left = box.x - GAP - (ext.x + ext.width - n.x), right = box.x + box.width + GAP + (n.x - ext.x);
          const cx = n.x + n.width / 2, bc = box.x + box.width / 2;
          const order = cx < bc ? [left, right] : [right, left];
          const x = order.find(v => !blocked(n, v));
          if (x === undefined) { rest.push(n); continue; }
          n.x = x; moved.add(n.id);
        }
        // 2. otherwise the node and everything below it move under the region
        if (rest.length) {
          const top = Math.min(...rest.map(n => n.y));
          shift(top, box.y + box.height + AL.DEFAULTS.layerGap / 2 - top, n => inside.has(n.id));
        }
        changed = true;
      }
      if (!changed) break;
    }
    return moved;
  }

  /** Applies the smart layout to an existing document (keeps ids and extra fields). */
  function autoLayout(doc, layoutOptions) { if (doc.meta.partitionView) doc.meta.partitionLayout = 'smart'; if (doc.meta.dataLayout) doc.meta.dataLayout = 'smart'; return smartLayout(doc, layoutOptions); }

  /** Puts notes without a position (or all notes, with `all`) next to what they annotate. */
  function placeNotes(doc, all) {
    const placed = all ? [] : (doc.notes || []).filter(q => Number.isFinite(q.x) && Number.isFinite(q.y));
    for (const q of doc.notes || []) {
      if (!(q.width > 0 && q.height > 0)) Object.assign(q, UML.noteSize(q.text));
      if (!all && Number.isFinite(q.x) && Number.isFinite(q.y)) continue;
      const target = q.attachTo ? shapeById(doc, q.attachTo) : null;
      if (target) {
        const box = target.type === 'region' ? target : UML.extentBox(target);
        q.x = box.x + box.width + 36; q.y = Math.max(HEADER_H + 6, box.y - q.height - 8);
      } else {
        q.x = contentRight(doc) + 30; q.y = HEADER_H + 20;
      }
      // Multiple comments may share one owner. Leave manually positioned notes alone.
      for (const other of placed.slice().sort((a, b) => a.y - b.y)) {
        if (q.x < other.x + other.width + 12 && q.x + q.width + 12 > other.x &&
            q.y < other.y + other.height + 12 && q.y + q.height + 12 > other.y)
          q.y = other.y + other.height + 12;
      }
      placed.push(q);
    }
  }

  /**
   * Canonical JSON object that is written to disk / localStorage.
   * Values are stored losslessly so that a reload reproduces the layout exactly.
   */
  function serialize(doc) {
    syncLanes(doc);
    return clone({
      format: FORMAT,
      version: VERSION,
      meta: Object.assign({}, doc.meta, { savedAt: new Date().toISOString() }),
      lanes: sortedLanes(doc),
      nodes: doc.nodes,
      edges: doc.edges.map(e => ({
        ...e, waypoints: e.waypoints || [], manual: !!e.manual,
        ...(doc.meta.commonGuards && e.label && { guard: e.loopBounds ? e.label : e.label.replace(/^\[(.*)\]$/s, '$1') }),
      })),
      regions: doc.regions || [],
      notes: doc.notes || [],
      ...(doc.hierarchies && doc.hierarchies.length ? { hierarchies: doc.hierarchies } : {}),
    });
  }

  // ======================================================= editing ops ----
  function obstaclesForEdge(doc, edge) {
    // Region members are inside an endpoint, so the edge may pass through them.
    const endpointRegions = [edge.from, edge.to].filter(id => regionById(doc, id));
    if (!endpointRegions.length) return doc.nodes;
    return doc.nodes.filter(n => !regionsOf(doc, n.id).some(id => endpointRegions.includes(id)));
  }
  /** Automatic (obstacle-avoiding) route for one edge. */
  function routeEdge(doc, edge, neighbours) {
    const s = shapeById(doc, edge.from), t = shapeById(doc, edge.to);
    if (!s || !t) return edge;
    const opts = { selfLoop: edge.from === edge.to, sourcePort: edge.sourcePort, targetPort: edge.targetPort };
    opts.checkGeometry = !edge.sourcePin && !edge.targetPin && !doc.meta.dataLayout &&
      !regionById(doc,edge.from) && !regionById(doc,edge.to);
    // A newly drawn arrow or a pair moved together can otherwise land
    // exactly on top of its sibling. Score alternatives against its route.
    if (!neighbours && opts.checkGeometry && plainLanes(doc)) {
      const parallel = doc.edges.filter(other => other.id !== edge.id &&
        other.from === edge.from && other.to === edge.to && other.sourcePort && other.targetPort);
      if (parallel.length) neighbours = parallel.map(other => ({ path: edgePoints(doc, other), incident: true }));
    }
    opts.neighbours = neighbours;
    opts.width = doc.lanes.reduce((sum, l) => sum + l.width, 0);
    const sp = edge.sourcePin ? UML.pinPort(s, edge.sourcePin) : null;
    const tp = edge.targetPin ? UML.pinPort(t, edge.targetPin) : null;
    if (sp || tp) {
      const [a, b] = AL.choosePorts(s, t, edge.sourcePort, edge.targetPort);
      opts.ports = [sp || a, tp || b];
      opts.selfLoop = false;
    }
    if (edge.kind === 'control' && doc.meta.dataLayout) {
      const body = id => doc.regions.some(r => r.kind === 'expansion' && r.members.includes(id));
      if (s.type === 'initial' && body(t.id)) opts.ports = [{side:'bottom', ratio:0.5}, {side:'left', ratio:0.3}];
      if (body(s.id) && ['connector','activityFinal','flowFinal'].includes(t.type))
        opts.ports = [{side:'left', ratio:0.7}, {side:'top', ratio:0.5}];
    }
    if (doc.meta.dataLayout && t.type === 'centralBuffer' && edge.kind === 'object') {
      const incoming = doc.edges.filter(e => e.kind === 'object' && e.to === t.id)
        .sort((a, b) => shapeById(doc, a.from).x - shapeById(doc, b.from).x);
      if (incoming.length > 1) {
        const [start, end] = opts.ports || AL.choosePorts(s, t);
        opts.ports = [start, { ...end, side: 'top', ratio: (incoming.indexOf(edge) + 1) / (incoming.length + 1) }];
      }
    }
    const obstacles = obstaclesForEdge(doc, edge);
    // Include other pins' labels in the routing obstacles for converging producer flows.
    const shapes = doc.meta.dataLayout && t.type === 'centralBuffer'
      ? obstacles.map(n => n === s || n === t ? n : UML.extentBox(n)) : obstacles;
    const r = AL.routeEdge(s, t, shapes, opts);
    edge.sourcePort = r.sourcePort; edge.targetPort = r.targetPort; edge.waypoints = r.waypoints;
    return edge;
  }

  /**
   * Keeps connected edges consistent after a node moved.
   *  - automatic edges are re-routed around obstacles
   *  - manual edges (user-edited) keep their waypoints; only the waypoint next
   *    to the moved end follows, so the user's path is preserved.
   */
  function updateEdgesForNode(doc, nodeId, preview = false) {
    const ends = new Set([nodeId].concat(regionsOf(doc, nodeId)));
    const connected = doc.edges.filter(e => ends.has(e.from) || ends.has(e.to));
    const crowded = !preview && connected.length > 2 && plainLanes(doc);
    for (const e of connected) {
      if (!e.manual || !e.waypoints || !e.waypoints.length) {
        routeEdge(doc, e, crowded ? nearbyPaths(doc,e) : undefined);
        continue;
      }
      const s = shapeById(doc, e.from), t = shapeById(doc, e.to);
      if (!s || !t) continue;
      const [sp, tp] = edgePorts(doc, e, s, t);
      const wps = e.waypoints;
      if (ends.has(e.from)) {
        const a = AL.portPoint(s, sp);
        const side = (sp || {}).side || 'bottom';
        if (side === 'left' || side === 'right') wps[0].y = a.y; else wps[0].x = a.x;
      }
      if (ends.has(e.to)) {
        const b = AL.portPoint(t, tp);
        const side = (tp || {}).side || 'top';
        const last = wps[wps.length - 1];
        if (side === 'left' || side === 'right') last.y = b.y; else last.x = b.x;
      }
      if (!preview && plainLanes(doc)) repairManual(doc, e);
    }
  }

  const pathHitsBox = AL.pathHitsBox;
  const portAxis = port => ['left', 'right'].includes(port.side) ? 'x' : 'y';
  const portSign = port => ['top', 'left'].includes(port.side) ? -1 : 1;

  // Preserve every usable interior bend. Repair one end at a time, or
  // constrain the common track when both stubs meet the same segment.
  function repairManual(doc, edge) {
    if (!edge.manual || edge.sourcePin || edge.targetPin) return true;
    const s = nodeById(doc, edge.from), t = nodeById(doc, edge.to);
    const { sourcePort: sp, targetPort: tp } = edge;
    if (!s || !t || !sp || !tp) return true;
    const pts = edgePoints(doc,edge);
    if (pts.length < 2) return false;
    const valid = p => AL.validTerminals(p,s,t,sp,tp);
    if (valid(pts)) return true;
    const a = pts[0], b = pts.at(-1), axis = portAxis(sp);
    const accept = p => {
      const clean = AL.simplifyPoints(p);
      if (!valid(clean)) return false;
      edge.waypoints = clean.slice(1,-1);
      return true;
    };
    if (pts.length <= 4 && axis === portAxis(tp) && portSign(sp) !== portSign(tp)) {
      const gap = (b[axis] - a[axis]) * portSign(sp);
      if (gap >= 32) {
        const stub = Math.min(16, gap / 2);
        const distance = Math.max(stub, Math.min(gap - stub, (pts[1][axis] - a[axis]) * portSign(sp)));
        const track = a[axis] + distance * portSign(sp);
        if (accept([a,{...a,[axis]:track},{...b,[axis]:track},b])) return true;
      }
      // Stagger the two stubs when the boxes are side by side and there
      // is no room for a single shared track between their facing ports.
      const key = axis === 'x' ? 'y' : 'x', size = key === 'x' ? 'width' : 'height';
      const [first,last] = s[key] < t[key] ? [s,t] : [t,s];
      const end = first[key] + first[size];
      if (end < last[key]) {
        const mid = (end + last[key]) / 2;
        const u = {...a,[axis]:a[axis] + portSign(sp)*16};
        const v = {...b,[axis]:b[axis] + portSign(tp)*16};
        if (accept([a,u,{...u,[key]:mid},{...v,[key]:mid},v,b])) return true;
      }
      if (gap >= 2 && gap < 32) {
        const mid = (a[axis]+b[axis])/2;
        if (accept([a,{...a,[axis]:mid},{...b,[axis]:mid},b])) return true;
      }
    }
    for (const reverse of [false,true]) {
      const path = reverse ? pts.slice().reverse() : pts;
      const port = reverse ? tp : sp, key = portAxis(port);
      const start = path[0], stub = {...start,[key]:start[key]+portSign(port)*16};
      for (let i = 1; i < path.length; i++) {
        const p = path[i];
        for (const turn of [{x:stub.x,y:p.y},{x:p.x,y:stub.y}]) {
          const joined = [start,stub,turn,...path.slice(i)];
          if (accept(reverse ? joined.reverse() : joined)) return true;
        }
      }
    }
    return false;
  }

  function nearbyPaths(doc, edge) {
    return doc.edges.filter(e => e !== edge).map(e => ({
      path: edgePoints(doc,e),
      incident: e.from === edge.from || e.from === edge.to || e.to === edge.from || e.to === edge.to,
    }));
  }

  /** Reroute newly obstructed automatic edges using document coordinates at drag completion. */
  function rerouteObstructedEdges(doc, previousNodes) {
    const previousById = new Map(previousNodes.map(node => [node.id, node]));
    const moved = doc.nodes.flatMap(node => {
      const before = previousById.get(node.id);
      if (!before || (before.x === node.x && before.y === node.y &&
          before.width === node.width && before.height === node.height)) return [];
      return [{ node, before, endpoints: new Set([node.id, ...regionsOf(doc, node.id)]) }];
    });
    if (!moved.length) return;

    for (const edge of doc.edges) {
      if (edge.manual) continue;
      const oldPath = edgePoints(doc, edge);
      const blockers = moved.filter(({ node, before, endpoints }) =>
        !endpoints.has(edge.from) && !endpoints.has(edge.to) &&
        pathHitsBox(oldPath, node) && !pathHitsBox(oldPath, before));
      if (!blockers.length) continue;

      const trial = routeEdge(doc, { ...edge }, nearbyPaths(doc,edge));
      const newPath = edgePoints(doc, trial);
      const source = nodeById(doc, edge.from), target = nodeById(doc, edge.to);
      const covers = (box, n) => box.x <= n.x && box.y <= n.y &&
        box.x + box.width >= n.x + n.width && box.y + box.height >= n.y + n.height;
      // A face coinciding with the enclosing box is not an exposed port.
      if (source && target && blockers.some(({node}) => covers(node,source) && covers(node,target))) continue;
      if (source && target && !AL.validTerminals(newPath,source,target,trial.sourcePort,trial.targetPort)) continue;
      // The router can return a fallback. Keep the original if the detour
      // still hits a new blocker or would introduce another intersection.
      if (blockers.some(({ node }) => pathHitsBox(newPath, node))) continue;
      if (obstaclesForEdge(doc, edge).some(node => node.id !== edge.from && node.id !== edge.to &&
          pathHitsBox(newPath, node) && !pathHitsBox(oldPath, node))) continue;
      edge.sourcePort = trial.sourcePort;
      edge.targetPort = trial.targetPort;
      edge.waypoints = trial.waypoints;
    }
  }

  /** Moves a node (top-left = x,y). The lane is derived from the node centre. */
  function moveNode(doc, id, x, y, opts) {
    const n = nodeById(doc, id);
    if (!n) return null;
    n.x = Math.round(x); n.y = Math.round(Math.max(HEADER_H + 4, y));
    if (doc.meta.partitionView) {
      const row = doc.meta.partitionView.assignments.find(a => a.nodeId === id)?.row;
      const band = doc.meta.partitionBands?.find(b => b.id === row);
      if (band) n.y = Math.max(band.top + (row ? 34 : 8),Math.min(n.y,band.bottom-n.height-8));
    }
    if (isImplicit(doc)) n.x = Math.max(4, n.x);
    const lane = isImplicit(doc) ? doc.lanes[0] : laneAtX(doc, n.x + n.width / 2);
    if (lane) {
      n.lane = lane.id;
      if (!(opts && opts.free) && !lane.implicit) {
        // keep the node inside its lane
        const lo = lane.x + 4, hi = lane.x + lane.width - 4 - n.width;
        n.x = hi < lo ? lane.x + (lane.width - n.width) / 2 : Math.min(Math.max(n.x, lo), hi);
      }
    }
    updateEdgesForNode(doc, id, opts?.preview);
    return n;
  }

  /** Piecewise translation of x when lanes move: every x follows its lane. */
  function makeLaneMap(oldLanes, newLanes) {
    const newById = new Map(newLanes.map(l => [l.id, l]));
    const sorted = oldLanes.slice().sort((a, b) => a.x - b.x);
    return x => {
      let lane = sorted.find(l => x >= l.x && x < l.x + l.width);
      if (!lane) lane = x < sorted[0].x ? sorted[0] : sorted[sorted.length - 1];
      const nl = newById.get(lane.id);
      return nl ? x - lane.x + nl.x : x;
    };
  }
  function applyLaneMap(doc, before) {
    const map = makeLaneMap(before, doc.lanes);
    for (const n of doc.nodes) {
      const cx = n.x + n.width / 2;
      n.x += map(cx) - cx;
    }
    for (const e of doc.edges) for (const p of e.waypoints || []) p.x = map(p.x);
    for (const q of doc.notes || []) {
      if (!Number.isFinite(q.x)) continue;
      const cx = q.x + q.width / 2;
      q.x += map(cx) - cx;
    }
  }

  /** Reorders lanes; nodes and edge waypoints move together with their lane. */
  function reorderLanes(doc, orderedIds) {
    syncLanes(doc);
    const before = doc.lanes.map(l => ({ id: l.id, x: l.x, width: l.width }));
    const pos = new Map(orderedIds.map((id, i) => [id, i]));
    doc.lanes.forEach(l => { l.order = pos.has(l.id) ? pos.get(l.id) : 1e6 + l.order; });
    syncLanes(doc);
    applyLaneMap(doc, before);
    doc.edges.forEach(e => { if (e.from === e.to && !e.manual) routeEdge(doc, e); });
    if (plainLanes(doc)) repairLaneRoutes(doc);
  }
  function moveLane(doc, id, delta) {
    const ids = sortedLanes(doc).map(l => l.id);
    const i = ids.indexOf(id), j = i + delta;
    if (i < 0 || j < 0 || j >= ids.length) return false;
    ids.splice(i, 1); ids.splice(j, 0, id);
    reorderLanes(doc, ids);
    return true;
  }

  function plainLanes(doc) {
    return !isImplicit(doc) && !doc.meta.partitionView && !doc.meta.dataLayout &&
      !doc.regions?.length && !doc.nodes.some(n => n.pins?.length || n.boundary);
  }
  const overlapY = (a,b) => a.y < b.y + b.height && b.y < a.y + a.height;
  const overlapX = (a,b) => a.x < b.x + b.width && b.x < a.x + a.width;

  // The longest chain of concurrent boxes in left-to-right order determines
  // how far each box must stay from the right edge when compressing a lane.
  function lanePacking(doc, id) {
    const nodes = doc.nodes.filter(n => n.lane === id).sort((a,b) => b.x - a.x);
    const space = new Map();
    for (const n of nodes) {
      let right = 8;
      for (const [other, need] of space) if (overlapY(n,other)) right = Math.max(right, need + 8);
      space.set(n, right + n.width);
    }
    return space;
  }
  function minLaneWidth(doc, id) {
    const lane = laneById(doc,id);
    const caption = lane?.allocation ? lane.name + '  «allocate» ' + lane.target : lane?.name || '';
    let w = doc.meta.partitionView ? Math.min(440,Math.max(165,Math.ceil(AL.textWidth(caption) * 1.15 + 62))) : MIN_LANE_W;
    for (const n of doc.nodes) if (n.lane === id) w = Math.max(w, n.width + 16);
    if (plainLanes(doc)) for (const need of lanePacking(doc,id).values()) w = Math.max(w, need + 8);
    return Math.ceil(w);
  }

  // Reuse the mapped bends unless the new lane geometry invalidates them.
  function repairLaneRoutes(doc) {
    let safe = true;
    for (const edge of doc.edges) {
      const s = nodeById(doc,edge.from), t = nodeById(doc,edge.to);
      if (!s || !t) continue;
      const clear = () => {
        const p = edgePoints(doc,edge);
        return AL.validTerminals(p,s,t,edge.sourcePort,edge.targetPort) &&
          !doc.nodes.some(n => n !== s && n !== t && pathHitsBox(p,n));
      };
      if (clear()) continue;
      if (edge.manual) repairManual(doc,edge);
      else routeEdge(doc,edge);
      if (!clear()) safe = false;
    }
    return safe;
  }
  /** Changes the width of a lane; lanes to the right shift, nodes stay inside. */
  function resizeLane(doc, id, width) {
    syncLanes(doc);
    const lane = laneById(doc, id);
    if (!lane) return;
    width = Math.max(minLaneWidth(doc, id), Math.round(width));
    if (!Number.isFinite(width) || width === lane.width) return;
    const simple = plainLanes(doc);
    const saved = simple ? clone(doc) : null;
    const right = lane.x + lane.width;
    lane.width = width;
    syncLanes(doc);
    // lanes to the right translate; points inside the lane are kept, but clamped
    const delta = lane.x + width - right;
    for (const n of doc.nodes) {
      const cx = n.x + n.width / 2;
      if (n.lane !== id && cx >= right) n.x += delta;
      else if (!simple && n.lane === id && n.x + n.width > lane.x + width - 4) {
        n.x = lane.x + width - 4 - n.width;
        updateEdgesForNode(doc, n.id);
      }
    }
    for (const e of doc.edges) for (const p of e.waypoints || []) {
      if (p.x >= right) p.x += delta;
      else if (p.x > lane.x + width && p.x < right) p.x = lane.x + width - 2;
    }
    for (const q of doc.notes || []) if (q.x + q.width / 2 >= right) q.x += delta;
    if (!simple) return;
    const placed = [];
    for (const [n, need] of [...lanePacking(doc,id)].reverse()) {
      let lo = lane.x + 4;
      for (const p of placed) if (overlapY(p,n)) lo = Math.max(lo,p.x + p.width + 8);
      const x = Math.max(lo, Math.min(n.x, lane.x + width - need));
      if (n.x !== x) {
        n.x = x;
        updateEdgesForNode(doc,n.id);
      }
      placed.push(n);
    }
    if (!repairLaneRoutes(doc)) {
      // Do not commit a compression that destroys a manually reserved channel.
      for (const key of ['lanes','nodes','edges','notes']) {
        doc[key]?.forEach((item,i) => Object.assign(item,saved[key][i]));
      }
      return false;
    }
    syncLanes(doc);
    return true;
  }

  let seq = 0;
  function uniqueId(prefix, taken) {
    let id;
    do { id = prefix + (++seq).toString(36) + Math.floor(Math.random() * 1296).toString(36); } while (taken.has(id));
    return id;
  }

  function allIds(doc) {
    return new Set([].concat(doc.nodes.map(n => n.id), doc.edges.map(e => e.id), (doc.regions || []).map(r => r.id),
      (doc.notes || []).map(q => q.id), doc.lanes.map(l => l.id)));
  }
  function addLane(doc, name) {
    syncLanes(doc);
    const id = uniqueId('L', allIds(doc));
    if (isImplicit(doc)) {
      // the first explicit lane: the implicit lane becomes a visible lane
      const l = doc.lanes[0];
      l.implicit = false; l.name = name || 'Lane 1';
      return l;
    }
    doc.lanes.push({ id, name: name || 'New lane', order: doc.lanes.length, width: AL.DEFAULTS.minLaneWidth });
    syncLanes(doc);
    return laneById(doc, id);
  }
  /** Removes nodes and everything that depends on them (edges, empty regions, note anchors). */
  function removeNodes(doc, ids) {
    const removed = new Set(ids);
    doc.nodes = doc.nodes.filter(n => !removed.has(n.id));
    let changed = true;
    while (changed) {
      changed = false;
      for (const r of doc.regions || []) r.members = r.members.filter(m => !removed.has(m));
      for (const r of doc.regions || []) if (!r.members.length && !removed.has(r.id)) { removed.add(r.id); changed = true; }
      doc.regions = (doc.regions || []).filter(r => !removed.has(r.id));
    }
    doc.edges = doc.edges.filter(e => !removed.has(e.from) && !removed.has(e.to));
    for (const q of doc.notes || []) if (removed.has(q.attachTo)) delete q.attachTo;
  }
  function deleteLane(doc, id) {
    removeNodes(doc, doc.nodes.filter(n => n.lane === id).map(n => n.id));
    syncLanes(doc);
    const before = doc.lanes.map(l => ({ id: l.id, x: l.x, width: l.width }));
    doc.lanes = doc.lanes.filter(l => l.id !== id);
    syncLanes(doc);
    applyLaneMap(doc, before);
  }

  function addNode(doc, props) {
    const id = props.id || uniqueId('N', allIds(doc));
    const node = Object.assign({ id, label: 'New activity', type: 'action' }, props, { id });
    node.type = AL.normType(node.type);
    Object.assign(node, AL.nodeSize(node, true));
    const cx = Number.isFinite(props.cx) ? props.cx : props.x + node.width / 2;
    const cy = Number.isFinite(props.cy) ? props.cy : props.y + node.height / 2;
    delete node.cx; delete node.cy;
    node.x = cx - node.width / 2; node.y = cy - node.height / 2;
    doc.nodes.push(node);
    moveNode(doc, id, node.x, node.y);
    if (plainLanes(doc)) {
      constrainNode(doc,node);
      // No previous footprint. Treat the insertion as arriving from outside.
      rerouteObstructedEdges(doc,[{ ...node, x:-node.width-1, y:-node.height-1 }]);
      syncLanes(doc);
    }
    return node;
  }
  function constrainNode(doc, n) {
    if (!plainLanes(doc)) return false;
    const lane = laneById(doc,n.lane);
    if (!lane) return false;
    const old = [n.x,n.y,lane.width];
    if (n.width + 8 > lane.width) resizeLane(doc,lane.id,n.width + 16);
    n.x = Math.max(lane.x + 4, Math.min(n.x,lane.x + lane.width - n.width - 4));
    n.y = Math.max(HEADER_H + 4,n.y);
    const conflicts = doc.nodes.filter(p => p !== n && overlapX(n,p));
    if (conflicts.some(p => overlapY(n,p))) {
      const choices = conflicts.flatMap(p => [p.y - n.height - 12, p.y + p.height + 12])
        .filter(y => y >= HEADER_H + 4 && !conflicts.some(p => overlapY({...n,y},p)));
      n.y = choices.sort((a,b) => Math.abs(a-n.y) - Math.abs(b-n.y))[0];
    }
    return n.x !== old[0] || n.y !== old[1] || lane.width !== old[2];
  }

  function updateNode(doc, id, props, preview = false) {
    const n = nodeById(doc, id);
    if (!n) return null;
    const before = Object.assign({}, n);
    const cx = n.x + n.width / 2, cy = n.y + n.height / 2;
    Object.assign(n, props);
    if ('type' in props) n.type = AL.normType(n.type);
    if (['label', 'type', 'objectType', 'state', 'keyword', 'orientation', 'invocation', 'specialAction'].some(k => k in props)) {
      Object.assign(n, AL.nodeSize(n, true));
      n.x = cx - n.width / 2; n.y = cy - n.height / 2;
    }
    if ('lane' in props) {
      const lane = laneById(doc, props.lane);
      if (lane) n.x = lane.x + (lane.width - n.width) / 2;
    }
    if (!preview && ['width','height','type','label','lane','orientation'].some(k => k in props)) constrainNode(doc,n);
    updateEdgesForNode(doc, id, preview);
    if (!preview && plainLanes(doc)) {
      rerouteObstructedEdges(doc,[before]);
      syncLanes(doc);
    }
    shareInteraction(doc, id, before);
    return n;
  }
  /*
   * Task 4 (shared interaction model, src/shared/interaction): nodes that reference the same
   * interaction share its definition. The Stage 2 app installs globalThis.UMLInteraction before
   * loading these scripts; without it (Node tests, standalone use) nothing changes.
   */
  let sharing = false;
  function shareInteraction(doc, id, before) {
    const shared = typeof globalThis !== 'undefined' ? globalThis.UMLInteraction : null;
    if (sharing || !shared || typeof shared.shareActivityNodeEdit !== 'function') return;
    sharing = true;
    try { shared.shareActivityNodeEdit(doc, id, before, (nodeId, props) => updateNode(doc, nodeId, props)); }
    finally { sharing = false; }
  }
  /** updateNode without sharing the edit with nodes of the same interaction. */
  function updateNodeOnly(doc, id, props) {
    const was = sharing;
    sharing = true;
    try { return updateNode(doc, id, props); } finally { sharing = was; }
  }
  function deleteNode(doc, id) { removeNodes(doc, [id]); }
  function addEdge(doc, from, to, props) {
    const id = (props && props.id) || uniqueId('E', allIds(doc));
    const edge = Object.assign({ id, from, to, kind: 'control', waypoints: [], manual: false }, props || {}, { id });
    doc.edges.push(edge);
    routeEdge(doc, edge);
    // Separate a new branch from a busy trunk without moving existing
    // arrows or trading the overlap for more crossings, turns or length.
    if (!edge.manual && !edge.sourcePin && !edge.targetPin && plainLanes(doc) &&
        nodeById(doc, from) && nodeById(doc, to) &&
        doc.edges.some(e => e !== edge && (e.from === from || e.to === to))) {
      const neighbours = nearbyPaths(doc, edge);
      const lines = neighbours.map(n => n.path);
      const before = AL.measurePath(edgePoints(doc, edge), lines);
      if (before.shared > 4) {
        const trial = routeEdge(doc, { ...edge, sourcePort: null, targetPort: null }, neighbours);
        const path = edgePoints(doc, trial);
        const after = AL.measurePath(path, lines);
        if (after.shared < before.shared && after.crossings <= before.crossings &&
            after.bends <= before.bends && after.length <= before.length &&
            AL.validTerminals(path, nodeById(doc, from), nodeById(doc, to), trial.sourcePort, trial.targetPort) &&
            !doc.nodes.some(n => n.id !== from && n.id !== to && pathHitsBox(path, n))) {
          Object.assign(edge, trial);
        }
      }
    }
    return edge;
  }
  function deleteEdge(doc, id) { doc.edges = doc.edges.filter(e => e.id !== id); }

  /**
   * Places nodes that have no coordinates (e.g. added by another tool) next to
   * their already placed neighbours without touching the existing layout.
   */
  function placeMissing(doc) {
    syncLanes(doc);
    const missing = doc.nodes.filter(n => !(Number.isFinite(n.x) && Number.isFinite(n.y)));
    for (const n of missing) {
      Object.assign(n, AL.nodeSize(n, true));
      const lane = laneById(doc, n.lane) || sortedLanes(doc)[0];
      const placedPred = doc.edges.map(e => e.to === n.id ? nodeById(doc, e.from) : null)
        .find(p => p && Number.isFinite(p.x) && Number.isFinite(p.y));
      let y = placedPred ? placedPred.y + placedPred.height + 50 : HEADER_H + 30;
      const x = lane.x + (lane.width - n.width) / 2;
      const placed = doc.nodes.filter(o => o !== n && Number.isFinite(o.x) && Number.isFinite(o.y));
      const hit = yy => placed.some(o => x < o.x + o.width + 10 && o.x < x + n.width + 10 && yy < o.y + o.height + 16 && o.y < yy + n.height + 16);
      let guard = 0;
      while (hit(y) && guard++ < 500) y += 20;
      n.x = x; n.y = y;
    }
    doc.edges.forEach(e => { if (!e.sourcePort || !e.targetPort || missing.some(n => n.id === e.from || n.id === e.to)) routeEdge(doc, e); });
    syncLanes(doc);
    return missing.length;
  }

  // ======================================================== edge editing --
  /**
   * Prepares an edge for dragging segment `index` of its polyline.
   * If the segment touches a port, a short stub is inserted so the port stays
   * attached while the segment moves. Returns {pts, a, b, axis}.
   */
  function beginSegmentDrag(doc, edge, index) {
    const pts = edgePoints(doc, edge).map(p => ({ x: p.x, y: p.y }));
    if (index < 0 || index >= pts.length - 1) return null;
    const horizontal = Math.abs(pts[index].y - pts[index + 1].y) < 0.5;
    const axis = horizontal ? 'y' : 'x';
    // A terminal segment can be exactly the router's 16-unit margin.
    // Reserving its entire length would collapse the dragged leg on simplify.
    const length = Math.abs(horizontal ? pts[index + 1].x - pts[index].x : pts[index + 1].y - pts[index].y);
    const ends = pts.length === 2 ? 2 : 1;
    const STUB = length <= 16 * ends ? length / (ends + 1) : 16;
    const NRM = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] };
    let a = index, b = index + 1;
    if (b === pts.length - 1) {
      // segment ends at the target port: insert [moving, stub] before the port
      const T = pts[pts.length - 1], nrm = NRM[(edge.targetPort || {}).side || 'top'];
      const st = { x: T.x + nrm[0] * STUB, y: T.y + nrm[1] * STUB };
      const m = horizontal ? { x: st.x, y: pts[a].y } : { x: pts[a].x, y: st.y };
      pts.splice(pts.length - 1, 0, m, st);
      b = a + 1;
    }
    if (a === 0) {
      // segment starts at the source port: insert [stub, moving] after the port
      const S = pts[0], nrm = NRM[(edge.sourcePort || {}).side || 'bottom'];
      const st = { x: S.x + nrm[0] * STUB, y: S.y + nrm[1] * STUB };
      const m = horizontal ? { x: st.x, y: pts[1].y } : { x: pts[1].x, y: st.y };
      pts.splice(1, 0, st, m);
      a = 2; b += 2;
    }
    return { pts, a, b, axis, origin: pts[a][axis] };
  }
  function dragSegment(edge, drag, value) {
    drag.pts[drag.a][drag.axis] = value;
    drag.pts[drag.b][drag.axis] = value;
    edge.waypoints = drag.pts.slice(1, -1).map(p => ({ x: p.x, y: p.y }));
    edge.manual = true;
  }
  function endSegmentDrag(edge, drag) {
    const pts = AL.simplifyPoints(drag.pts);
    edge.waypoints = pts.slice(1, -1);
    edge.manual = true;
  }
  function resetEdge(doc, edge) {
    edge.manual = false;
    edge.waypoints = [];
    delete edge.sourcePort; delete edge.targetPort;
    routeEdge(doc, edge);
  }

  // ========================================================= pins --------
  /** Replaces the pins of a node; edges that used a removed pin fall back to the outline. */
  function setPins(doc, nodeId, pins) {
    const n = nodeById(doc, nodeId);
    if (!n) return;
    const taken = new Set();
    n.pins = (pins || []).map((p, i) => {
      const pin = UML.cleanPin(Object.assign({}, p, { id: p.id || `${nodeId}.${p.dir === 'out' ? 'out' : 'in'}.${p.name || i + 1}` }), i);
      while (taken.has(pin.id)) pin.id += '_';
      taken.add(pin.id);
      return pin;
    });
    if (!n.pins.length) delete n.pins;
    const ids = new Set((n.pins || []).map(p => p.id));
    for (const e of doc.edges) {
      if (e.from === nodeId && e.sourcePin && !ids.has(e.sourcePin)) delete e.sourcePin;
      if (e.to === nodeId && e.targetPin && !ids.has(e.targetPin)) delete e.targetPin;
    }
    updateEdgesForNode(doc, nodeId);
  }

  // ===================================================== regions --------
  function addRegion(doc, props) {
    ensureCollections(doc);
    const r = Object.assign({ kind: 'interruptible', members: [] }, props || {});
    r.id = r.id || uniqueId('R', allIds(doc));
    r.kind = REGION_KINDS.includes(r.kind) ? r.kind : 'interruptible';
    if (r.kind === 'structured' && r.label == null) r.label = '«structured»';
    doc.regions.push(r);
    for (const m of r.members) updateEdgesForNode(doc, m);
    return r;
  }
  function updateRegion(doc, id, props) {
    const r = regionById(doc, id);
    if (!r) return null;
    Object.assign(r, props);
    if (!REGION_KINDS.includes(r.kind)) r.kind = 'interruptible';
    if (!r.label) delete r.label;
    for (const e of doc.edges) if (e.from === id || e.to === id) routeEdge(doc, e);
    return r;
  }
  /** Puts a node into a region (or takes it out with regionId = null). */
  function setNodeRegion(doc, nodeId, regionId) {
    for (const r of doc.regions || []) r.members = r.members.filter(m => m !== nodeId);
    const r = regionId && regionById(doc, regionId);
    if (r) r.members.push(nodeId);
    const empty = (doc.regions || []).filter(x => !x.members.length).map(x => x.id);
    if (empty.length) removeNodes(doc, empty);
    updateEdgesForNode(doc, nodeId);
    for (const e of doc.edges) if (regionById(doc, e.from) || regionById(doc, e.to)) routeEdge(doc, e);
  }
  function deleteRegion(doc, id) {
    // the members stay; edges that used the region as a structured node are removed
    doc.edges = doc.edges.filter(e => e.from !== id && e.to !== id);
    doc.regions = (doc.regions || []).filter(r => r.id !== id);
    for (const r of doc.regions) r.members = r.members.filter(m => m !== id);
    for (const q of doc.notes || []) if (q.attachTo === id) delete q.attachTo;
  }

  // ======================================================= notes ---------
  function addNote(doc, props) {
    ensureCollections(doc);
    const q = Object.assign({ text: 'Note' }, props || {});
    q.id = q.id || uniqueId('Q', allIds(doc));
    Object.assign(q, UML.noteSize(q.text));
    if (!Number.isFinite(q.x) || !Number.isFinite(q.y)) { delete q.x; delete q.y; doc.notes.push(q); placeNotes(doc, false); }
    else doc.notes.push(q);
    return q;
  }
  function moveNote(doc, id, x, y) {
    const q = noteById(doc, id);
    if (!q) return null;
    q.x = Math.round(isImplicit(doc) ? Math.max(4, x) : x); q.y = Math.round(Math.max(HEADER_H + 4, y));
    return q;
  }
  function updateNote(doc, id, props) {
    const q = noteById(doc, id);
    if (!q) return null;
    Object.assign(q, props);
    if (!q.attachTo) delete q.attachTo;
    if ('text' in props) Object.assign(q, UML.noteSize(q.text));
    return q;
  }
  function deleteNote(doc, id) { doc.notes = (doc.notes || []).filter(q => q.id !== id); }

  return {
    expansionBindings, bindExpansion,
    adjacentFork, validateCombined, combinedView,
    attachBoundaries, FORMAT, VERSION, EDGE_KINDS, REGION_KINDS, normalize, isImplicit, shapeById, regionById, noteById, regionsOf, toDrawing, handlerView,
    smartLayout, placeNotes, setPins, addRegion, updateRegion, setNodeRegion, deleteRegion, removeNodes,
    addNote, moveNote, updateNote, deleteNote, contentRight, hasLayout, prepare, autoLayout, serialize, syncLanes, sortedLanes,
    contentHeight, laneById, nodeById, laneAtX, edgePoints, routeEdge, updateEdgesForNode, rerouteObstructedEdges,
    moveNode, constrainNode, plainLanes, reorderLanes, moveLane, resizeLane, minLaneWidth, addLane, deleteLane,
    addNode, updateNode, updateNodeOnly, deleteNode, addEdge, deleteEdge, placeMissing,
    beginSegmentDrag, dragSegment, endSegmentDrag, repairManual, resetEdge, clone,
  };
}));
