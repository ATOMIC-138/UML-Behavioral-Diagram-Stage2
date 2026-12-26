# Activity diagram review

## What changed since the review
Choice iii remains appropriate. The five reported Activity generation failures now pass. The review branch also fixes two editing problems that generation alone could not reveal. An existing diagram can discover a newly referenced process, and a decision input retains its role when users reconnect an edge.

## Which code was tested?
The December 25 review describes a noon ZIP. We did not obtain that archive and cannot identify its exact commit. An earlier comparison reproduced the five failures on fork main c4dd535. Course main f748279 could generate all five documents.

Course PR #35 merged the Phase 5 integration at d49bc5f. The Phase 6 review branch includes that work and course main f748279. It adds semantic editing, reopening, reference refresh, input-flow protection and guard placement through 4fc7f41. Those Phase 6 changes still await upstream review.

Phase 6.1 starts at 4fc7f41 on the same unmerged branch. Commit 42b7d4f adapts Julie’s draft isolation to the current shared-library manager. Commits 96e7815 and 4998902 cover mixed Activity generation and its tests. We simulated integration in a detached worktree. The resulting tree matched the candidate, with no conflicts or merge commit.

## What the evidence supports
The candidate and the clean integration rehearsal each passed 2,191 tests in 170 files, type checking and a production build. Vite still warns about large chunks. In Chrome, 264 guard measurements across the editor and SVG export found no overlapping guards, clipping, or collisions with nodes or annotations. The tests cover the specified inputs and interactions.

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

## Shared Library drafts
Before the fix, saving a record after a project switch wrote PreviousProject into the second project's P3. Chrome downloaded the corrupted project. After the fix, the downloaded P3 remained Ship. A successful restore ends the draft session even when the file reuses both IDs. Cancelled or invalid opens leave drafts intact. Edited records keep separate text and source snapshots. A changed or deleted source blocks stale writes. Save Project excludes unsaved drafts.

## Activity parameters, data and handlers
We reproduced QA-MIX-02 from Julie’s archived Phase 5 QA inputs at 1ee164d. We did not find the separate December 26 evidence package. Nine combinations passed in both layouts. We edited edges, exercised undo and redo, reopened saved projects, regenerated from source and checked JSON and SVG. The combined example retained typed Report pins, two object flows, an ordinary accept and a region-wide interrupt. A missing pin left the active diagram intact.

## Remaining work
Mixed generation supports explicit handler scopes with a single implicit lane. Nested data containers and explicit partitions still need ownership rules. Formal operation signatures, collection multiplicity, variable identity and event scope require coordination with the library, structure and event teams. Weak sequencing remains restricted to Sequence Diagrams pending a shared parser contract. Local drafts do not provide cross-device collaboration.

## Evidence
See [the Phase 6.1 review](PHASE6-final-review-fixes.md), [the regression report](PHASE6-regression-report.md) and [the requirement audit](PHASE6-remaining-limitations.md).

## Final exception-handler verification

In Structured sample 26, the exception edge name and the type of its input pin occupied overlapping text boxes. Removing either label would hide model information. The renderer reserves an additional row on a shared horizontal track and includes that row in the exported bounds. A scaled multiline handler also needs fractional text metrics. Geometric precision is limited to multiline nodes with a typed exception pin. No handler identity, event, scope or manual waypoint is rewritten.

Chrome measured the editor and the downloaded SVG independently. Each had one overlap in the original Structured example and zero after the fix. Smart remained clear. English and Chinese multiline labels and supplementary characters survived Fresh projection. The branch passed 2,193 tests in 171 files, including two focused regression cases. The result is specific to this branch and does not certify other browser font stacks.
