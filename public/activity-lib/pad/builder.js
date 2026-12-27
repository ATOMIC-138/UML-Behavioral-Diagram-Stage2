/*
 * builder.js — AST + interaction definitions -> semantic Diagram Model.
 *
 *   buildActivityDiagram(ast, context) -> model (no coordinates yet)
 *
 * The result contains nodes, edges, regions, partitions and notes exactly as
 * described in model.js, plus `layoutTree`: a description of the nesting
 * (sequence, branch, loop, region, ...) that layout.js uses to place nodes.
 * No coordinates are computed here.
 *
 * Context (the "Interaction definitions" JSON):
 *   {
 *     "interactions": { "i1": "Receive Order",
 *                       "i2": { "label": "Pay", "kind": "action|call|accept|acceptTime|send|object|centralBuffer|dataStore",
 *                               "lane": "Customer", "guard": "paid", "inputs": ["order : Order"],
 *                               "outputs": [{"name": "receipt", "type": "Receipt"}],
 *                               "type": "Order", "state": "paid", "note": "text" } },
 *     "objectFlows": [ { "from": "i1", "fromPin": "order", "to": "i3", "toPin": "order",
 *                        "object": "Order" | {"label": "Order", "type": "Order", "state": "new", "kind": "object|centralBuffer|dataStore"} } ],
 *     "notes": [ { "text": "...", "attachTo": "i2" } ]
 *   }
 * For compatibility with the P02 candidate, a context without "interactions"
 * is read as the interactions map itself.
 *
 * Semantic mapping (instructor's table; see README "Assumptions"):
 *   0, ◉          -> Flow Final (ends only that flow)
 *   C, ©          -> continuation into the enclosing process (no node)
 *   activityFinal -> 0 / ◉ inside that group become Activity Final
 *   top-level C   -> continues into the enclosing process: connector circle "C" (not a final node)
 *   alt           -> Decision ... Merge        par -> Fork ... Join
 *   fork(...)     -> Fork only; a later join[cond] synchronises
 *   loop          -> Merge -> Decision [cond] -> body -> back to Merge; [else] leaves
 */
