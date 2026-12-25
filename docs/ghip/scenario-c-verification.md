# 情境 C 驗證報告

2026-12-24 · 本機分支 `ghip/scenario-c-branching` · 基準 `800481b`

**第 10 節 Branching and joins 本機示範通過。** 同一張圖含三路選擇、局部終止的平行分支、具條件的 Join 及兩種 Final。詳見[手動重現步驟](GHIP-five-scenario-acceptance.md)與[需求矩陣](GHIP-requirement-matrix.md)。

## 本次 Chrome 輸出

用 Smart Open 開啟 JSON 可繼續編輯。SVG 顯示各步驟的實際標記與相對位置。

| 階段 | 模型 | 圖形 |
| --- | --- | --- |
| 原始圖 | [JSON](scenario-c/branch-before.json) | [SVG](scenario-c/branch-before.svg) |
| 修改 Guard、互換目標並編輯 Join | [JSON](scenario-c/branch-edited.json) | [SVG](scenario-c/branch-edited.svg) |
| 隔離工作階段重開 | [JSON](scenario-c/branch-reopened.json) | [SVG](scenario-c/branch-reopened.svg) |
| Smart 重新投影 | [JSON](scenario-c/branch-smart.json) | [SVG](scenario-c/branch-smart.svg) |
| Structured 重新投影 | [JSON](scenario-c/branch-structured.json) | [SVG](scenario-c/branch-structured.svg) |

## 模型與 SVG 核對

- 五份檔案各有 15 個節點和 16 條邊。每份 SVG 的邊 ID、來源、目標與對應 JSON 一致。編輯後的四份 activityBranches 完全相同。
- Decision n5 的 e2 從 [yes] 改成 [amended]，再與 e4 的目標互換。e2 指向 i3，e4 保留 [else] 並指向 i1。e3 的 [no] 分支只到 Flow Final。Merge n6 僅接收 e5、e6。
- Fork n11 分出三條支線。i6 在 n10 局部終止，Join n12 只接收 e13 和 e14，名稱為 input0 與 input1。條件改為 `{joinSpec = allReady}`。最後經 i7 抵達 Activity Final。兩個 Flow Final 和一個 Activity Final 都沒有出邊。
- Chrome 拒絕第二個 else，核對互換與 joinSpec 的 Undo／Redo，並在新工作階段重開後檢查舊歷史已清除。三個 Guard 的文字框在編輯後、重開和兩次重新投影均互不重疊。

## 支援範圍

[分支模型](../../src/activity/semanticBranches.ts)透過 activityBranches v1 保存 operand 成員、入口與出口邊、Guard、Join 入邊與 joinSpec。重新投影使用來源 PA、context 與編輯後的分支圖，不讀取舊座標或路徑。ID 依同一份 PA 的產生順序建立，未驗證跨 PA 修訂的識別。

可編輯 Guard、入邊名稱、限制及 joinSpec。改接支援同一 Decision 的兩條非空分支互換目標。新增或刪除分支、改接到其他決策及修改平行結構仍需調整 PA。混合迴圈、區域、泳道或物件流的圖不走此分支模型。共用 Parser 的 inline Guard 語法仍限兩項，三路條件使用 context。單一長條同時表達 Join 與 Fork（5.13）尚未完成。

## 重跑

- [13 項分支測試](../../tests/activity/semanticBranches.test.js)涵蓋雙排版、空分支、par 與 fork、錯誤改接及篡改成員。使用 `npm.cmd test -- tests/activity/semanticBranches.test.js`。
- [Chrome 情境 C 測試](../../tests/browser/activity-scenario-c.cjs)由整合腳本呼叫。第一個終端機執行 `npm.cmd run dev -- --host 127.0.0.1 --port 5187 --strictPort`。第二個終端機設定 CHROME_PATH 後執行 `node tests/browser/activity-semantic-integration.cjs`。
- 本輪 `py -3 scripts/run_checks.py` 通過型別檢查、99 個測試檔共 1,274 項及建置。Chrome 通過 21 組。原有 30 例各跑兩種排版，每種有 3 例 semantic、8 例 branches、19 例 legacy。新情境 C 另行驗收。
