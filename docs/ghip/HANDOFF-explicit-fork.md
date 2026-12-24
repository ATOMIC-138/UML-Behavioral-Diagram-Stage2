# 5.10 Explicit fork 驗收與交接

工作樹 `C:\Users\ichit\Desktop\GHIP-Explicit-Fork`。分支 `ghip/explicit-fork-targets`，基準 `origin/ghip/complete-activity-diagram` 的 `7b93cb1cb0518582600f1b4ebe40487259651543`。未提交、未推送。接手先看 `git status -sb -uall` 和 `git diff`，另讀新增測試。

**獨立分支 VERIFIED，未整合。** 矩陣要求支援顯式分支目標並保留 fork 與完整 par 的差異。現有分支投影已區分兩者。這次補上指定目標的 GUI 編輯、語意驗證及重建。

在 PA 選用 Scenario C 分支範例，點顯式 fork 的外出連線，在 Inspector 選「Fork 目標（交換）」。同一 fork 的兩條外出線交換已宣告入口，依 ID 區分同名動作。名稱、guard 與 constraint 跟著 edge ID，路徑跟著目的地。各 operand 的成員、終止出口及後續明確 join 不變。完整 par 仍自行同步，不提供此選單。沿用 activityBranches，沒有更改存檔格式。

|範圍|檔案|
|---|---|
|修改|public/activity-lib/editor.js、src/activity/semanticBranches.ts、tests/browser/activity-scenario-c.cjs|
|新增|tests/activity/explicitFork.test.js、tests/browser/activity-explicit-fork.cjs、本紀錄|

## 驗收

- `npm.cmd test -- tests/activity/explicitFork.test.js tests/activity/semanticBranches.test.js` 通過 20/20，含新增 7 項。覆蓋三目標輪換、同名動作、全終止無 join、條件 join、par 拒絕交換、缺失／重複／跨組目標與偽造存檔。
- `py -3 scripts/run_checks.py` 通過 1,337/1,337、TypeScript 與正式建置。測試基準為整合分支原有 1,330 項，不包含 B 其他獨立分支。
- 在此工作樹啟動 `npm.cmd run dev -- --host 127.0.0.1 --port 5189 --strictPort`，設定 GHIP_ACTIVITY_URL 為 http://127.0.0.1:5189/ 及 CHROME_PATH，再跑 `node tests/browser/activity-semantic-integration.cjs`。24 組 PASS，30 個範例各跑 Smart、Structured 共 60 次。已驗 Inspector、Undo/Redo、儲存專案、隔離工作階段重開、兩種 Fresh Projection、SVG 端點和 par 選單隔離。
- 暫存日誌位於 %TEMP% 下的 ghip510-unit.log、ghip510-checks.log、ghip510-all.log。

## 限制及下一步

支援現有 activityBranches 可投影的顯式 fork，不任意跨組改線或新增 PA operand。尚未與其他獨立分支及未發布修改做聯合回歸。合併前由整合者核對 editor.js 的 renderProps 終點欄位及 Julie 的連線標註，重驗 Scenario C。共用矩陣、工作計畫均未改動。下一候選為 5.9 平行分支成員編輯，應另行驗證 par 的同步與終止路徑。