(function (root) {
  'use strict';
  const AD = (root.PrettyAD = root.PrettyAD || {});

  const ACTION_KINDS = ['action', 'call', 'accept', 'acceptTime', 'send', 'raise', 'structuralFeature', 'linkAction'];
  const OBJECT_KINDS = ['object', 'centralBuffer', 'dataStore'];
  const CONTROL_KINDS = ['initial', 'activityFinal', 'flowFinal', 'connector', 'decision', 'merge', 'fork', 'join'];
  const DEFINABLE_KINDS = [...ACTION_KINDS.filter(kind => kind !== 'raise'), ...OBJECT_KINDS];
  const KIND_ALIASES = {
    buffer: 'centralBuffer', centralbuffer: 'centralBuffer', datastore: 'dataStore', timeEvent: 'acceptTime',
    time: 'acceptTime', signal: 'send', sendSignal: 'send', acceptEvent: 'accept', event: 'accept', callBehavior: 'call'
  };

  class BuildError extends Error {
    constructor(message, diagnostic) {
      super(message);
      this.name = 'BuildError';
      Object.assign(this, diagnostic);
    }
  }
  const fail = (message) => { throw new BuildError(message); };

  const isActionLike = (n) => ACTION_KINDS.includes(n.kind);
  const isObjectLike = (n) => OBJECT_KINDS.includes(n.kind);

  function normalizeContext(context) {
    if (context == null) context = {};
    if (typeof context !== 'object' || Array.isArray(context)) fail('Interaction definitions must be a JSON object');
    const reserved = ['interactions', 'objectFlows', 'notes', 'options'];
    const interactions = context.interactions != null
      ? context.interactions
      : Object.fromEntries(Object.entries(context).filter(([k]) => !reserved.includes(k)));
    if (typeof interactions !== 'object' || Array.isArray(interactions)) fail('"interactions" must be an object such as {"i1": "Receive Order"}');
    for (const key of ['objectFlows', 'notes']) {
      if (context[key] != null && !Array.isArray(context[key])) fail(`"${key}" must be a list`);
    }
    return { interactions, objectFlows: context.objectFlows || [], notes: context.notes || [], options: context.options || {} };
  }

  function parsePin(spec, dir, owner) {
    if (typeof spec === 'string') {
      const [name, type] = spec.split(':').map((s) => s.trim());
      if (!name) fail(`${owner}: pin names must not be empty`);
      return { name, type: type || undefined, dir };
    }
    if (spec && typeof spec === 'object' && typeof spec.name === 'string' && spec.name.trim()) {
      const pin = { name: spec.name.trim(), type: spec.type || undefined, dir };
      for (const key of ['streaming', 'rateKind', 'rate', 'units']) {
        if (spec[key] !== undefined) pin[key] = spec[key];
      }
      return pin;
    }
    return fail(`${owner}: each pin must be a string like "order : Order" or {"name": "order", "type": "Order"}`);
  }

  function actionPin(node, name, dir) {
    const pins = (node.pins || []).filter(pin => pin.name === name && pin.dir === dir);
    if (pins.length !== 1) fail(`Interaction ${node.interaction}: select one ${dir} pin named "${name}"`);
    return pins[0].id;
  }

  const stripBrackets = (g) => String(g).trim().replace(/^\[(.*)\]$/s, '$1').trim();

  class Builder {
    constructor(context) {
      this.ctx = normalizeContext(context);
      this.model = AD.model.emptyModel();
      this.regionConditions = this.ctx.options.regionConditions;
      this.usedConditions = new Set();
      this.usedTypes = new Set();
      this.usedEvents = new Set();
      this.counters = { n: 0, e: 0, r: 0, p: 0, q: 0 };
      this.nodeById = new Map();
      this.byInteraction = new Map();
      this.partitionById = new Map();
      this.dimensionSets = [];
    }

    // ---------------- model primitives ----------------
    nextId(prefix) {
      const key = prefix + ++this.counters[prefix];
      const table = this.regionConditions && this.ctx.options.handlerIdentity?.ids;
      if (!table || !Object.hasOwn(table,key)) return key;
      const id = table[key];
      if (typeof id !== 'string' || !/^(?:[ner][1-9]\d*|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i.test(id))
        fail('Invalid local handler ID');
      return id;
    }

    addNode(kind, label, props, scope) {
      const id = this.nextId('n');
      const node = { id, kind, label: label || '', ...props };
      if (scope && scope.lane) node.lane = scope.lane;
      this.model.nodes.push(node);
      this.nodeById.set(id, node);
      return node;
    }

    addEdge(source, target, props = {}) {
      const edge = { id: this.nextId('e'), kind: props.kind || 'control', source, target };
      for (const key of ['guard', 'constraint', 'loopBounds', 'label', 'route', 'bypass', 'sourcePin', 'targetPin', 'flowStyle',
        'rateKind', 'rate', 'units', 'transformationBehavior', 'transformation', 'selectionBehavior', 'weight', 'probability']) {
        if (props[key] != null && props[key] !== '') edge[key] = props[key];
      }
      this.model.edges.push(edge);
      return edge;
    }

    addRegion(kind, label, members, children) {
      const region = { id: this.nextId('r'), kind, label, members, children };
      this.model.regions.push(region);
      return region;
    }

    warn(message) { if (!this.model.warnings.includes(message)) this.model.warnings.push(message); }

    // ---------------- fragments ----------------
    // A fragment is the result of building one sub-expression:
    //   { tree, entry, exits:[{ref, guard?, route?, kind?}], pending, nodes:[ids], regions:[ids], empty? }
    // `empty` marks a pure continuation (C) that adds nothing to the diagram.
    empty() { return { tree: { t: 'empty' }, entry: null, exits: [], pending: false, nodes: [], regions: [], empty: true }; }

    single(node) {
      return { tree: { t: 'node', id: node.id }, entry: node.id, exits: [{ ref: node.id }], pending: false, nodes: [node.id], regions: [] };
    }

    connect(exits, target) {
      for (const x of exits) {
        this.addEdge(x.ref, target, { kind: x.kind, guard: x.guard, route: x.route, constraint: x.constraint, bypass: x.bypass });
      }
    }

    kindOf(ref) { const n = this.nodeById.get(ref); return n ? n.kind : 'region'; }

    seq(a, b) {
      if (a.empty) return b;
      if (b.empty) return a;
      if (!a.exits.length) {
        fail('Unreachable process: something follows a flow that has already terminated (0, ◉ or raise). Use C to continue instead.');
      }
      if (a.pending && this.kindOf(b.entry) !== 'join') {
        fail('The branches of fork(...) continue separately; synchronise them with ">> join" (or end each branch with 0).');
      }
      this.connect(a.exits, b.entry);
      const items = [...(a.tree.t === 'seq' ? a.tree.items : [a.tree]), ...(b.tree.t === 'seq' ? b.tree.items : [b.tree])];
      return {
        tree: { t: 'seq', items }, entry: a.entry, exits: b.exits, pending: b.pending,
        nodes: [...a.nodes, ...b.nodes], regions: [...a.regions, ...b.regions]
      };
    }

    // ---------------- interactions ----------------
    definition(id) {
      const d = this.ctx.interactions[id];
      if (d == null) return { label: id };
      if (typeof d === 'string') return { label: d };
      if (typeof d !== 'object' || Array.isArray(d)) fail(`Interaction ${id}: the definition must be a string or an object`);
      return { ...d, label: d.label != null ? String(d.label) : id };
    }

    resolveKind(id, d) {
      let kind = d.kind;
      let objectType = d.type;
      if (kind == null && d.type != null && (DEFINABLE_KINDS.includes(d.type) || KIND_ALIASES[d.type])) {
        kind = d.type; // P01-style metadata used "type" for the node kind
        objectType = undefined;
      }
      kind = KIND_ALIASES[kind] || kind || 'action';
      if (!DEFINABLE_KINDS.includes(kind)) fail(`Interaction ${id}: kind "${kind}" is not supported (use one of ${DEFINABLE_KINDS.join(', ')})`);
      return { kind, objectType };
    }

    interaction(id, scope, forceKind) {
      const d = this.definition(id);
      const operation = !forceKind && (d.kind==='operationCall' || (d.operationRefId && (!d.kind || d.kind==='action')));
      const special = !forceKind && ['createObject','destroyObject','valueSpecification','readVariable',
        'writeVariable','addVariableValue','removeVariableValue','clearVariableValue'].includes(d.kind);
      let { kind, objectType } = this.resolveKind(id, special || operation ? {...d,kind:'action'} : d);
      if (forceKind === 'accept' && kind !== 'acceptTime') kind = 'accept';
      const pins = [];
      for (const [key, dir] of [['inputs', 'in'], ['outputs', 'out']]) {
        if (d[key] == null) continue;
        if (!Array.isArray(d[key])) fail(`Interaction ${id}: "${key}" must be a list`);
        for (const spec of d[key]) pins.push(parsePin(spec, dir, `Interaction ${id}`));
      }
      if (pins.length && !isActionLike({ kind })) fail(`Interaction ${id}: only actions can have pins (kind is ${kind})`);
      const props = { interaction: id };
      if (OBJECT_KINDS.includes(kind)) {
        if (objectType) props.type = objectType;
        if (d.state) props.state = d.state;
      }
      if (d.keyword) props.keyword = d.keyword;
      if (d.guard) props.guard = d.guard;
      const laneScope = { lane: this.resolveLane((scope.objectLanes && d.receiverRoleId) || d.lane, scope, id) };
      const node = this.addNode(kind, d.label, props, laneScope);
      // Carry resolved IDs across the bridge before layout flattens the partition tree.
      if (scope.dims) {
        const dims = scope.dims.dims;
        node.partitionFacts = {
          explicit: dims.flatMap((dim, i) => scope.dimSelected[dim.name]
            ? [dim.ids[dim.lanes.indexOf(scope.dimSelected[dim.name])]] : []),
          excluded: dims.flatMap(dim => (scope.dimExcluded[dim.name] || []).map(label => dim.ids[dim.lanes.indexOf(label)])),
        };
      } else if (scope.groups.length) {
        node.partitionFacts = {
          explicit: scope.assignments || [],
          excluded: scope.excludes.flatMap(ex => ex.group.lanes.filter(id => ex.names.includes(this.partitionById.get(id).label))),
        };
      }
      if (pins.length) node.pins = pins.map((p) => ({ id: `${node.id}.${p.dir}.${p.name}`, ...p }));
      if (operation || kind==='call' && (d.reference || d.behavior || d.arguments || d.returnValue)) {
        node.invocation = operation
          ? {kind:'operation',operation:d.operation,signature:d.signature,operationRefId:d.operationRefId,
              receiverRoleId:d.receiverRoleId,receiverTypeId:d.receiverTypeId}
          : {kind:'behavior',reference:d.reference || d.behavior || id};
        if (d.arguments) node.invocation.arguments = [...d.arguments];
        if (d.returnValue) node.invocation.returnValue = d.returnValue;
      }
      if (special) {
        const dir = ['createObject','valueSpecification','readVariable'].includes(d.kind) ? 'out' : 'in';
        const available = (node.pins || []).filter(p=>p.dir===dir);
        node.specialAction = {kind:d.kind,libraryId:id,usageId:node.id,target:d.target ?? d.receiverRoleId ?? d.receiverTypeId};
        if (d.kind!=='clearVariableValue') node.specialAction.pinId = d.valuePin
          ? actionPin(node,d.valuePin,dir) : available.length===1 ? available[0].id : undefined;
      }
      if (kind === 'structuralFeature') {
        const { operation, featureRef, objectPin, valuePin } = d.structuralFeature || {};
        node.structuralFeature = { operation, featureRef, objectPinId: actionPin(node, objectPin, 'in') };
        if (operation !== 'clear' || valuePin !== undefined) {
          node.structuralFeature.valuePinId = actionPin(node, valuePin, operation === 'read' ? 'out' : 'in');
        }
      }
      if (kind === 'linkAction') {
        const { operation, associationRef, ends, resultEndRef, objectPin } = d.linkAction || {};
        node.linkAction = { operation, associationRef };
        if (resultEndRef !== undefined) node.linkAction.resultEndRef = resultEndRef;
        if (objectPin !== undefined) node.linkAction.objectPinId = actionPin(node, objectPin, 'in');
        if (ends !== undefined) {
          if (!Array.isArray(ends) || !ends.every(end => end && typeof end === 'object')) {
            fail(`Interaction ${id}: link ends must be a list of bindings`);
          }
          node.linkAction.ends = ends.map(end => ({ endRef: end.endRef,
            pinId: actionPin(node, end.pin, operation === 'read' && end.endRef === resultEndRef ? 'out' : 'in') }));
        }
      }
      if (kind === 'accept') {
        if (forceKind === 'accept') node.handlerTrigger = true;
        else node.acceptEvent = { eventRef: id, nodeId: node.id, interactionId: id };
      }
      if (d.note) this.model.notes.push({ id: this.nextId('q'), text: String(d.note), attachTo: node.id });
      if (!this.byInteraction.has(id)) this.byInteraction.set(id, []);
      this.byInteraction.get(id).push(node.id);
      return node;
    }

    // ---------------- partitions (swimlanes) ----------------
    addPartition(label, parent) {
      const p = { id: this.nextId('p'), label, parent: parent || null, children: [] };
      this.model.partitions.push(p);
      this.partitionById.set(p.id, p);
      if (parent) this.partitionById.get(parent).children.push(p.id);
      return p;
    }

    findLane(name, group, scope, what) {
      const groups = [...scope.groups].reverse().filter((g) => !group || g.name === group);
      if (group && !groups.length) fail(`${what}: unknown partition group "${group}"`);
      for (const g of groups) {
        const hit = g.lanes.find((id) => this.partitionById.get(id).label === name);
        if (hit) return hit;
      }
      return fail(`${what}: unknown partition "${name}"${scope.groups.length ? '' : ' (no swimlanes[...] are declared around it)'}`);
    }

    resolveLane(laneName, scope, interactionId) {
      if (scope.dims) return this.dimensionLane(scope, laneName, interactionId);
      if (laneName) {
        if (!scope.groups.length) {
          const found = this.model.partitions.filter((p) => p.label === laneName);
          if (found.length === 1) return found[0].id;
          return fail(`Interaction ${interactionId}: lane "${laneName}" is not declared by swimlanes[...]`);
        }
        return this.findLane(laneName, '', scope, `Interaction ${interactionId}`);
      }
      if (scope.lane) return scope.lane;
      // notinlane: when exactly one partition remains, the action belongs to it.
      for (const ex of scope.excludes) {
        const remaining = ex.group.lanes.filter((id) => !ex.names.includes(this.partitionById.get(id).label));
        if (remaining.length === 1) return remaining[0];
      }
      return null;
    }

    // ---------------- multi-dimensional partitions ----------------
    // swimlanes["Role": "Customer", "Warehouse"], swimlanes["Phase": "Plan", "Ship"] in one group.
    // An action needs one partition per dimension (inlane / notinlane). Only combinations that
    // are used become partitions: "Role: Warehouse" holds "Phase: Plan" and "Phase: Ship", etc.
    declareDimensions(lanesAttrs, scope) {
      const unnamed = lanesAttrs.find((a) => !a.group || a.object);
      if (unnamed) fail('Several swimlanes[...] in one group are partition dimensions: name each one, e.g. swimlanes["Role": "Customer", "Clerk"], swimlanes["Phase": "Plan", "Ship"]. swimlanes[object] cannot be a dimension.');
      const names = lanesAttrs.map((a) => a.group);
      if (new Set(names).size !== names.length) fail('Two partition dimensions have the same name');
      const set = { parent: scope.lane || null, dims: lanesAttrs.map((a) => ({ name: a.group, lanes: a.names })), cells: new Map(), made: [] };
      set.dims.forEach((dim, i) => { dim.ids = dim.lanes.map((_, j) => 'd' + (i+1) + '-p' + (j+1)); });
      this.dimensionSets.push(set);
      scope.dims = set;
      scope.dimSelected = Object.create(null);
      scope.dimExcluded = Object.create(null);
    }

    /** The dimension an inlane/notinlane name belongs to, or null when it is not a dimension name. */
    dimensionOf(scope, group, name, what) {
      if (!scope.dims) return null;
      const dims = scope.dims.dims;
      if (group) {
        const dim = dims.find((d) => d.name === group);
        if (!dim) return null;
        if (!dim.lanes.includes(name)) fail(`${what}: dimension "${group}" has no partition "${name}"`);
        return dim;
      }
      const hits = dims.filter((d) => d.lanes.includes(name));
      if (hits.length > 1) fail(`${what}["${name}"] is ambiguous: it is in dimensions ${hits.map((d) => `"${d.name}"`).join(' and ')}. Write ${what}["${hits[0].name}": "${name}"].`);
      return hits[0] || null;
    }

    dimensionLane(scope, laneName, interactionId) {
      const set = scope.dims;
      const chosen = Object.assign(Object.create(null), scope.dimSelected);
      if (laneName) {
        const hits = set.dims.filter((d) => d.lanes.includes(laneName));
        if (hits.length !== 1) fail(`Interaction ${interactionId}: lane "${laneName}" ${hits.length ? 'is in several dimensions' : 'is not a partition of any dimension'}`);
        if (chosen[hits[0].name] && chosen[hits[0].name] !== laneName) fail(`Interaction ${interactionId}: lane "${laneName}" conflicts with inlane["${hits[0].name}": "${chosen[hits[0].name]}"]`);
        chosen[hits[0].name] = laneName;
      }
      const path = [];
      for (const dim of set.dims) {
        let lane = chosen[dim.name];
        if (!lane) {
          const left = dim.lanes.filter((l) => !(scope.dimExcluded[dim.name] || []).includes(l));
          if (left.length !== 1) fail(`Interaction ${interactionId}: choose a partition of dimension "${dim.name}" with inlane["${dim.name}": ...]`);
          lane = left[0];
        }
        if ((scope.dimExcluded[dim.name] || []).includes(lane)) fail(`Interaction ${interactionId}: placed in "${lane}" but notinlane excludes it`);
        path.push([dim, lane]);
      }
      let parent = set.parent;
      const key = [];
      for (const [dim, lane] of path) {
        key.push(lane);
        const k = key.join('\u0000');
        if (!set.cells.has(k)) {
          const p = this.addPartition(`${dim.name}: ${lane}`, parent);
          p.order = path.slice(0, key.length).map(([d, l]) => d.lanes.indexOf(l));
          set.cells.set(k, p.id);
          set.made.push(p);
        }
        parent = set.cells.get(k);
      }
      this.partitionById.get(parent).axes = path.map(([dim, lane]) => dim.ids[dim.lanes.indexOf(lane)]);
      return parent;
    }

    /** Put the partitions of each dimension set in declaration order (they were made on first use). */
    orderDimensionPartitions() {
      for (const set of this.dimensionSets) {
        if (!set.made.length) continue;
        const ids = new Set(set.made.map((p) => p.id));
        const parts = this.model.partitions;
        const first = parts.findIndex((p) => ids.has(p.id));
        const sorted = [...set.made].sort((a, b) => {
          for (let i = 0; i < Math.min(a.order.length, b.order.length); i++) if (a.order[i] !== b.order[i]) return a.order[i] - b.order[i];
          return a.order.length - b.order.length;
        });
        const rest = parts.filter((p) => !ids.has(p.id));
        rest.splice(first, 0, ...sorted);
        this.model.partitions = rest;
        for (const p of sorted) delete p.order;
      }
    }

    ordered(ast, parts) {
      const source = ast.strictSource;
      const flows = [];
      const result = parts.reduce((left, right) => {
        const start = this.model.edges.length;
        const joined = this.seq(left, right);
        flows.push(...this.model.edges.slice(start).map(e => e.id));
        return joined;
      });
      if (source) {
        const id = source.operator + '@' + source.offset;
        (this.model.strictSequences ||= []).push({ id, ...source, flows,
          operands: parts.map((p, index) => ({
            id: id + '#' + index, entry: p.entry, exits: p.exits.map(x => x.ref), members: [...p.nodes]
          }))
        });
      }
      return result;
    }

    // ---------------- AST dispatch ----------------
    build(ast, scope) {
      switch (ast.type) {
        case 'continue': return this.empty();
        case 'terminate': return this.terminal(scope);
        case 'prefix': return this.ordered(ast, [this.single(this.interaction(ast.id, scope)), this.build(ast.next, scope)]);
        case 'sequence': return this.ordered(ast, ast.branches.map(b => this.build(b, scope)));
        case 'alt': case 'par': case 'fork': return this.branch(ast, scope);
        case 'join': return this.single(this.addNode('join', '', ast.cond ? { joinSpec: ast.cond } : {}, scope));
        case 'ref': {
          const d = this.ctx.interactions[ast.name];
          const label = typeof d === 'string' ? d : (d && d.label) || ast.name;
          return this.single(this.addNode('call', label, { ref: ast.name }, scope));
        }
        case 'raise': {
          const node = this.addNode('raise', `raise ${ast.name}`, { exception: ast.name }, scope);
          node.valuePinId = node.id + '.in.exception';
          node.pins = [{ id: node.valuePinId, name: 'exception', type: ast.name, dir: 'in', role: 'value' }];
          const f = this.single(node);
          f.exits = [];
          return f;
        }
        case 'loop': return this.loop(ast, scope);
        case 'group': return this.group(ast, scope);
        default: return fail(`Unknown AST node "${ast.type}"`);
      }
    }

    terminal(scope) {
      const f = this.single(this.addNode(scope.activityFinal ? 'activityFinal' : 'flowFinal', '', {}, scope));
      f.exits = [];
      return f;
    }

    branch(ast, scope) {
      const isAlt = ast.type === 'alt';
      const explicitFork = ast.type === 'fork';
      const parts = ast.branches.map((b) => this.build(b, scope));
      const head = this.addNode(isAlt ? 'decision' : 'fork', '', {}, scope);
      const continuing = [];
      const trees = [];
      const nodes = [head.id];
      const regions = [];
      parts.forEach((f, i) => {
        let guard;
        if (isAlt) {
          const entryNode = f.entry && this.nodeById.get(f.entry);
          const g = ast.guards[i] || (entryNode && entryNode.guard) || '';
          guard = g ? `[${stripBrackets(g)}]` : undefined;
        }
        if (f.empty) {
          trees.push(null);
          continuing.push({ ref: head.id, guard, route: 'bypass', bypass: `${head.id}#${i}` });
          return;
        }
        if (f.pending) fail('A fork(...) inside an alt/par branch must be joined inside that branch.');
        this.addEdge(head.id, f.entry, { guard });
        trees.push(f.tree);
        nodes.push(...f.nodes);
        regions.push(...f.regions);
        continuing.push(...f.exits);
      });
      if (isAlt && ast.guards.length === 0 && parts.length > 1 && !parts.some((f) => f.entry && this.nodeById.get(f.entry) && this.nodeById.get(f.entry).guard)) {
        this.warn('alt without guards: the decision is drawn without guard labels (add alt [cond1, cond2] or "guard" in the definitions).');
      }
      let tail = null;
      let exits = continuing;
      if (!explicitFork) {
        if (ast.type === 'par' && continuing.length < parts.length) {
          this.warn('par: a branch that terminates (0 / ◉) is not synchronised; only the continuing branches meet at the join.');
        }
        if (continuing.length >= 2) {
          tail = this.addNode(isAlt ? 'merge' : 'join', '', {}, scope);
          nodes.push(tail.id);
          this.connect(continuing, tail.id);
          exits = [{ ref: tail.id }];
        }
      }
      // Capture membership while the PA operands are still separate, before layout.
      (this.model.branchGroups ||= []).push({
        kind: ast.type, head: head.id, tail: tail?.id,
        operands: parts.map((part, index) => ({
          id: head.id + '#' + index, entry: part.entry, members: [...part.nodes],
          exits: part.exits.map(exit => exit.ref),
        })),
      });
      return {
        tree: { t: 'branch', head: head.id, tail: tail && tail.id, branches: trees },
        entry: head.id, exits, pending: explicitFork && exits.length > 1, nodes, regions
      };
    }

    loop(ast, scope) {
      this.model.hasLoop = true;
      const body = this.build(ast.body, scope);
      if (body.empty) fail('A loop body must contain at least one action.');
      if (!body.exits.length) fail('The loop body always terminates, so it can never repeat. End the body with C.');
      if (body.pending) fail('A fork(...) inside a loop must be joined inside the loop body.');
      const merge = this.addNode('merge', '', {}, scope);
      const decision = this.addNode('decision', '', {}, scope);
      this.addEdge(merge.id, decision.id);
      const cond = ast.cond ? stripBrackets(ast.cond) : 'repeat';
      const loopBounds = {};
      if (ast.min != null) loopBounds.min = ast.min;
      if (ast.max != null) loopBounds.max = ast.max;
      this.addEdge(decision.id, body.entry, {
        guard: '[' + cond + ']', loopBounds, constraint: loopBoundLabel(loopBounds),
      });
      // Record both arms before the enclosing sequence supplies the exit target.
      (this.model.branchGroups ||= []).push({
        kind: 'loop', head: decision.id, tail: merge.id,
        operands: [
          { id: decision.id + '#body', entry: body.entry, members: [...body.nodes], exits: body.exits.map(x => x.ref) },
          { id: decision.id + '#exit', entry: null, members: [], exits: [] }
        ]
      });
      this.connect(body.exits.map((x) => ({ ...x, route: 'loopBack' })), merge.id);
      return {
        tree: { t: 'loop', merge: merge.id, decision: decision.id, body: body.tree },
        entry: merge.id, exits: [{ ref: decision.id, guard: '[else]', route: 'loopExit' }], pending: false,
        nodes: [merge.id, decision.id, ...body.nodes], regions: body.regions
      };
    }

    // ---------------- attributed groups ----------------
    group(ast, outer) {
      const scope = {
        ...outer,
        groups: [...outer.groups],
        excludes: [...outer.excludes],
        dimSelected: outer.dimSelected ? Object.assign(Object.create(null), outer.dimSelected) : outer.dimSelected,
        dimExcluded: outer.dimExcluded ? Object.assign(Object.create(null), outer.dimExcluded) : outer.dimExcluded
      };
      const lanesAttrs = ast.attrs.filter((a) => a.kind === 'swimlanes');
      if (scope.dims && lanesAttrs.length) fail('swimlanes[...] inside multi-dimensional partitions are not supported; declare every dimension in the same group.');
      const dimensionNames = new Set(lanesAttrs.map((a) => a.group));
      // Resolve an enclosing ordinary partition before declaring dimensions, so the
      // dimension set keeps that partition as its parent.
      if (lanesAttrs.length > 1) for (const at of ast.attrs.filter((a) => a.kind === 'inlane' && a.group && !dimensionNames.has(a.group))) {
        if (at.names.length !== 1) fail('inlane[...] with several partitions (multiple membership) is not supported; give one partition.');
        scope.lane = this.findLane(at.names[0], at.group, scope, 'inlane');
      }
      if (lanesAttrs.length > 1) this.declareDimensions(lanesAttrs, scope);
      else for (const at of lanesAttrs) {
        let names = at.names;
        if (at.object) {
          names = [];
          scope.objectLanes = new Set();
          for (const d of Object.values(this.ctx.interactions)) {
            const key = d?.receiverRoleId || d?.lane;
            if (key && !names.includes(key)) names.push(key);
            if (d?.receiverRoleId) scope.objectLanes.add(key);
          }
          if (!names.length) fail('swimlanes[object] needs "lane" values in the interaction definitions.');
        }
        const parent = at.group ? this.addPartition(at.group, scope.lane).id : scope.lane;
        const lanes = names.map((name) => this.addPartition(name, parent).id);
        if (at.object) for (const id of lanes) {
          const p = this.partitionById.get(id);
          p.objectDerived = true;
          if (scope.objectLanes.has(p.label)) p.roleId = p.label;
        }
        scope.groups.push({ name: at.group, lanes });
      }
      for (const at of ast.attrs.filter((a) => a.kind === 'inlane')) {
        if (!at.names.length || (scope.dims && at.names.length !== 1)) fail('Choose one lane per dimension.');
        if (lanesAttrs.length > 1 && at.group && !dimensionNames.has(at.group)) continue;
        const dim = this.dimensionOf(scope, at.group, at.names[0], 'inlane');
        if (dim) {
          if ((scope.dimExcluded[dim.name] || []).includes(at.names[0])) fail(`inlane and notinlane name the same partition "${at.names[0]}"`);
          if (scope.dimSelected[dim.name] && scope.dimSelected[dim.name] !== at.names[0]) fail(`inlane selects both "${scope.dimSelected[dim.name]}" and "${at.names[0]}" in dimension "${dim.name}"`);
          scope.dimSelected[dim.name] = at.names[0];
          continue;
        }
        const assigned = at.names.map(name => this.findLane(name, at.group, scope, 'inlane'));
        scope.assignments = [...new Set([...(scope.assignments || []), ...assigned])];
        scope.lane = assigned[0];
      }
      for (const at of ast.attrs.filter((a) => a.kind === 'notinlane')) {
        const dimNames = at.names.map((name) => this.dimensionOf(scope, at.group, name, 'notinlane'));
        if (dimNames.some(Boolean)) {
          scope.dimExcluded = Object.assign(Object.create(null), scope.dimExcluded);
          at.names.forEach((name, i) => {
            const dim = dimNames[i];
            if (!dim) fail(`notinlane: unknown partition "${name}"`);
            if (scope.dimSelected[dim.name] === name) fail(`inlane and notinlane name the same partition "${name}"`);
            scope.dimExcluded[dim.name] = [...(scope.dimExcluded[dim.name] || []), name];
          });
          continue;
        }
        const group = [...scope.groups].reverse().find((g) => !at.group || g.name === at.group);
        if (!group) fail('notinlane[...] needs an enclosing swimlanes[...]');
        for (const name of at.names) this.findLane(name, at.group, scope, 'notinlane');
        if (scope.lane && at.names.includes(this.partitionById.get(scope.lane).label)) fail('inlane and notinlane name the same partition');
        scope.excludes.push({ group, names: at.names });
      }
      if (ast.attrs.some((a) => a.kind === 'activityFinal')) scope.activityFinal = true;

      let body = this.build(ast.body, scope);
      for (const at of ast.attrs) {
        if (at.kind === 'interrupt' || at.kind === 'accept') body = this.events(body, at, scope);
        else if (at.kind === 'catch') body = this.catches(body, at, scope);
      }
      for (const ex of scope.excludes) {
        for (const id of body.nodes) {
          const n = this.nodeById.get(id);
          if (n.lane && ex.group.lanes.includes(n.lane) && ex.names.includes(this.partitionById.get(n.lane).label)) {
            fail(`${n.label || n.id} is placed in "${this.partitionById.get(n.lane).label}" but notinlane excludes it`);
          }
        }
      }
      return body;
    }

    /** interrupt[e: handler] (interruptible region) and accept[e: handler]. */
    events(body, at, scope) {
      const interrupt = at.kind === 'interrupt';
      if (body.empty) fail(`${at.kind}[...] needs a body with at least one action`);
      if (body.pending) fail(`A fork(...) inside ${at.kind}[...] must be joined first`);
      const triggers = [];
      const nodes = [...body.nodes];
      const regions = [...body.regions];
      let exits = [...body.exits];
      const accepts = [];
      const wide = [];
      for (const h of at.handlers) {
        if (interrupt && this.regionConditions && Object.hasOwn(this.regionConditions, h.event)) {
          const conditionId = this.regionConditions[h.event];
          if (this.usedConditions.has(h.event)) fail('Ambiguous region trigger: ' + h.event);
          if (typeof conditionId !== 'string' || !conditionId.trim()) fail('Missing region condition ID');
          this.usedConditions.add(h.event);
          const handler = this.build(h.body, scope);
          if (handler.empty || handler.pending) fail('A region condition needs a complete handler');
          nodes.push(...handler.nodes);
          regions.push(...handler.regions);
          exits.push(...handler.exits);
          wide.push({ event: h.event, conditionId, target: handler.entry });
          triggers.push({ handler: handler.tree });
          continue;
        }
        const accept = this.interaction(h.event, scope, 'accept');
        accepts.push(accept.id);
        const handler = this.build(h.body, scope);
        if (handler.pending) fail(`A fork(...) in the ${at.kind} handler must be joined`);
        if (handler.empty) exits.push({ ref: accept.id, kind: interrupt ? 'interrupt' : 'control' });
        else {
          const edge = this.addEdge(accept.id, handler.entry, { kind: interrupt ? 'interrupt' : 'control' });
          if (this.regionConditions) {
            const refs = this.ctx.options.handlerEvents || {};
            const event = Object.hasOwn(refs, edge.id) ? refs[edge.id] : h.event;
            if (typeof event !== 'string' || !event.trim()) fail('Missing event reference');
            this.usedEvents.add(edge.id);
            if (event !== h.event) accept.label = event;
            edge.handler = { kind: at.kind, event, protectedNodes: [...body.nodes], protectedRegions: [...body.regions] };
            if (interrupt || event !== h.event) edge.handler.triggerNodeId = accept.id;
          }
          exits.push(...handler.exits);
          nodes.push(...handler.nodes);
          regions.push(...handler.regions);
        }
        nodes.push(accept.id);
        triggers.push({ accept: accept.id, handler: handler.empty ? null : handler.tree });
      }
      let region = null;
      if (interrupt) {
        region = this.addRegion('interruptible', '', [...body.nodes, ...accepts], [...body.regions]);
        for (const edge of this.model.edges) {
          if (edge.handler?.kind === 'interrupt' && accepts.includes(edge.source)) edge.interruptRegionId = region.id;
        }
        for (const { event, conditionId, target } of wide) {
          const edge = this.addEdge(region.id, target, { kind: 'interrupt' });
          edge.handler = { kind: 'region', event, conditionId };
          edge.interruptRegionId = region.id;
        }
        regions.push(region.id);
      }
      let tail = null;
      if (exits.length > 1) {
        tail = this.addNode('merge', '', {}, scope);
        nodes.push(tail.id);
        this.connect(exits, tail.id);
        exits = [{ ref: tail.id }];
      }
      return {
        tree: { t: 'events', region: region && region.id, body: body.tree, triggers, tail: tail && tail.id },
        entry: body.entry, exits, pending: false, nodes, regions
      };
    }

    /** catch["E": handler] — protected node, exception handler, exception edge. */
    catches(body, at, scope) {
      if (body.empty) fail('catch[...] needs a protected body with at least one action');
      if (body.pending) fail('A fork(...) inside catch[...] must be joined first');
      const nodes = [...body.nodes];
      const regions = [...body.regions];
      const singleNode = body.tree.t === 'node' && ['action', 'call', 'send', 'accept'].includes(this.kindOf(body.entry));
      let protectedRef, protectedTree;
      if (singleNode) {
        protectedRef = body.entry;
        protectedTree = body.tree;
      } else {
        const r = this.addRegion('structured', '«structured»', [...body.nodes], [...body.regions]);
        regions.push(r.id);
        protectedRef = r.id;
        protectedTree = { t: 'region', region: r.id, body: body.tree };
      }
      const handlers = [];
      for (const h of at.handlers) {
        const f = this.build(h.body, scope);
        if (f.empty) fail(`catch["${h.event}": ...] needs a handler body with at least one action`);
        if (f.pending) fail(`A fork(...) in the "${h.event}" handler must be joined`);
        nodes.push(...f.nodes);
        regions.push(...f.regions);
        const pin = { id: `x.${h.event}.${this.counters.e + 1}`, name: '', type: h.event, dir: 'in', role: 'exception', side: 'left' };
        let target, tree;
        if (f.tree.t === 'node' && isActionLike(this.nodeById.get(f.entry))) {
          const n = this.nodeById.get(f.entry);
          pin.id = `${n.id}.exception.${h.event}`;
          n.pins = [...(n.pins || []), pin];
          target = n.id;
          tree = f.tree;
        } else {
          const r = this.addRegion('structured', '«structured»', [...f.nodes], [...f.regions]);
          pin.id = `${r.id}.exception.${h.event}`;
          r.pins = [pin];
          regions.push(r.id);
          target = r.id;
          tree = { t: 'region', region: r.id, body: f.tree };
        }
        const edge = this.addEdge(protectedRef, target, { kind: 'exception', label: h.event, targetPin: pin.id });
        if (this.regionConditions) {
          const types = this.ctx.options.exceptionTypes || {};
          const type = Object.hasOwn(types, edge.id) ? types[edge.id] : h.event;
          if (typeof type !== 'string' || !type.trim()) fail('Missing exception type');
          this.usedTypes.add(edge.id);
          edge.handler = { kind: 'catch', event: h.event };
          edge.label = pin.type = type;
        }
        handlers.push({ tree, target, continues: f.exits.length > 0 });
      }
      // The protected node completes normally if its body continues, or if a handler finishes
      // (UML: the handler's completion stands in for the protected node). When the body and
      // every handler terminate, nothing can follow the catch.
      const continues = body.exits.length > 0 || handlers.some((h) => h.continues);
      return {
        tree: { t: 'catch', protected: protectedTree, protectedRef, handlers },
        entry: protectedRef, exits: continues ? [{ ref: protectedRef }] : [], pending: false, nodes, regions
      };
    }

    // ---------------- whole diagram ----------------
    finish(ast) {
      const scope = { lane: null, groups: [], excludes: [], activityFinal: false };
      const main = this.build(ast, scope);
      const initial = this.single(this.addNode('initial', '', {}, null));
      let whole = this.seq(initial, main);
      // A standalone fork with bare action targets has no implicit join,
      // final or continuation. Keep its leaves open. A following process
      // still needs an explicit join, enforced by seq above.
      const openFork = ast.type === 'fork' && ast.branches.every(b =>
        b.type === 'prefix' && b.next.type === 'continue' && !b.strictSource);
      if (whole.pending && !openFork) {
        fail('The diagram ends with unsynchronised fork branches. Add ">> join" or end every branch with 0.');
      }
      if (whole.exits.length && !openFork) {
        // Top-level continuation (C / ©) continues into the enclosing process. The assignment
        // says it must not be drawn as a final node, so the open flow ends in a labelled
        // UML connector instead of an Activity Final.
        whole = this.seq(whole, this.single(this.addNode('connector', 'C', { continuation: true }, null)));
      }
      if (this.regionConditions) {
        // Only permute complete handler bodies within the same protected scope.
        const bindings=this.ctx.options.catchTargets;
        if (bindings) {
          const catches=this.model.edges.filter(e=>e.handler?.kind==='catch');
          const targets=new Map(catches.map(e=>[e.target,{source:e.source,pin:e.targetPin}]));
          const used=new Set();
          for (const id of Object.keys(bindings)) if (!this.usedTypes.has(id)) fail('Unknown catch edge');
          for (const e of catches) {
            const target=Object.hasOwn(bindings,e.id) ? bindings[e.id] : e.target;
            const match=targets.get(target);
            if (!match || match.source!==e.source || used.has(target)) fail('Invalid or duplicate catch target');
            used.add(target);
            e.target=target;
            e.targetPin=match.pin;
            const owner=this.nodeById.get(target) || this.model.regions.find(r=>r.id===target);
            owner.pins.find(p=>p.id===match.pin).type=e.label;
          }
        }
        for (const id of Object.keys(this.ctx.options.handlerEvents || {})) {
          if (!this.usedEvents.has(id)) fail('Unknown accept edge: ' + id);
        }
        for (const event of Object.keys(this.regionConditions)) {
          if (!this.usedConditions.has(event)) fail('Unknown interrupt event: ' + event);
        }
        for (const id of Object.keys(this.ctx.options.exceptionTypes || {})) {
          if (!this.usedTypes.has(id)) fail('Unknown exception edge: ' + id);
        }
      }
      this.model.layoutTree = whole.tree;
      this.resolveInlineObjectFlows();
      this.bindInteractionGuards();
      this.addMetadataObjectFlows();
      this.addMetadataNotes();
      if (this.dimensionSets.length === 1) this.model.axes = this.dimensionSets[0].dims;
      this.orderDimensionPartitions();
      this.checkPartitions();
      return this.model;
    }

    /** Edges touching an object node become object flows; attach them to matching pins. */
    resolveInlineObjectFlows() {
      for (const e of this.model.edges) {
        const a = this.nodeById.get(e.source), b = this.nodeById.get(e.target);
        if (!a || !b || (!isObjectLike(a) && !isObjectLike(b))) continue;
        if (e.kind !== 'control') continue;
        e.kind = 'object';
        e.flowStyle = 'inline';
        const [action, object, dir, field] = isObjectLike(b) ? [a, b, 'out', 'sourcePin'] : [b, a, 'in', 'targetPin'];
        const pins = (action.pins || []).filter((p) => p.dir === dir && p.role !== 'exception' && p.role !== 'value');
        if (!pins.length) continue; // shorthand notation: object flow straight to the action
        const key = (s) => String(s || '').toLowerCase();
        const byName = pins.filter((p) => key(p.name) === key(object.label) || key(p.name) === key(object.interaction) || (p.type && key(p.type) === key(object.type || object.label)));
        const chosen = byName.length === 1 ? byName[0] : pins.length === 1 ? pins[0] : null;
        if (!chosen) {
          fail(`${action.label}: cannot tell which ${dir === 'out' ? 'output' : 'input'} pin carries "${object.label}" (pins: ${pins.map((p) => p.name).join(', ')}). Name one pin "${object.label}".`);
        }
        e[field] = chosen.id;
      }
    }

    /** Apply interaction defaults once control and inline object edges are distinguishable. */
    bindInteractionGuards() {
      const incoming = new Map();
      for (const edge of this.model.edges) {
        if (edge.kind !== 'control') continue;
        const edges = incoming.get(edge.target) || [];
        edges.push(edge);
        incoming.set(edge.target, edges);
      }
      for (const node of this.model.nodes) {
        if (!node.guard) continue;
        const edges = incoming.get(node.id) || [];
        if (edges.length !== 1) {
          throw new BuildError(`Interaction ${node.interaction}: guard needs one incoming control edge (found ${edges.length}).`, {
            code: 'INVALID_CONDITION_REFERENCE', path: `$.context.interactions.${node.interaction}.guard`,
          });
        }
        // Preserve explicit alt / loop / exit labels and guards already resolved by the branch.
        edges[0].guard ??= `[${stripBrackets(node.guard)}]`;
      }
    }

    nodeForInteraction(ref, what, field) {
      const list = this.byInteraction.get(ref);
      if (list && list.length) {
        if (list.length > 1) {
          const message = `${what}: interaction ${ref} occurs ${list.length} times; its first occurrence is used.`;
          this.warn(message);
          (this.model.diagnostics ??= []).push({
            code: 'AMBIGUOUS_INTERACTION_OCCURRENCE', path: `$.context.${what}.${field}`, interaction: ref, message,
          });
        }
        return this.nodeById.get(list[0]);
      }
      if (this.nodeById.has(ref)) return this.nodeById.get(ref);
      return fail(`${what}: "${ref}" is not an interaction used in the process algebra`);
    }

    findPin(node, name, dir, what) {
      if (!name) {
        const pins = (node.pins || []).filter((p) => p.dir === dir && !p.role);
        if (pins.length === 1) return pins[0];
        return fail(`${what}: ${node.label} needs "${dir === 'out' ? 'fromPin' : 'toPin'}" (${pins.length} ${dir === 'out' ? 'output' : 'input'} pins)`);
      }
      const pin = (node.pins || []).find((p) => p.dir === dir && p.name === name);
      if (!pin) {
        const have = (node.pins || []).filter((p) => p.dir === dir).map((p) => p.name);
        fail(`${what}: ${node.label} has no ${dir === 'out' ? 'output' : 'input'} pin "${name}" (declared: ${have.join(', ') || 'none'}). Declare it in "${dir === 'out' ? 'outputs' : 'inputs'}".`);
      }
      return pin;
    }

    addMetadataObjectFlows() {
      this.ctx.objectFlows.forEach((flow, i) => {
        const what = `objectFlows[${i}]`;
        if (!flow || typeof flow !== 'object') fail(`${what} must be an object`);
        const from = this.nodeForInteraction(flow.from, what, 'from');
        const to = this.nodeForInteraction(flow.to, what, 'to');
        const outPin = this.findPin(from, flow.fromPin, 'out', what);
        const inPin = this.findPin(to, flow.toPin, 'in', what);
        if (flow.object == null) {
          for (const key of ['name','guard','constraint']) {
            if (flow[key] !== undefined && (typeof flow[key] !== 'string' || !flow[key].trim()))
              fail(what + ': invalid ' + key);
          }
          this.addEdge(from.id, to.id, { kind: 'object', sourcePin: outPin.id, targetPin: inPin.id, flowStyle: 'side',
            rateKind: flow.rateKind, rate: flow.rate, units: flow.units, transformationBehavior: flow.transformationBehavior,
            transformation: flow.transformation,
            label: flow.name, constraint: flow.constraint,
            guard: flow.guard && '[' + stripBrackets(flow.guard) + ']',
            selectionBehavior: flow.selectionBehavior, weight: flow.weight, probability: flow.probability });
          return;
        }
        if (flow.transformationBehavior !== undefined || flow.transformation !== undefined) {
          fail(`${what} requires a transformation binding on a direct object flow or an individual edge`);
        }
        const spec = typeof flow.object === 'string' ? { label: flow.object } : flow.object;
        const kind = KIND_ALIASES[spec.kind] || spec.kind || 'object';
        if (!OBJECT_KINDS.includes(kind)) fail(`${what}: object kind must be one of ${OBJECT_KINDS.join(', ')}`);
        const props = { placement: 'side', objectFlowOf: [from.id, to.id] };
        if (spec.type) props.type = spec.type;
        if (spec.state) props.state = spec.state;
        const obj = this.addNode(kind, spec.label || outPin.name, props, { lane: from.lane || null });
        this.addEdge(from.id, obj.id, { kind: 'object', sourcePin: outPin.id, flowStyle: 'side' });
        this.addEdge(obj.id, to.id, { kind: 'object', targetPin: inPin.id, flowStyle: 'side' });
      });
    }

    addMetadataNotes() {
      this.ctx.notes.forEach((note, i) => {
        if (!note || typeof note.text !== 'string' || !note.text.trim()) fail(`notes[${i}] needs a "text"`);
        const attachTo = note.attachTo ? this.nodeForInteraction(note.attachTo, `notes[${i}]`, 'attachTo').id : undefined;
        this.model.notes.push({ id: this.nextId('q'), text: note.text, attachTo });
      });
    }

    checkPartitions() {
      const parts = this.model.partitions;
      if (!parts.length) {
        if (this.model.nodes.some((n) => n.lane)) fail('Lanes are assigned but no swimlanes[...] are declared');
        return;
      }
      for (const n of this.model.nodes) {
        const lane = n.lane && this.partitionById.get(n.lane);
        if (lane && lane.children.length) {
          if (isActionLike(n) || isObjectLike(n)) fail(`${n.label}: partition "${lane.label}" is divided into ${lane.children.map((c) => this.partitionById.get(c).label).join(', ')}; choose one with inlane[...]`);
          delete n.lane;
        }
        if (!n.lane && (isActionLike(n) || (isObjectLike(n) && n.placement !== 'side'))) {
          fail(`${n.label}: every action must be inside a partition when swimlanes are used (use inlane[...] or "lane" in its definition)`);
        }
      }
      for (const p of parts) delete p.children;
    }
  }

  // An empty record identifies the loop body edge even without explicit bounds.
  function loopBoundLabel(bounds) {
    if (!bounds || typeof bounds !== 'object' || Array.isArray(bounds) ||
        Object.keys(bounds).some(key => key !== 'min' && key !== 'max')) fail('Invalid loop bounds');
    const { min, max } = bounds;
    if (min === undefined && max === undefined) return '';
    const valid = n => Number.isSafeInteger(n) && n >= 0;
    if (!valid(max) ||
        (min !== undefined && (!valid(min) || min > max))) fail('Invalid loop bounds');
    return '{' + (min === undefined ? '' : 'min = ' + min + ', ') + 'max = ' + max + '}';
  }

  AD.loopBoundLabel = loopBoundLabel;

  function buildActivityDiagram(ast, context) {
    return new Builder(context).finish(ast);
  }

  AD.BuildError = BuildError;
  AD.parseInteractionPin = parsePin;
  AD.buildActivityDiagram = buildActivityDiagram;
  AD.kinds = { ACTION_KINDS, OBJECT_KINDS, CONTROL_KINDS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
