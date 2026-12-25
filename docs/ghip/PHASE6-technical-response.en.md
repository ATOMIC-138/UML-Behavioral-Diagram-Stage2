# Activity diagram review

## What changed since the review
Choice iii remains appropriate. The five reported Activity generation failures now pass. The review branch also fixes two editing problems that generation alone could not reveal. An existing diagram can discover a newly referenced process, and a decision input retains its role when users reconnect an edge.

## Which code was tested?
The December 25 review describes a noon ZIP. Its exact commit remains unknown. The earlier comparison identified the five failures on fork main c4dd535. Course main f748279 generated all five examples. That result established that the converter could produce documents.

The GHIP branch ghip/phase6-review-fixes adds editable semantic records. We started this round at b99be82 and verified the implementation through f4a9cbb. The branch includes course main f748279. The test results below apply to this candidate.

## What the evidence supports
The final automated run passed 2,029 tests in 168 files. Type checking and the production build passed. The build still reports a large bundle. Chrome tests exercised actual editor controls, project files and exports. These results cover specific operations. They do not establish every combination of UML features.

## Requirement audit
Of the 68 requirements in sections 4 through 9, 57 have evidence within their stated scope, 10 have limitations and one depends on an inactive compatibility rule. Requirements 4.3 and 9.8 already counted toward the 57. The new evidence strengthens both entries without increasing the total.

# Generation and reconstruction

## One path for Activity preview
The older converter could accept a process expression and then fail when interpreting it again. The course repository restored generation. GHIP passes the checked expression to generateActivityProjection and saves the resulting semantic records. The Inspector waits for the Activity engine before requesting a preview.

## Five reported cases
The three-arm alternative assigns g1, g2 and g3 to their intended actions. The three paths rejoin at the merge. The bounded loop retains its guard, back edge and exit. Its notation records the limits 2 and 4. These are diagram checks, not an execution trace.

The parallel expansion produces a region without fabricating a collection. Explicit collections still need compatible typed pins. In the interrupt example, i2 triggers an exit from the protected region to i3. A context definition for Prepare produces a call even when the expression contains no local equation.

## Rebuilding after an edit
The five formerly layout-dependent examples now use semantic records. The two external calls retain their declared names without inventing process bodies. The notes example keeps both attachments. The two-exception example retains both handler inputs and the following action. The interrupted loop keeps its protected body, back edge, exit and edited bounds.

We edited each example, saved the project and reopened it in a new browser context. Smart and Structured Fresh Projection reproduced the edited records, and both SVG exports passed. All 30 built-in samples now regenerate in both layouts. Older files containing only coordinates still need their saved drawing.

# Editing and remaining work

## 4.3   Process reference
Two calls originally shared Prepare. After Prepare changed to ref Check, a new diagram worked but refreshing the saved one failed because Check was absent from its cached definitions. Commit b99be82 resolves reachable dependencies using the current library and stable identities.

All 25 dedicated tests passed again. In Chrome, both calls reached Check after save, reopen and Fresh Projection. The local label survived. A missing process and a recursive definition produced diagnostics without changing the diagram.

## 9.8   Decision input flow
On b99be82, two of four reviewer tests failed. A transaction could lose the role while changing the source node or switching output pins on the same action. Only destination changes triggered the original check.

Commit 44ded89 protects all three changes. Users can still clear the role explicitly and reconnect. All four reviewer tests and all 96 tests in the five focused suites passed. Chrome verified reconnection, undo and redo, invalid edits, both fresh layouts and SVG export. Commit 9eecd08 separates overlapping guard labels on shared outgoing routes.

## Remaining work
Mixed handlers, partitions and data flows still have limits. Advanced collection bindings need formal element and multiplicity data. Some operation, variable and event bindings require shared contracts. Weak sequencing remains available only for Sequence Diagrams. The results do not establish automatic refresh in unopened callers or full support for every nested region.

## Evidence
See docs/ghip/PHASE6-independent-review-fixes.md and the regression report and requirement audit in the same directory.
