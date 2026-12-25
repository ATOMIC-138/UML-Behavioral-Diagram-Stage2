# GHIP B+C 整合驗收與交接

2026-12-24 · Julie Fork · `ghip/bc-integration` 從 7b93cb1 建立。共同分支其後合併 PR #1 至 521d5f3，其檔案樹與 f62fbca 完全相同。整合程式提交 9645ac8。

| 交付 | 固定版本 | 結果 |
|---|---|---|
| B ghip/streaming-and-flow-rates | 770e54b | [9.9–9.11](streaming-flow-rates-verification.md) 的 Pin、Call 參數及物件流通過。9.9 尚缺 6.8 邊界參數。 |
| B ghip/expansion-node-integration | d543636 | [7.5](HANDOFF-expansion-nodes.md) 區內、區外綁定及四格跨界圖形通過。未推定外部 ID。 |
| C ghip/action-semantics | f62fbca | [4.4、4.6、4.7](action-semantics-verification.md) 通過。 |
| C ghip/accept-event-action 的本機交付快照 ghip/c-delivery-45 | bf1209c | [4.5](accept-event/README.md) 通過。從 f62fbca 另建工作樹，逐檔比對 12 個實作、測試與證據檔案。原工作樹未改。 |

來源交接文件中的分支狀態及測試數字代表各自交付時點。共同驗收以本頁為準。唯一文字衝突在 src/activity/semanticData.ts，已合併 Action 欄位、Pin 與物件流的速率驗證。未納入 Julie 私有工作、6.8 或 9.12。

## 驗證

- B 局部 57/57，B+C 局部 83/83。完整測試 106 檔、1,376/1,376。含 [4 份舊檔](../../tests/activity/bcCompatibility.test.js)，涵蓋共同基底與 B、C 的真實 Layout v2，重開後兩種投影皆通過。
- Chrome 主套件 24 組 PASS，含 A–E、7.5 與 60/60 排版。另有 5 次獨立執行，包含 Continuous、Discrete、Action、Accept Event 和 Call 參數。
- [跨功能 Chrome 測試](../../tests/browser/activity-action-semantics.cjs) 在同一 Send Payload Pin 設定 Streaming、continuous、12 Hz，改名後核對 ID、綁定和 Object Flow。Call 參數逐一切換輸入、輸出旗標並驗證 Undo／Redo。兩案均以 Save Project、隔離環境重開和 Smart／Structured 重新投影核對完整資料。
- TypeScript 與 Production Build 通過，Vite 有分塊大小警告。完整日誌在驗收工作樹 bc-*.log。

## 重跑

在工作樹執行 npm ci、npm test、npm run build，再以 npm run dev -- --host 127.0.0.1 --port 5187 --strictPort 啟動 Vite。在另一個 PowerShell 設定 CHROME_PATH 後執行以下指令。

```powershell
node tests/browser/activity-semantic-integration.cjs
node tests/browser/activity-semantic-integration.cjs --actions
node tests/browser/activity-semantic-integration.cjs --accept-event
node tests/browser/activity-semantic-integration.cjs --actions --bc-parameters
$env:FLOW_MODE='continuous'
node tests/browser/activity-flow-rates.cjs
$env:FLOW_MODE='discrete'
node tests/browser/activity-flow-rates.cjs
```

下一步見 [剩餘工作](remaining-work-plan.md)。保留 7.5 和 9.9 為 PARTIAL，未驗證外部參數、集合或元素型別 ID 契約。
