# GHIP 整合驗收

本機分支 `ghip/final-integration` 從 Julie Fork 的共同分支 `a18eff7` 建立。依序納入以下提交。

| 分支（均在 ghip 下） | 來源提交 | 本輪交付 |
| --- | --- | --- |
| a-structural-link-actions | 83e79f3 | 9.1、9.2 |
| c-selection-behavior | f27afe3 | 9.5 |
| strict-sequence | d6ddf76 | 5.4、5.5、5.7、5.9、5.10、5.13、5.14 |
| c-complete-julie-work | 8f0a8a6 | 6.4、6.5、6.7、6.8、6.14、9.4、9.12 |

最後一支包含 Julie 的 a71a156。B 的四支前置成果已經包含在 d6ddf76。合併時保留共用分支的動作、速率、展開區域與參數驗證，分支目標交換沿用 B 的操作數 ID 綁定，權重與機率跟隨邊 ID。

## 驗收結果

- `py -3 scripts/run_checks.py` 在四階段分別通過 1,387、1,393、1,463、1,514 項測試。最終共 121 個測試檔，型別檢查及正式建置通過。Vite 有大型輸出檔警告。
- [Chrome 主測試](../../tests/browser/activity-semantic-integration.cjs) 通過 30 個範例的 Smart 與 Structured 排版，共 60 組。每種排版有 3 個 semantic、9 個 branches、3 個 data、7 個 partitions 及 8 個 legacy 範例。另測專案跨工作階段重開、JSON、SVG 及語意重建。
- 同一支 Chrome 測試另以 `--structural-link-actions`、`--selection`、`--actions`、`--accept-event`、`--actions --bc-parameters` 分別驗收，均通過。
- 在 tests/browser 執行 activity-flow-rates.cjs、activity-parallel-branches.cjs、activity-combined-join-fork.cjs 及 activity-decision-continuation.cjs。最後一支另以 --strict、--bare、--loop 分別執行，均通過。
- [跨功能測試](../../tests/activity/edgeWeight.test.js) 在同一條活動參數物件流保存選擇行為、流速、權重及零機率，驗證兩種重建都保留端點、Pin 和參數 ID。

## 追加 7.1 結構化活動節點

四支整合的基準提交為 `81ae0be`。其後納入 `ghip/structured-activity-nodes` 的 `9390caf`。合併時保留活動參數宣告與結構成員索引，分別檢查參數方向和結構邊界 Pin 方向。

- [聯合測試](../../tests/activity/structuredActivity.test.js) 將活動輸入接到外層結構的 Pin。重開 JSON 與兩種排版重建後，參數、邊 ID、權重和零機率保持一致。反轉參數方向會被拒絕。
- 型別檢查、122 個測試檔的 1,525 項測試、建置、[Chrome 7.1 專項](../../tests/browser/activity-structured-activity.cjs) 及 60 組排版回歸通過。Chrome 主測試會等到目標流程 ID 出現，再編輯匯入圖的註解。
- 驗收使用本機 dataBindings，尚未新增共用 PA 語法。詳見[原分支交接](HANDOFF-structured-activity.md)。

## 範圍與剩餘工作

截至 063f27b，[需求矩陣](GHIP-requirement-matrix.md) 共 47 項已驗證、17 項部分完成、4 項尚未實作。6.8 驗證本機 v1 宣告，9.5 驗證本機行為參照。跨組正式資料、7.5 集合型別映射與 9.9 活動邊界參數 Streaming 仍待核對。7.2、4.9、6.13、9.6 的新分支尚未納入。詳見[待辦清單](remaining-work-plan.md)。
