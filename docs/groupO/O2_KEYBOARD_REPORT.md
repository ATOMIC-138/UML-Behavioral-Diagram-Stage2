# O2 — Keyboard Shortcuts and Command Verification

Task 5 (EOT), Group O. Verified on the `feature/o2-keyboard-verification` branch of `Sim0427/UML-Behavioral-Diagram-Stage2` on 2026-12-14 (Asia/Kuala_Lumpur).

## Result

| Automated check | Passed | Failed |
|---|---:|---:|
| `tests/browser/task5-keyboard.mjs` | 11 | 0 |
| `tests/browser/stage2-regression.mjs` | 4 | 0 |
| `tests/browser/rs-conversion.mjs` | 2 | 0 |
| `tests/browser/o3-modification.mjs` | 1 | 0 |
| **Browser total** | **18** | **0** |
| `npm test` (48 Vitest files, including 10 O2 unit cases) | 544 | 0 |

The browser total counts named scenarios, including the existing scripts' reported checkpoints. All four scripts exited successfully. `npm run build` passed TypeScript and Vite compilation with the existing chunk-size warning. The pre-O2 baseline at `6ef2979` had 534 tests across 47 files.

## Browser coverage

- SMD Delete and Backspace remove selected nodes. Escape clears selection and rejects edited submachine membership. Native text editing and tab isolation are covered.
- SD Escape cancels fragment drawing when its workspace is active. An editable target preserves native text deletion and protects the drawing mode. Switching tabs preserves the inactive drawing mode and the document.
- AD covers Delete, Backspace, Escape from connect mode, arrow movement in one- and ten-unit steps, Ctrl+Z, Ctrl+Y, and Ctrl+Shift+Z. The property textarea keeps native deletion, caret movement and text undo. Keyboard actions in another tab leave the AD document intact.
- AD Escape rejects hierarchy drafts with canvas or editable focus, including after changing draft membership. The test checks the exported document after rejection and verifies that property editing still works without altering hierarchy membership.
- Ctrl+S and Meta+S each trigger one save-button click and download the current SMD, AD, or SD document. The standalone AD engine also downloads the edited document with Ctrl+S while a property field is focused.
- Listener counts stay stable across tab and mode changes. AD mount/destroy is verified with both shared and standalone registration. Two application mount/unmount cycles verify that all window and document keydown listener counts return to their original values.

## Failure and correction

- The pre-fix browser run passed 6 of 7 initial scenarios after correcting test setup. The AD draft remained active after Escape with an editable target because shared registration filtered the event before the hierarchy handler. AD now checks hierarchy commands first, retains save handling, and uses the shared editable predicate before ordinary diagram commands. The standalone engine retains its local predicate and listener cleanup. Hierarchy validation and UML model code were untouched.
- Initial test setup matched both SMD name fields, compared the AD export timestamp, and compared a node's position before and after label-driven resizing. The final assertions target the inspector field, validate the timestamp separately, and compare position around the arrow keystroke. The listener baseline is sampled after the asynchronous AD mount completes.
- The first lifecycle fixture run timed out while waiting for the AD canvas. The rerun used a complete HTML document with an explicit UTF-8 charset, and both mount/unmount cycles passed.

## Reproduction and untested items

On Windows PowerShell, run `npm.cmd install --no-save --package-lock=false playwright-core@1.65.2` if Playwright Core is missing. Run `npm.cmd run build`, then run each script above with `node`. The scripts launch headless Edge through Playwright Core and start local Vite servers on available ports. `O3_BROWSER_CHANNEL` can select a different installed Chromium browser channel. This run used a cached Playwright Core package and Microsoft Edge. The Task 5 lifecycle fixture also starts a Vite development server for controlled mounting and unmounting of the real application.

No manual testing was performed. Native Cmd+S on macOS, Firefox/WebKit, physical IME input and OS-level browser save dialogs were outside this run. Meta+S was exercised as a browser keyboard event on Windows. The AD draft UI currently contains action buttons only, so its editable-focus case inserts a temporary native input into the property panel.
