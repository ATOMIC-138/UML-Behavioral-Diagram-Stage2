# N group checkpoint — 2026-12-15

Repository: Yeargao/MNS-BDD-Workspace; branch bdd/n-features; base 7596a6877daa967b3809ac01c0d4a2d8b58fb2d7.
Original inspected: Yeargao/UML-Behavioral-Diagram-Stage2@fb863a23c889b526361fe18676b678b5d6852847. BDD V1 has textual values; target contains documentation only; no IBD at listed paths. Shared model owned by M and renderer by S.

## Delivered
Isolated structured declaration adapter, immutable validated edits, projection, inheritance, port contracts, occurrence keys, JSON roundtrip, Station fixture, explicit operation bindings, controlled React inspector (not mounted). No other group files changed. Provisional schema only.

## Actual test evidence
23/23 test groups passed in cloud JavaScript isolate using same function declarations serialized into module and test source. Earlier local-specialization receiver check failed; revised to permit a compatible inherited receiver; suite rerun passed. Reproduce with Node 22+: `node src/bdd/n-features/features.test.mjs`. Node module import, JSX build, browser and upstream regression NOT run. Container cannot resolve github.com. No real BDD/IBD/library/interaction integration, connector geometry, SVG, migration, or teacher T02/T04 acceptance verified.

- PASS (isolated): N01 values / visibility
- PASS (isolated): N02 type bounds default
- PASS (isolated): N03/T02 role/type identity
- PASS (isolated): N04 noncomposite reference
- PASS (isolated): N05 bound path
- PASS (isolated): N06 specialization preserves inherited use
- PASS (isolated): N07 modifiers and redefinition
- PASS (isolated): N08/T04 overload binding and unused declaration
- PASS (isolated): N09 reorder stable formal IDs
- PASS (isolated): N10 reception
- PASS (isolated): N11 constraint note roundtrip
- PASS (isolated): N12 behavior role
- PASS (isolated): N13 nested namespace
- PASS (isolated): N14 ordinary port
- PASS (isolated): N15 proxy contract
- PASS (isolated): N16 full port own flow
- PASS (isolated): N17 conjugation
- PASS (isolated): N18 nested port
- PASS (isolated): N19 flow directions
- PASS (isolated): N20 provided/required
- PASS (isolated): T02 port rename stable occurrences
- PASS (isolated): T04 proposed not implicitly bound
- PASS (isolated): roundtrip and immutable transactions

## Remaining / integration
M: adapt to authoritative shared records, persistence, undo and deletion impact. S: mount inspector, render rows/ports, resize, relationship and IBD geometry; preserve role/port IDs. N: complete bound path/subset/redefinition controls, compartment reordering controls, recursive nested navigation, proposal owner selection, semantic type constraints, qualified inherited resolution, real library navigation and cross-view binding. Model supports only one-level occurrence keys, external source IDs are not resolved, no deletion preview, no complete validation of all SysML semantics. Inspector not compiled or tested. No separate production library; no main merge. Execute integrated T01–T06 after shared application arrives.
