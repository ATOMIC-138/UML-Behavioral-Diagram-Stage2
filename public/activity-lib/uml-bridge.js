/*
 * uml-bridge.js — joins the two original programs.
 *
 *   ActivityLayout / ActivityModel  (dynamic editor: smart layout, editing, persistence)
 *   PrettyAD                        (static renderer: UML symbols, process algebra, structured layout)
 *
 * The editor keeps ONE document format (see README, "Document format"). This
 * module converts between that document and the PrettyAD Diagram Model:
 *
 *   sizes      document node  -> size of its UML symbol (installed into the layout engine)
 *   drawing    document       -> PrettyAD Diagram Model -> SVG (canvas and export)
 *   import     PrettyAD model (from process algebra or from another group) -> document
 *
 * Works in the browser (window.ActivityUML) and in Node.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports && root === module.exports) module.exports = factory(require('./layout-engine.js'), require('./pad/node-entry.js'));
  else root.ActivityUML = factory(root.ActivityLayout, root.PrettyAD);
}(typeof self !== 'undefined' ? self : (this || globalThis), function (AL, AD) {
  'use strict';
  if (!AD || !AD.symbols) throw new Error('uml-bridge.js needs the PrettyAD library (public/js/pad/*.js)');

  const S = AD.symbols;
  const HEADER = AL.DEFAULTS.laneHeaderHeight;
  const PIN = AD.STYLE.pinSize;
  const BAR_LENGTH = 100;     // default length of a fork / join bar in the editor
  const REGION_PAD = 18;      // same padding as PrettyAD's structured layout
  const REGION_LABEL = 14;    // extra room for a «structured» keyword

  const clone = o => JSON.parse(JSON.stringify(o));
  const isNum = v => typeof v === 'number' && Number.isFinite(v);
  const UML_FIELDS = ['ref', 'invocation', 'specialAction', 'state', 'keyword', 'joinSpec', 'orientation', 'trigger', 'timeExpression', 'signalRef', 'payload', 'target', 'payloadPinIds', 'valuePinId', 'acceptEvent', 'handlerTrigger', 'structuralFeature', 'linkAction', 'selectionBehavior', 'decisionInputBehavior'];

  // ================================================================ sizes --
  /** PrettyAD node (centre coordinates) for a document node (top-left coordinates). */
  function padNode(n, streaming = false) {
    const m = {
      id: n.id, kind: AL.normType(n.type), label: n.label == null ? '' : String(n.label),
      x: n.x + n.width / 2, y: n.y + n.height / 2, w: n.width, h: n.height,
    };
    if (n.combinedForkId) m.combinedForkId = n.combinedForkId;
    if (n.boundary) m.boundary = n.boundary;
    if (n.objectType) m.type = n.objectType;
    if (n.parameterId && streaming === true) m.streaming = true;
    for (const k of UML_FIELDS) if (n[k] != null && n[k] !== '') m[k] = n[k];
    if (n.invocation) m.keyword = n.invocation.kind==='operation'
      ? '«callOperation» '+(n.invocation.signature || n.invocation.operation)
      : '«callBehavior» '+n.invocation.reference;
    if (n.specialAction) m.keyword = '«'+n.specialAction.kind+'» '+n.specialAction.target;
    if (n.lane != null) m.lane = n.lane;
    if (Array.isArray(n.pins) && n.pins.length) m.pins = drawingPins(n);
    return m;
  }
  // Derive positions only on drawing copies. Keep explicit offsets and the stored pins intact.
  function drawingPins(n) {
    const pins = n.pins.map(cleanPin);
    if (!['action', 'call', 'send', 'raise', 'accept', 'region', 'structuralFeature', 'linkAction'].includes(n.type)) return pins;
    for (const side of ['left','right','top','bottom']) {
      const group = pins.filter(p => (p.side || (p.dir === 'in' ? 'left' : 'right')) === side);
      if (group.length < 2) continue;
      const length = (side === 'left' || side === 'right' ? n.height : n.width) || 40;
      const step = Math.min(24, (length - PIN) / (group.length - 1));
      const slots = group.map((_, i) => (i - (group.length - 1) / 2) * step);
      const fixed = group.filter(p => p.offset != null);
      for (const p of fixed) {
        const nearest = slots.reduce((a,b) => Math.abs(a-p.offset) < Math.abs(b-p.offset) ? a : b);
        slots.splice(slots.indexOf(nearest), 1);
      }
      for (const p of group) if (p.offset == null) p.offset = slots.shift();
    }
    return pins;
  }
  function cleanPin(p, i) {
    const { type, side, offset, role, ...extra } = p;
    const pin = { ...extra, id: String(p.id || ('pin' + (i + 1))), name: p.name == null ? '' : String(p.name), dir: p.dir === 'out' ? 'out' : 'in' };
    if (p.type) pin.type = String(p.type);
    if (['left', 'right', 'top', 'bottom'].includes(p.side)) pin.side = p.side;
    if (isNum(p.offset)) pin.offset = p.offset;
    if (p.role) pin.role = p.role;
    return pin;
  }

  /** Size of the UML symbol of a document node (installed into the layout engine). */
  function symbolSize(n, streaming = false) {
    if (n.boundary) return { width: 56, height: 14 };
    const kind = AL.normType(n.type);
    if (kind === 'fork' || kind === 'join') {
      const t = AD.STYLE.barThickness;
      return n.orientation === 'vertical' ? { width: t, height: BAR_LENGTH } : { width: BAR_LENGTH, height: t };
    }
    const m = padNode(Object.assign({}, n, { x: 0, y: 0, width: 0, height: 0 }), streaming);
    delete m.w; delete m.h;
    S.measureNode(m);
    return { width: Math.ceil(m.w), height: Math.ceil(m.h) };
  }
  AL.setNodeSizer(symbolSize);

  /*
   * A labelled decision (e.g. "In stock?" from other teams' data): PrettyAD
   * puts the label right of the diamond, where the guard of an edge leaving to
   * the right is also drawn. In the editor such edges are common, so the label
   * goes above-left of the diamond instead. Registered through the library's
   * own extension point (symbols.register); the library files stay unchanged.
   */
  const diamond = S.get('decision');
  const labelOpts = { size: AD.STYLE.labelSize, anchor: 'end', halo: true };
  const decisionLike = Object.assign({}, diamond, {
    extent: n => n.label ? { l: 6 + AD.text.textWidth(n.label, AD.STYLE.labelSize), r: 0, t: 18, b: 0 } : { l: 0, r: 0, t: 0, b: 0 },
    draw: n => {
      const label = n.label;
      const shape = diamond.draw(Object.assign({}, n, { label: '' }));
      return label ? shape + AD.svg.text(n.x - n.w / 2 + 2, n.y - n.h / 2 - 8, label, labelOpts) : shape;
    },
  });
  S.register('decision', decisionLike);
  S.register('merge', decisionLike);

  /** Box (top-left) that also covers pins and side labels of a node. */
  function extentBox(n) {
    const m = padNode(n);
    m.lines = S.get(m.kind).measure(Object.assign({}, m)).lines;
    const e = S.nodeExtent(m);
    const cx = n.x + n.width / 2, cy = n.y + n.height / 2;
    return { x: cx - e.l, y: cy - e.t, width: e.l + e.r, height: e.t + e.b };
  }

  /**
   * Room to keep free around a node during automatic layout: pins and side
   * labels, plus the padding of every region that encloses it.
   */
  function layoutMargin(n, regionDepth) {
    const e = extentBox(Object.assign({}, n, { x: 0, y: 0 }));
    const mx = Math.max(-e.x, e.x + e.width - n.width);
    const my = Math.max(-e.y, e.y + e.height - n.height);
    const d = regionDepth || 0;
    return { x: Math.ceil(mx + d * REGION_PAD), y: Math.ceil(my + d * (REGION_PAD + REGION_LABEL / 2)) };
  }

  // ============================================================== regions --
  function clauseLines(r) {
    return r.conditional.clauses.map((c,i)=>[
      (i+1)+'. ['+c.condition+']  Test: '+c.test.join(', ')+' → '+c.decider,
      'Body: '+c.body.join(', ')+'   '+c.bindings.map(b=>b.bodyOutput+' → '+b.result).join('    ')
    ]);
  }

  // Derive the rectangle from current member extents, including nested regions.
  function regionBox(doc, region, seen) {
    if (region.collapsedBox) return region.collapsedBox;
    seen = seen || new Set();
    if (seen.has(region.id)) return null;
    seen.add(region.id);
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (const id of region.members || []) {
      const n = doc.nodes.find(x => x.id === id);
      let box = n && Number.isFinite(n.x) ? extentBox(n) : null;
      if (!box) {
        const child = (doc.regions || []).find(x => x.id === id);
        box = child ? regionBox(doc, child, seen) : null;
      }
      if (!box) continue;
      l = Math.min(l, box.x); t = Math.min(t, box.y); r = Math.max(r, box.x + box.width); b = Math.max(b, box.y + box.height);
    }
    if (!Number.isFinite(l)) return null;
    if (region.kind === 'expansion') {
      const margin = 56 + Math.max(0, Number(region.padding) || 0);
      const ports = doc.nodes.filter(n=>n.boundary?.regionId===region.id);
      const spans = ['in','out'].map(dir=>{
        const row = ports.filter(p=>p.boundary.dir===dir);
        return row.length * Math.max(160,...row.map(p=>96+2*AD.text.textWidth(
          p.boundary.collection+' : '+p.boundary.elementType, AD.STYLE.pinLabelSize)));
      });
      const width = Math.max(360, ...spans, r - l + 112) + 2 * (margin - 56);
      return { x: (l + r - width) / 2, y: t - margin, width, height: b - t + 2 * margin };
    }
    if (region.conditional) {
      const lines = clauseLines(region).flat();
      const top = REGION_PAD + REGION_LABEL + lines.length*18;
      const width = Math.max(r-l,...['«conditional» '+region.label,...lines].map(s=>AD.text.textWidth(s,AD.STYLE.keywordSize)*1.1));
      return {x:l-REGION_PAD,y:t-top,width:width+2*REGION_PAD,height:b-t+top+REGION_PAD};
    }
    const pad = REGION_PAD + (region.kind === 'interruptible' ? Math.max(0, Number(region.padding) || 0) : 0);
    const top = pad + (region.label ? REGION_LABEL : 0) + (region.loop ? 32 : 0);
    return { x: l - pad, y: t - top, width: r - l + 2 * pad, height: b - t + top + pad };
  }
  /** Edge endpoint: a node, or a region used as a structured node. */
  function shapeById(doc, id) {
    const n = doc.nodes.find(x => x.id === id);
    if (n) return n;
    const r = (doc.regions || []).find(x => x.id === id);
    if (!r) return null;
    const box = regionBox(doc, r);
    return box && Object.assign({ id: r.id, type: 'region', pins: r.pins || [] }, box);
  }

  // ================================================================= pins --
  /** Port {side, ratio, out} of a pin, for the layout engine's portPoint(). */
  function pinPort(owner, pinId) {
    if (!owner || !pinId) return null;
    const pin = owner.pins && drawingPins(owner).find(p => p.id === pinId);
    if (!pin) return null;
    const c = { x: owner.x + owner.width / 2, y: owner.y + owner.height / 2, w: owner.width, h: owner.height };
    const g = S.pinGeometry(c, cleanPin(pin));
    const horiz = g.side === 'left' || g.side === 'right';
    const ratio = horiz ? (g.cy - owner.y) / owner.height : (g.cx - owner.x) / owner.width;
    return { side: g.side, ratio, out: PIN, pin: pinId };
  }

  // ============================================================== drawing --
  /**
   * PrettyAD Diagram Model of a document. `pointsOf(edge)` returns the edge's
   * polyline ([{x,y}]) as computed by the editor's model.
   */
  function partitionHeader(doc) {
    const view = doc.meta?.partitionView;
    if (!view) return 0;
    return (1 + Math.max(0, ...doc.lanes.map(l => l.headings?.length || 0))) * HEADER;
  }
  function partitionFrames(doc, model, pointsOf) {
    const { dimensions, rows } = doc.meta.partitionView;
    const lanes = doc.lanes, width = lanes.reduce((w,l) => w+l.width,0);
    const top = partitionHeader(doc);
    const caption = p => p.allocation ? p.name + '  «allocate» ' + p.target : p.name;
    const box = (id,label,x,y,w,h,kind,target) => model.partitions.push({
      id:'partition·'+id, label:fitText(label,w-(kind === 'lane' ? 46 : 20)), fullLabel:label,
      x,y,w,h,headerH:HEADER,kind,target,
    });
    box(dimensions[0].id,dimensions[0].name,0,0,width,HEADER,'dimension');
    const groups = new Map();
    for (const l of lanes) {
      (l.headings || []).forEach((g,i) => {
        if (!groups.has(g.id)) groups.set(g.id,{g,x:l.x,y:(i+1)*HEADER,w:0});
        groups.get(g.id).w += l.width;
      });
      box(l.id,caption(l),l.x,top,l.width,l.height-top,'lane',l.allocation);
    }
    for (const {g,x,y,w} of groups.values()) box(g.id,caption(g),x,y,w,top-y,'group',g.allocation);
    for (const row of rows) {
      const band = doc.meta.partitionBands?.find(b => b.id === row.id);
      if (!band) continue;
      box(row.id, [dimensions[1].name,...row.headings.map(caption),caption(row)].join(' · '),
        0,band.top,width,band.bottom-band.top,'row',row.allocation);
      // Keep row captions clear of vertical flows crossing the horizontal boundary.
      const cuts = [0,width];
      for (const edge of doc.edges) {
        const pts = pointsOf(edge);
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i-1], b = pts[i];
          if (Math.min(a.y,b.y) <= band.top+HEADER && Math.max(a.y,b.y) >= band.top) cuts.push(a.x,b.x);
        }
      }
      cuts.sort((a,b) => a-b);
      const frame = model.partitions.at(-1);
      const space = AD.text.textWidth(frame.label,AD.STYLE.fontSize)+24;
      const index = cuts.findIndex((v,i) => i && v-cuts[i-1] >= space);
      frame.labelX = index > 0 ? cuts[index-1]+10 : 10;
    }
  }
  // A parameter declaration owns Streaming, even when several nodes show it.
  function streamingParameters(doc) {
    const params = doc.meta?.activity?.parameters;
    return new Set(Array.isArray(params) ? params.filter(p => p?.streaming === true).map(p => p.id) : []);
  }

  function activityFrame(doc) {
    const activity = doc.meta?.activity;
    if (!Array.isArray(activity?.parameters)) return null;
    const body = doc.nodes.filter(n => !n.parameterId);
    const ports = doc.nodes.filter(n => n.parameterId);
    if (!body.length || !ports.length) return null;
    // Region borders extend beyond their members (notably typed action pins).
    // Include them before anchoring parameter nodes on the activity frame.
    for (const region of doc.regions || []) {
      const box = regionBox(doc, region);
      if (box) body.push(box);
    }
    const gap = 80 + Math.max(...ports.map(n => n.width)) / 2;
    const x = Math.min(...body.map(n => n.x)) - gap;
    const y = Math.min(...body.map(n => n.y)) - 64;
    return { id: 'activity-frame', label: 'act ' + activity.name, x, y, headerH: 30,
      w: Math.max(...body.map(n => n.x + n.width)) + gap - x,
      h: Math.max(60 + ports.reduce((sum,n) => sum + n.height + 20, 0),
        Math.max(...body.map(n => n.y + n.height)) + 42 - y) };
  }

  function toPadModel(doc, pointsOf, opts) {
    opts = opts || {};
    const model = { version: 1, nodes: [], edges: [], regions: [], partitions: [], notes: [] };
    const frame = activityFrame(doc);
    if (frame) model.partitions.push(frame);
    const ids = new Set();
    const streaming = streamingParameters(doc);
    for (const n of doc.nodes) { model.nodes.push(padNode(n, streaming.has(n.parameterId))); ids.add(n.id); }
    for (const r of doc.regions || []) {
      const b = regionBox(doc, r);
      if (!b) continue;
      model.regions.push({
        id: r.id, kind: r.kind, label: r.kind === 'expansion' ? '«' + r.mode + '» ' + (r.label || '') : r.label || '',
        x: b.x, y: b.y, w: b.width, h: b.height, members: (r.members || []).slice(),
        ...(r.loop && {loop: r.loop}),
        ...(r.conditional && {conditional:r.conditional, clauseLines:clauseLines(r)}),
        pins: drawingPins({...b, type:'region', pins:r.pins || []}),
      });
      ids.add(r.id);
    }
    const lanes = doc.lanes || [];
    const visibleLanes = !(lanes.length === 1 && lanes[0].implicit);
    if (visibleLanes && !opts.noLanes && doc.meta?.partitionView) partitionFrames(doc,model,pointsOf);
    else if (visibleLanes && !opts.noLanes) {
      for (const l of lanes) {
        model.partitions.push({ id: 'lane·' + l.id, label: fitText(l.name, l.width - 44), x: l.x, y: 0, w: l.width, h: l.height, headerH: HEADER });
      }
    }
    for (const e of doc.edges) {
      if (!ids.has(e.from) || !ids.has(e.to)) continue;
      const pts = pointsOf(e);
      if (!pts || pts.length < 2) continue;
      const pe = {
        id: e.id, kind: ['object', 'interrupt', 'exception'].includes(e.kind) ? e.kind : 'control',
        source: e.from, target: e.to, points: pts.map(p => [p.x, p.y]),
      };
      if (pe.kind === 'interrupt' && e.interruptRegionId) pe.interruptRegionId = e.interruptRegionId;
      if (pe.kind === 'exception' && e.targetPin) pe.targetPin = e.targetPin;
      if (e.label) pe.guard = e.label;
      const position = e.guardPosition;
      if (pe.guard && Number.isFinite(position?.x) && Number.isFinite(position?.y))
        pe.guardPosition = {x:position.x,y:position.y,anchor:'middle'};
      if (e.constraint) pe.constraint = e.constraint;
      if (e.kind === 'object' && e.selectionBehavior) pe.selectionBehavior = { ...e.selectionBehavior };
      if (e.kind === 'object' && e.transformationBehavior) pe.transformationBehavior = { ...e.transformationBehavior };
      if (e.loopBounds) {
        pe.loopBounds = { ...e.loopBounds };
        const bounds = AD.loopBoundLabel(e.loopBounds);
        if (bounds && bounds !== e.constraint) pe.constraint = [bounds, e.constraint].filter(Boolean).join(' ');
      }
      if (e.kind === 'object' && e.rateKind) {
        for (const key of ['rateKind', 'rate', 'units']) if (e[key] !== undefined) pe[key] = e[key];
      }
      if (e.weight) pe.weight = e.weight;
      if (e.probability !== undefined) pe.probability = e.probability;
      if (e.name) pe.label = e.name;
      if (e.decisionInput) {
        pe.decisionInput = true;
        pe.label = ['«decisionInputFlow»',e.name].filter(Boolean).join(' ');
      }
      model.edges.push(pe);
    }
    for (const q of doc.notes || []) {
      const note = { id: q.id, text: q.text || '', x: q.x + q.width / 2, y: q.y + q.height / 2, w: q.width, h: q.height };
      if (q.attachTo && ids.has(q.attachTo)) note.attachTo = q.attachTo;
      model.notes.push(note);
    }
    return model;
  }

  /** Shortens a (bold) header text with an ellipsis so it fits `max` pixels. */
  function fitText(text, max) {
    const w = t => AD.text.textWidth(t, AD.STYLE.fontSize) * 1.08;
    text = String(text == null ? '' : text);
    if (w(text) <= max) return text;
    const chars = Array.from(text);
    while (chars.length > 1 && w(chars.join('') + '…') > max) chars.pop();
    return chars.join('') + '…';
  }

  /** Inner SVG markup (no <svg> wrapper, no background) drawn by the PrettyAD renderer. */
  function drawingMarkup(model, { completed = false, interactiveHeaders = true } = {}) {
    const m = Object.assign({}, model, { width: 1, height: 1 });
    const svg = AD.renderer.renderSVG(m, { fragment: true, completed, interactiveHeaders });
    let inner = svg.slice(svg.indexOf('>') + 1, svg.lastIndexOf('</svg>'));
    inner = inner.replace(/<rect x="0" y="0" width="1" height="1" fill="#fff"\/>/, '');
    return inner;
  }

  /** Complete standalone SVG, white background, cropped to the drawing. */
  function exportSVG(model, title) {
    const done = AD.renderer.complete(model);
    const b = AD.geometry.bounds(done);
    const pad = 16;
    const x0 = Math.floor(b.l - pad), y0 = Math.floor(b.t - pad);
    const W = Math.ceil(b.r - b.l + 2 * pad), H = Math.ceil(b.b - b.t + 2 * pad);
    const esc = AD.text.escapeXml;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${x0} ${y0} ${W} ${H}" ` +
      `font-family="${esc(AD.STYLE.fontFamily)}" role="img" aria-label="${esc(title || 'UML activity diagram')}">` +
      (title ? `<title>${esc(title)}</title>` : '') +
      `<rect x="${x0}" y="${y0}" width="${W}" height="${H}" fill="#fff"/>${drawingMarkup(done, { completed: true, interactiveHeaders: false })}</svg>`;
  }

  // =============================================================== import --
  /** True when the JSON looks like a PrettyAD Diagram Model (nodes have `kind`, edges `source`/`target`). */
  function isPadModel(json) {
    if (!json || !Array.isArray(json.nodes) || !Array.isArray(json.edges)) return false;
    if (json.format === 'activity-diagram-layout') return false;
    const n = json.nodes[0], e = json.edges[0];
    return !!n && typeof n.kind === 'string' && S.kinds().includes(n.kind) && (!e || ('source' in e && 'target' in e));
  }

  /** Side and ratio of the point `p` on the outline of `box` (top-left box). */
  function portFromPoint(box, p) {
    const d = [
      ['top', Math.abs(p[1] - box.y)], ['bottom', Math.abs(p[1] - (box.y + box.height))],
      ['left', Math.abs(p[0] - box.x)], ['right', Math.abs(p[0] - (box.x + box.width))],
    ];
    let side = 'bottom', best = Infinity;
    for (const [s, v] of d) {
      const along = s === 'top' || s === 'bottom' ? p[0] >= box.x - 1 && p[0] <= box.x + box.width + 1 : p[1] >= box.y - 1 && p[1] <= box.y + box.height + 1;
      if (along && v < best) { best = v; side = s; }
    }
    const ratio = side === 'top' || side === 'bottom' ? (p[0] - box.x) / box.width : (p[1] - box.y) / box.height;
    return { side, ratio: Math.min(1, Math.max(0, ratio)) };
  }

  /**
   * PrettyAD model (semantic or positioned) -> document input for ActivityModel.
   * Positioned models keep their coordinates and edge routes; semantic models
   * have no coordinates, so the editor's smart layout places them.
   */
  function fromPadModel(model, meta) {
    const positioned = model.nodes.length > 0 && model.nodes.every(n => isNum(n.x) && isNum(n.y));
    const parts = model.partitions || [];
    const byId = new Map(parts.map(p => [p.id, p]));
    const hasChild = new Set(parts.filter(p => p.parent).map(p => p.parent));
    const pathName = p => { const names = []; for (let q = p; q; q = q.parent ? byId.get(q.parent) : null) names.unshift(q.label); return names.join(' / '); };
    let leaves = parts.filter(p => !hasChild.has(p.id));
    if (positioned && leaves.every(p => isNum(p.x))) leaves = leaves.slice().sort((a, b) => a.x - b.x);
    const leafOf = new Map();
    for (const p of parts) {
      // a node placed in a parent partition goes to that partition's first leaf
      let q = p;
      while (q && hasChild.has(q.id)) q = parts.find(c => c.parent === q.id && (leaves.includes(c) || hasChild.has(c.id)));
      leafOf.set(p.id, q ? q.id : p.id);
    }

    const lanes = leaves.map(p => ({ id: p.id, name: pathName(p) }));
    const implicit = !lanes.length;
    if (implicit) lanes.push({ id: 'main', name: '', implicit: true });

    // ---- geometry shift (positioned models only)
    let dx = 0, dy = 0;
    if (positioned) {
      if (!implicit && leaves.every(p => isNum(p.x) && isNum(p.w))) {
        dx = -leaves[0].x;
        const top = Math.max(...leaves.map(p => (p.y || 0) + (p.headerH == null ? 30 : p.headerH)));
        dy = HEADER - top;
        leaves.forEach((p, i) => { lanes[i].width = i + 1 < leaves.length ? leaves[i + 1].x - p.x : p.w; });
      } else {
        const done = AD.renderer.complete(Object.assign({}, model, { partitions: [] }));
        const b = AD.geometry.bounds(done);
        dx = 30 - b.l; dy = HEADER + 24 - b.t;
      }
    }

    const nodes = model.nodes.map(n => {
      const size = { width: n.w, height: n.h };
      const o = { id: n.id, type: n.kind, label: n.label || '' };
      if (n.type) o.objectType = n.type;
      for (const k of UML_FIELDS) if (n[k] != null && n[k] !== '') o[k] = n[k];
      if (Array.isArray(n.pins) && n.pins.length) o.pins = n.pins.map(cleanPin);
      for (const k of ['interaction', 'exception', 'continuation']) if (n[k] != null) o[k] = n[k];
      if (n.lane != null && leafOf.has(n.lane)) o.lane = leafOf.get(n.lane);
      if (positioned) {
        if (!(size.width > 0 && size.height > 0)) Object.assign(size, symbolSize(o));
        o.width = size.width; o.height = size.height;
        o.x = n.x - size.width / 2 + dx; o.y = n.y - size.height / 2 + dy;
      }
      return o;
    });

    // nodes outside every partition (initial / final nodes) join a neighbour's lane
    if (implicit) nodes.forEach(n => { n.lane = 'main'; });
    else {
      const nodeById = new Map(nodes.map(n => [n.id, n]));
      const regionMembers = new Map((model.regions || []).map(r => [r.id, (r.members || []).concat(r.children || [])]));
      const firstNode = id => { if (nodeById.has(id)) return nodeById.get(id); const m = regionMembers.get(id) || []; for (const x of m) { const n = firstNode(x); if (n) return n; } return null; };
      if (positioned) {
        // by position: the lane under the node's centre
        let x = 0;
        const spans = lanes.map(l => { const s = { id: l.id, x0: x, x1: x + l.width }; x += l.width; return s; });
        for (const n of nodes) if (n.lane == null) {
          const cx = n.x + n.width / 2;
          const s = spans.find(q => cx >= q.x0 && cx < q.x1) || (cx < 0 ? spans[0] : spans[spans.length - 1]);
          n.lane = s.id;
        }
      }
      for (let pass = 0; pass < 4; pass++) {
        for (const e of model.edges) {
          const a = firstNode(e.source), b = firstNode(e.target);
          if (!a || !b) continue;
          if (a.lane == null && b.lane != null) a.lane = b.lane;
          if (b.lane == null && a.lane != null) b.lane = a.lane;
        }
      }
      for (const n of nodes) if (n.lane == null) n.lane = lanes[0].id;
    }

    const regions = (model.regions || []).map(r => {
      const o = { id: r.id, kind: r.kind === 'structured' ? 'structured' : 'interruptible', members: (r.members || []).concat(r.children || []) };
      if (r.label) o.label = r.label;
      if (Array.isArray(r.pins) && r.pins.length) o.pins = r.pins.map(cleanPin);
      return o;
    });

    const doc = { lanes, nodes, regions, edges: [], notes: [], meta: Object.assign({}, meta || {}) };
    if (model.strictSequences) doc.strictSequences = clone(model.strictSequences);
    if (model.branchGroups) doc.branchGroups = clone(model.branchGroups);
    const tmp = { nodes, regions };
    for (const e of model.edges) {
      const o = { id: e.id, from: e.source, to: e.target, kind: e.kind || 'control' };
      if (o.kind === 'interrupt' && e.interruptRegionId) o.interruptRegionId = e.interruptRegionId;
      if (e.decisionInput) o.decisionInput = true;
      if (e.handler) o.handler = clone(e.handler);
      if (e.guard) o.label = e.guard;
      if (e.constraint) o.constraint = e.constraint;
      if (e.kind === 'object' && e.selectionBehavior) o.selectionBehavior = { ...e.selectionBehavior };
      if (e.transformationBehavior !== undefined) o.transformationBehavior = e.transformationBehavior;
      if (e.transformation !== undefined) o.transformation = e.transformation;
      if (e.loopBounds !== undefined) o.loopBounds = clone(e.loopBounds);
      if (e.kind === 'object' && e.rateKind) {
        for (const key of ['rateKind', 'rate', 'units']) if (e[key] !== undefined) o[key] = e[key];
      }
      if (e.weight) o.weight = e.weight;
      if (e.probability !== undefined) o.probability = e.probability;
      if (e.label) o.name = e.label;
      if (e.sourcePin) o.sourcePin = e.sourcePin;
      if (e.targetPin) o.targetPin = e.targetPin;
      if (positioned && Array.isArray(e.points) && e.points.length >= 2) {
        const pts = e.points.map(p => [p[0] + dx, p[1] + dy]);
        const s = shapeById(tmp, e.source), t = shapeById(tmp, e.target);
        if (s && t) {
          o.sourcePort = (e.sourcePin && pinPort(s, e.sourcePin)) || portFromPoint(s, pts[0]);
          o.targetPort = (e.targetPin && pinPort(t, e.targetPin)) || portFromPoint(t, pts[pts.length - 1]);
          o.waypoints = pts.slice(1, -1).map(p => ({ x: p[0], y: p[1] }));
          o.manual = true;
        }
      }
      doc.edges.push(o);
    }
    for (const q of model.notes || []) {
      const o = { id: q.id, text: q.text || '' };
      if (q.attachTo) o.attachTo = q.attachTo;
      if (positioned && isNum(q.x) && isNum(q.y)) {
        const m = S.measureNote(q);
        o.width = q.w || m.w; o.height = q.h || m.h;
        o.x = q.x - o.width / 2 + dx; o.y = q.y - o.height / 2 + dy;
      }
      doc.notes.push(o);
    }
    if (Array.isArray(model.warnings) && model.warnings.length) doc.meta.importWarnings = model.warnings.slice();
    if (Array.isArray(model.diagnostics) && model.diagnostics.length) doc.importDiagnostics = model.diagnostics.slice();
    return doc;
  }

  /**
   * Process algebra + interaction definitions -> document input.
   * layout: 'structured' keeps PrettyAD's structured layout, 'smart' leaves
   * the coordinates out so the editor's smart initial placement runs.
   */
  function fromProcessAlgebra(source, context, layout, members, decisionInputs) {
    let ast;
    try { ast = AD.parseProcessAlgebra(source, context); }
    catch (error) {
      if (!(error instanceof AD.ParseError)) throw error;
      ast = AD.processAlgebraSyntax.revisedChain(source, context);
      if (!ast) throw error;
    }
    const sem = AD.buildActivityDiagram(ast, context);
    // Apply validated action identities before measurement and routing.
    if (members?.size) {
      const resolve = id => members.get(id) ?? id;
      const visit = tree => {
        if (!tree) return;
        if (tree.t === 'node') tree.id = resolve(tree.id);
        for (const child of tree.items || tree.branches || []) visit(child);
      };
      visit(sem.layoutTree);
      for (const edge of sem.edges) {
        edge.source = resolve(edge.source);
        edge.target = resolve(edge.target);
      }
      for (const group of sem.branchGroups) for (const operand of group.operands) {
        operand.members = operand.members.map(resolve);
        operand.exits = operand.exits.map(resolve);
        if (operand.entry) operand.entry = resolve(operand.entry);
      }
    }
    if (decisionInputs?.size) {
      for (const node of sem.nodes) {
        if (node.kind === 'decision' && decisionInputs.has(node.id)) {
          node.decisionInputBehavior = decisionInputs.get(node.id);
        }
      }
    }
    if (sem.partitions.length && !sem.regions.length && !sem.hasLoop && (!sem.axes || sem.axes.length <= 2) && AD.importPartitions) {
      const input = fromPadModel(sem, { source: { processAlgebra: source, context: context || {} } });
      return AD.importPartitions(input, sem, layout, context?.options?.partitionBindings);
    }
    const model = layout === 'structured' ? AD.layoutDiagram(sem) : sem;
    if (layout !== 'structured') for (const n of model.nodes) { delete n.x; delete n.y; }
    return fromPadModel(model, { source: { processAlgebra: source, context: context || {} } });
  }

  /** Size of a note box. */
  function noteSize(text) {
    const m = S.measureNote({ text: text || '' });
    return { width: Math.ceil(m.w), height: Math.ceil(m.h) };
  }

  return {
    streamingParameters, activityFrame, partitionHeader, padNode, symbolSize, extentBox, layoutMargin, regionBox, shapeById, pinPort, toPadModel, drawingMarkup, exportSVG,
    isPadModel, fromPadModel, fromProcessAlgebra, noteSize, portFromPoint, cleanPin,
    kinds: () => S.kinds(), examples: () => AD.examples || [], PrettyAD: AD, clone,
  };
}));
