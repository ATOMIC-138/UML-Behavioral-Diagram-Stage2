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
| Further declarations | `src/ibd/declarations.ts` | bound references, property-specific types, connector properties, association ends, notes, proposals |
| v1 migration | `src/ibd/legacyImport.ts` | import, unresolved names, explicit binding |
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

## Inventory (task pages 4–6): 40 rows with test evidence

Evidence: **S** `tests/shared/ibdShared.test.ts`, **C** `tests/shared/ibdCompletion.test.ts`, **E**
`tests/shared/ibdExample.test.ts` (sample model), **V** `tests/shared/ibdSvg.test.ts`, **W**
`tests/integration/ibd-task.browser.mjs`, **X** `tests/integration/ibd-completion.browser.mjs` (both in the running
app). *Partial* rows are explained under *Known limitations*.

### Context, properties and hierarchy

| # | Feature | Data | Library | Draw | Edit | Evidence |
| :-: | :--- | :-: | :-: | :-: | :-: | :--- |
| 1 | IBD frame and title | Yes | Yes | Yes | Yes | S worked example, persistence (`ibd [block] Station [Wiring]`) |
| 2 | Context selection | Yes | Yes | Yes | Yes | X opens from the BDD; C several views share structure, not geometry |
| 3 | Part property | Yes | Yes | Yes | Yes | S worked example; W add, rename, retype |
| 4 | Unnamed role | Yes | Yes | Yes | Yes | C "unnamed role"; X |
| 5 | Reference property | Yes | Yes | Yes | Yes | C "reference property" (dashed, no composition) |
| 6 | Value property | Yes | Yes | Yes | Yes | C default shared with the BDD, enumeration literal, unit |
| 7 | Multiplicity | Yes | Yes | Yes | Yes | C fixed, optional, ranged, unbounded |
| 8 | Nested parts | Yes | Yes | Yes | Yes | S boundary and nesting |
| 9 | Inherited features | Yes | Yes | Yes | BDD | S inherited ports (`^`); C redefinition. Redefinitions are declared in the BDD |
| 10 | Property-specific type | Yes | Yes | Yes | Yes | C local type and redefined value; X |
| 11 | Bound reference | Yes | Yes | Yes | Yes | C path, multiplicity, rename, rebind, removal; X |
| 12 | Actor part | Yes | Yes | Yes | Yes | C "actor part"; E |
| 13 | Compartments | Yes | Yes | Yes | Yes | C values, parts, references, constraints, behaviors; X |

### Ports, interfaces and flow properties

| # | Feature | Data | Library | Draw | Edit | Evidence |
| :-: | :--- | :-: | :-: | :-: | :-: | :--- |
| 14 | Boundary port | Yes | Yes | Yes | Yes | S nesting (`power`); C delegation |
| 15 | Part port | Yes | Yes | Yes | Yes | S worked example, unused port on both sensors |
| 16 | Name and type | Yes | Yes | Yes | Yes | S, W rename `P1` |
| 17 | Port multiplicity | Yes | Yes | Yes | Yes | C "port multiplicity is independent" |
| 18 | Proxy port | Yes | Yes | Yes | Yes | S worked example labels |
| 19 | Full port | Yes | Yes | Yes | Yes | S kinds; C values and internal structure on the port |
| 20 | Conjugation | Yes | Yes | Yes | Yes | S effective directions; C, X on and off |
| 21 | Nested ports | Yes | Yes | Yes | Yes | C full ID chain, expanded and collapsed |
| 22 | Port compartments | Yes | Yes | Yes | Yes | C "port compartments", "full port"; X |
| 23 | Provided interface | Yes | Yes | Yes | Yes | S ball |
| 24 | Required interface | Yes | Yes | Yes | Yes | S socket; C cleared |
| 25 | Directed features | Yes | Yes | List | Yes | C operations and receptions, conjugated. Shown in the inspector and the port's operations compartment |
| 26 | Flow properties | Yes | Yes | Yes | Partial | S mixed directions kept; add here, rename / delete in the BDD |

### Connectors, ends and conveyed items

| # | Feature | Data | Library | Draw | Edit | Evidence |
| :-: | :--- | :-: | :-: | :-: | :-: | :--- |
| 27 | Basic connector | Yes | Yes | Yes | Yes | S reconnect keeps the ID; C parallel connectors; W |
| 28 | Endpoint choices | Yes | Yes | Yes | Yes | W part–part; S port–port, boundary, dangling ends rejected |
| 29 | Assembly | Yes | Yes | Yes | Yes | C ball-and-socket pair on the connector |
| 30 | Delegation | Yes | Yes | Yes | Yes | S context port to nested port; C role derived from the ends |
| 31 | Name and type | Yes | Yes | Yes | Yes | C `c1 : Cable` |
| 32 | Connector ends | Yes | Yes | Yes | Yes | C association-end binding, role and multiplicity per end |
| 33 | Nested end path | Yes | Yes | Yes | Yes | S collapse, reopen, move |
| 34 | Direction | Yes | Yes | Yes | Yes | C "click order declares nothing" |
| 35 | Binding connector | Yes | Yes | Yes | Yes | C «equal», independent of flows |
| 36 | Connector property | Yes | Yes | Yes | Yes | C drawn, impact, removed with its connector; E |
| 37 | Item flow | Yes | Yes | Yes | Yes | S three markers; W |
| 38 | Item property | Yes | Yes | Yes | Yes | C name, type, several conveyed classifiers |
| 39 | Multiple flows | Yes | Yes | Yes | Yes | C opposite flows on one connector |
| 40 | Notes and constraints | Yes | Yes | Yes | Yes | C attached through moves and removals; X |

