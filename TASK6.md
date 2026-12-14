# Task 6 — Groups B and C

## Project documents / 專案文件

Save Project downloads a `uml-behavioral-project` v1 JSON containing State Machine, Sequence, Activity, BDD, IOD, and IBD snapshots and the active diagram. Open File (Smart) accepts project files and individual diagram JSON files. Older project files are still supported. A project only replaces the diagrams it includes, and the studio validates all included snapshots before restoring any of them.

專案儲存包含六種圖表及目前分頁，保留圖表位置、模型識別碼及原有參照資料。開啟舊版專案時，只會更新檔案內含的圖表。

## Verification / 驗收

- `npm ci`
- `npm run dev`
- Import individual diagrams using Open File (Smart), edit their layouts, save a project, reload and reopen it. Verify all six diagrams and the active tab.
- `npm test` — unit tests including project document validation.
- `npm run build` — typecheck and production build.
- `npm install --no-save --package-lock=false playwright-core` — optional browser test dependency.
- `node tests/browser/task6-project.mjs` — browser regression against the production build, using Microsoft Edge by default. Set `BROWSER_CHANNEL=chrome` for Chrome.
