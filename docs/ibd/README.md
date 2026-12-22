# Internal Block Diagrams from the Structure Library (Groups Q / T / L)

The IBD is **generated** from the canonical M/N/S structure library (`src/bdd/structureModel.mjs`, edited through
`src/bdd/integration.mjs`). Choosing a block draws its internal structure even if nobody drew it before. The drawing is
always derived (`generateIbd(toIbdModel(lib), view)`): saving, discarding the geometry and regenerating gives the same
parts, ports, connectors and bindings.

There is **one** authority. This task adds no second library or file format: every structural edit goes through the
existing validated APIs (`editFeature`, `transact`, `editIBDContext`, `editPortSide`), uses the shared undo history,
and is saved in the project with the rest of the library (`B.write` / `B.read`).

| Layer | File | Holds |
| :--- | :--- | :--- |
| Adapter | `src/ibd/canonical.ts` | `toIbdModel(lib)` (read model), view ⇄ `ibdContexts` mapping, all IBD edits as canonical edits, composition-cycle guard |
| Derived read model | `src/ibd/derived/types.ts`, `queries.ts` | records rebuilt from the library on every change (never saved): inheritance and redefinition, qualified names, effective flow directions, impact reports |
| View | `src/ibd/derived/view.ts` | presentation only: hidden / expanded occurrences, compartments, positions, port sides, bends, label offsets |
| Generation | `src/ibd/derived/generate.ts` | scene: parts, ports by role path, nested parts and ports, connectors with collapse fallback, item flows, interfaces; automatic layout, orthogonal routing |
| Presentation edits | `src/ibd/derived/edits.ts` | hide / show, expand, compartments, move part / port / label, bends, pin layout |
| Drawing | `src/ibd/derived/IbdSceneDrawing.tsx` | SVG notation and SVG export |
| Workspace | `src/ui/mns/SharedIbdEditor.tsx` | the shared IBD tab (replaces the earlier read-mostly `SharedIBD` in `SharedWorkspaces.jsx`) |

The independent legacy IBD (`InternalBlockWorkspace`, *Use independent legacy IBD*) is unchanged.

## Identity: definition, role and displayed occurrence

`Sensor` is a type (`B2`). `left` and `right` are properties of `Station` typed by `B2` (`R1`, `R2`). `Sensor.data` is
**one** port declaration (`P1`); its two appearances are the occurrence paths `R1/P1` and `R2/P1`. Connector ends store
IDs (`roleId` + `portPath`), never names or coordinates.

- Renaming `P1` (from either appearance) renames the declaration: both labels follow, no connector changes.
- Moving one port occurrence stores a side / offset for that path in that view only.
- Adding a port to a part's type shows it on every part of that type.
- A block cannot contain itself as a part, directly, through nested parts or through inheritance (a reference may).

## Storage in the canonical library

Nothing new is added at the top level. IBD data lives in `ibdContexts` records, and the existing fields keep their
meaning:

| Field | Meaning |
| :--- | :--- |
| `subjectId`, `connectors[]`, `partGeometry`, `portSides` | as defined by M/N/S; top-level port sides keep the `port:["R1",["P1"]]` key format |
| `connectors[].source / target.rolePath` | *(added)* full role path when an end is inside a nested part; `roleId` stays the first role. `projectIBD` validates such ends and leaves them out of its v1 projection |
| `connectors[].name / kind / typeId / directed`, end `multiplicity / role` | *(added, optional)* connector name, binding kind, association type, declared direction, end details |
| `connectors[].itemFlows[]` | *(added)* `{id, sourceEnd (0 / 1), conveyedIds[], itemProperty?}`; validated (unique id, end 0 / 1, conveyed types exist) |
| `name, hidden, expanded, compartments, portGeometry, bends, labels` | *(added)* view presentation; whitelisted in `editIBDContext` (`IBD_CONTEXT_KEYS`) |
| port features `providedInterfaceIds`, `requiredInterfaceIds` | *(added, optional)* provided / required interfaces |

Contexts written before this change have none of the added keys and generate normally. Connectors owned by a nested
part's type are stored in that type's own context (created on first use), so they appear in every use of the type.

Changes to `src/bdd/integration.mjs` are limited to the `IBD_CONTEXT_KEYS` whitelist, the nested-end resolver and
item-flow validation inside `projectIBD`; all M/N/S node suites and both of their browser tests still pass.

## Using the workspace (Internal Block Diagram tab)

- Load or build the library in the BDD tab, then open the IBD tab. **Context block** + **Generate shared IBD** creates a
  view for any block; **IBD view** switches views (each view has its own geometry and hidden / expanded state).