### Acceptance tests (task page 9)

| Test | Evidence |
| :--- | :--- |
| Generate and rebuild | S worked example, rename, hide, unused port, "regenerates the same structure"; X reopen and Regenerate Layout |
| Boundary and nesting | S "connects a context port to a nested port …" |
| Types and contracts | S effective directions, kinds; C assembly kept after moving a port to the other side, full-port contents |
| Behavior links | C "two call sites bound to different roles …", "a proposed operation …"; X remove a use |
| Persistence | C "persistence of an imported version 1 file" (bind names, save, reopen, compare paths, types, geometry; repeated names in different namespaces); X; `tests/browser/task6-project.mjs` |

## Version 1 files

**Import v1 IBD file** (or **Add this drawing to the library** in the legacy editor) turns a v1 drawing into library
declarations (`src/ibd/legacyImport.ts`). Every part and port gets its own unresolved type, drawn as `Sensor?`; two
parts that both say `Sensor` are *not* merged. The *Unresolved v1 names* panel binds each one to a declaration the
designer chooses, marking same-named ones as suggestions. Ports are matched by name inside the chosen type; a port the
type lacks is reported before it is added. Positions, port sides, connector IDs and parallel connectors are kept, and
the original file stays on the imported IBD as `legacyDocument`. The v1 reader and writer are unchanged.

## Sample model and demonstration

`examples/ibd/station-library.json` holds *Station — Worked example* (page 7) and *Gateway — Full notation*;
`examples/ibd/legacy-v1.json` is a v1 file for the import.

1. Block Definition Diagram → **Open Library BDD** → **Load Station example** → **Open internal structure (IBD)**.
2. Rename `data` to `samples` on one sensor: both labels change. Reconnect one end of the left connector: only it changes.
3. Hide `right.samples`, show it again; the connection returns.
4. Drag things around, then **Regenerate Layout**: same structure.
5. **Import v1 IBD file** → `legacy-v1.json` → bind the names.
6. **Open File (Smart)** → `station-library.json` for the complete notation. **Save Project**, reopen.

## Fixed in the final task

- Bound references were never recognized (`boundPath` was read; the library stores `path`).
- *Conjugated*, the interface lists and default values could be set but not cleared.
- A default value edited in the IBD was not visible in the BDD (`default` / `defaultValue`).
- Classifier behaviors were not marked; `combined` directed features and `redefinedIds` were not read.
- The library rejected `actor` definitions and unnamed roles.
- Automatic layout could stack a part on the column of the part feeding it; labels no longer overlap by default.

## Review follow-up (25 December)

The review asked for manual review of "advanced recursive and ambiguous paths". Probing them found one defect:

- **Redefined features on a connector path.** A connector stores the IDs of the features it passes through. When a
  specialized block redefines an inherited port or part (`redefinedIds` / `redefinesId`), retyping a part to that block
  failed with `Dangling IBD endpoint port …`, and the connector could not be drawn. Now the shared validator
  (`resolveIBDEndpoint`) and the generator (`canonicalPath`) resolve each stored ID to the effective feature that
  redefines it, also along a chain of redefinitions. The stored end is unchanged, so it stays valid for the general
  block; ports now carry their redefinitions into the derived model (`resolveRedefined` in `queries.ts`).
- Already correct and now covered by tests: expansion stops at a recursive reference, a port inherited along two
  generalization paths is listed once, and an end path through a recursive reference is kept and drawn on the last
  part that can be shown (`tests/shared/ibdShared.test.ts`, "recursive and ambiguous paths").

## Known limitations

- Flow properties, redefinitions, subsets and associations are created or added here only where the tables say so; the
  rest is edited in the BDD.
- Directed features are listed, not drawn as separate symbols.
- A bound reference shows its path as text (`= left.adc [0..2]`); no line to the bound property is drawn.
- Routing avoids part boxes and enlarged ports, but connectors may cross or share a channel; bends can be dragged.
- Label placement avoids other labels, not every line; labels can be dragged.
- Item flows inside an imported v1 file have no v1 meaning: they stay in `legacyDocument` and are not converted.
- *Save derived IBD JSON* writes the v1 projection, which cannot hold flows, nested ends or notes. Use *Save Project* or
  *Save Library JSON* for complete data.
- The Shared Libraries panel (Group C) exchanges packages, definitions, features and relationships, not IBD views.
- The `*.browser.mjs` tests need Playwright, which is not a project dependency, and are run by hand.
