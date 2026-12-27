# GHIP Assignment 4 · Phase 7.3

## Weak order

AD validates the supplied process, library and usage IDs independently of legacy site matching. Omission of usageId no longer disables validation of other IDs. Site-only records must still resolve to the correct site.

For `i1 seq (ref Prepare)`, define local AD processes `Prepare = ref Inner` and `Inner = i2 . C`. Confirm whole actions with participants p and p. The result connects i1 to i2 and i2 to an exposed C. With p and q there is no edge between the actions. The call path includes each definition and offset. A changed definition invalidates the confirmed table. The same rule applies to ©.

This mapping only handles a single exposed return from a local tail call. A terminating 0 or ◉, a nonfinal call with a marker, ambiguous parallel exits, conditional and iterative occurrence order, shared cross-call bindings and per-event send/receive order are outside this mapping. The editor must not infer synchronization or discard a terminal. The explicit fork builder still requires a join or local completion of each branch.

## Reproduce

- Run `npm test -- tests/activity/weakIdentityReview.test.js tests/activity/weakContinuation.test.js tests/activity/phase72.test.js tests/activity/explicitFork.test.js`.
- With a local preview in GHIP_ACTIVITY_URL, Playwright in PLAYWRIGHT_PATH and Chrome in CHROME_PATH, run `node tests/browser/activity-phase6.cjs` separately with `--phase71 identity`, `--phase71 weak` and `--phase72 scopes`. Use a separate PHASE71 evidence directory for each run.
- The identity cases use a deliberately altered input. They do not establish spontaneous corruption of saved projects.