- **Add Part / Add Reference / Add Value**, then click inside the frame or an expanded part (the property is declared on
  that part's type). **New part type** picks the type; *automatic* picks one that cannot create a cycle.
- **Add Connector**: click two parts or ports; the connector is owned by their deepest common expanded part. Click order
  never sets a direction.
- Selecting a **part**: role name, type, shared type name, multiplicity, default value, Expand / Collapse, Add Part Port,
  Open Type IBD, compartments, interaction uses, Hide in View, Remove Role.
- Selecting a **port**: name, type, kind (ordinary / «proxy» / «full»), conjugated, multiplicity, side (this occurrence
  only), provided / required interfaces, effective flows, flow properties, Expand Ports, Hide in View, Delete Declaration.
- Selecting a **connector**: name, kind, association type, directed, each end's role and multiplicity, Reconnect End 1 / 2
  (the connector keeps its ID and item flows), item flows, Clear Bends, delete.
- Drag parts, port occurrences, connector bends and labels. **Regenerate Layout** discards this view's geometry,
  **Pin Layout** stores the automatic positions. **Delete** (or Backspace, ignored while typing) always lists what will
  be removed or changed and waits for **Confirm**. **Undo / Redo shared edit** use the shared history.
  **Export IBD SVG** writes a clean drawing; **Save derived IBD JSON** writes `projectIBD`.

## Inventory (task pages 4–6) with evidence

Evidence: **S** `tests/shared/ibdShared.test.ts` (20 tests on `fixtures/integration/station.json`), **V**
`tests/shared/ibdSvg.test.ts`, **W** `tests/integration/ibd-task.browser.mjs` (this task, in the browser),
**I** `tests/integration/workspace.browser.mjs` (M/N/S integration test, unchanged, passes).

### Context, properties and hierarchy

| Feature | Data | Library | Draw | Edit | Evidence |
| :--- | :---: | :---: | :---: | :---: | :--- |
| IBD frame and title | Yes | Yes | Yes | Yes | S worked example, persistence (`ibd [block] Station [Wiring]`) |
| Context selection | Yes | Yes | Yes | Yes | Context block, Open Type IBD, several views (S "hides right.samples in one view only") |
| Part property | Yes | Yes | Yes | Yes | S, W (add, rename), I |
| Reference property | Yes | Yes | Yes (dashed) | Yes | S composition-cycle test; Add Reference |
| Value property | Yes | Yes | Yes | Yes | S compartment `sampleRate : Frequency [Hz]`; Add Value, Default value |
| Multiplicity | Yes | Yes | Yes | Yes | Multiplicity field (`bounds`) |
| Nested parts | Yes | Yes | Yes | Yes | S "boundary and nesting" (expand, collapse, move keeps contents) |
| Inherited features | Yes | Yes | Yes | Yes | S "shows inherited ports of a specialized type" |
| Property-specific type | Yes (`localTypeId`) | Yes | Yes (`[Base]`) | No | read from the library; no dedicated control |
| Bound reference | Yes (`boundPath`) | Yes | Yes (`= path`) | No | drawn as text; no binding line |
| Actor part | Yes | Yes | Yes («actor») | Yes | keyword, not a stick figure |
| Compartments | Yes | Yes | Yes | Yes | S nesting test; values / operations / constraints / behaviors |
| Unnamed role | No | No | Yes | No | canonical features require a name |

### Ports, interfaces and flow properties

| Feature | Data | Library | Draw | Edit | Evidence |
| :--- | :---: | :---: | :---: | :---: | :--- |
| Boundary port | Yes | Yes | Yes | Yes | S nesting test (`power`); Add Boundary Port |
| Part port | Yes | Yes | Yes | Yes | S worked example (`R1/P1`, `R2/P1`), unused port on both sensors |
| Name and type | Yes | Yes | Yes | Yes | S, W rename P1 |
| Proxy / full port | Yes | Yes | Yes | Yes | S "full / proxy kinds …" |
| Conjugation | Yes | Yes | Yes (`~`) | Yes | S effective directions reversed |
| Nested ports | Yes | Yes | Yes | Yes | ports owned by the port and of its type; Expand Ports |
| Provided / required interface | Yes | Yes | Yes (ball / socket) | Yes | S "full / proxy kinds, provided / required interfaces …" |
| Flow properties | Yes | Yes | Yes | Yes | S effective flows; Add flow property |
| Port side | Yes | Yes | Yes | Yes | S (`portSides` format, reads `editPortSide`), W, I |
| Port compartments | No | No | No | No | not implemented |

### Connectors, ends and conveyed items

| Feature | Data | Library | Draw | Edit | Evidence |
| :--- | :---: | :---: | :---: | :---: | :--- |
| Basic connector | Yes | Yes | Yes | Yes | S, W, I |
| Endpoint choices | Yes | Yes | Yes | Yes | part–part (W), part–port, port–port, boundary ports (S) |
| Delegation to a nested port | Yes | Yes | Yes | Yes | S "connects a context port to a nested port …" |
| Dangling nested end rejected | Yes | Yes | — | — | S "rejects a nested endpoint that does not resolve" |
| Name, type, binding, direction | Yes | Yes | Yes | Yes | connector inspector; direction only when declared |
| Reconnect end | Yes | Yes | Yes | Yes | S "reconnecting the left end keeps the connector ID and flows" |
| Item flows | Yes | Yes | Yes | Yes | S worked example (3 markers, Reset only on wire1), W |
| Item property | Yes | Yes | Yes | Yes | Item property field |
| Notes and comments | No | No | No | No | the canonical library has no comment records yet |

### Acceptance tests (task page 9)

| Test | Evidence |
| :--- | :--- |
| Generate and rebuild | S "generates 3 parts …", "renaming P1 …", "hides right.samples …", "an unused port …", "regenerates the same structure …", "reconnecting …"; W |
| Boundary and nesting | S "connects a context port to a nested port …", "stores a connection made inside an expanded part …", "stops expansion …" |
| Types and contracts | S "resolves effective directions …", "full / proxy kinds, provided / required interfaces …" |
| Behavior links | S "counts interaction uses bound to a role" (from the canonical `uses` table); part inspector lists them. Behavior-first proposals are not implemented |
| Persistence | S "keeps every view field through the canonical writer / reader …", "rejects edits to the context identity"; W (save project, reopen in a clean page); I |
| Delete safety | S remove role / delete port impact; W (Cancel keeps, Confirm removes, Undo restores, Delete while typing ignored) |

## Known restrictions

- Unnamed roles, port compartments and notes are not available (see the tables).
- Property-specific types and bound references are drawn but edited in the BDD / library, not here.
- The browser test `tests/integration/ibd-task.browser.mjs` is run by hand like the other `*.browser.mjs` tests:
  start `npm run dev`, then `node tests/integration/ibd-task.browser.mjs`.
