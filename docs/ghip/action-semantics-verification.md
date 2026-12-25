# GHIP 組員 C｜Action 語意驗收

2026-12-24，分支 `ghip/action-semantics`，基底 `origin/ghip/complete-activity-diagram`（`7b93cb1`）。

## 驗收結果

| 需求 | 結果 | 可重現的觀察 |
|---|---|---|
| 4.6 Accept Time Event Action | VERIFIED | 沿用沙漏。先套用 Relative 的 `2 h`，再切換 Absolute 的 `2027-01-01T12:00:00Z`。Undo 回到 Relative，Redo 恢復 Absolute。 |
| 4.4 Send Signal Action | VERIFIED | 沿用 Send 圖形。保存 `Confirmed`、`order.id`、`Customer` 和三個 Pin。輸入 Pin 改名為 `renamed` 後，Payload 和 Object Flow 仍指向 `n3.in.order`。 |
| 4.7 Raise Exception Action | VERIFIED | 在同一次套用將 `Failure` 改為 `Timeout`，並改綁 `n4.in.backup`。原 Pin 保留，只有新 Pin 具有 value 角色。原生 catch 的邊與 Handler Pin 通過獨立回歸測試。 |

## 操作及資料

選取節點，在右側屬性面板編輯欄位，按「套用 Action」。每次套用是一筆 Undo／Redo。若手動新增的 Raise 沒有輸入 Pin，先在 Pins 加入 `in error : Failure`。要改 Pin 名稱請使用個別 Pin 名稱欄位。

- Accept Time 以 `trigger` 和 `timeExpression` 分開保存。輸入為運算式文字，不執行時間排程。舊標籤的 after／at 只用來帶入編輯初值。
- Send 的 `signalRef` 為文字參照，`payload` 為文字運算式，`target` 為目標文字。另以 `payloadPinIds` 記錄勾選的輸入 Pin。名稱與 ID 分開保存。
- Raise 沿用 `exception` 作為型別，以 `valuePinId` 綁定輸入 Pin。禁止綁定輸出 Pin、Handler Pin 或不存在的 ID。既有 Chapter 8 來源與範圍驗證維持原規則。
- 同側多個 Pin 在繪製時分配位置，連線使用相同端點計算。既有指定的 offset 保留。這次測試涵蓋同側兩個輸入 Pin，未驗證任意大量 Pin 的文字避讓。

## 證據

Chrome 使用 [案例](../../tests/activity/actionSample.cjs) 產生含普通 Action、Object Flow 和三個特殊 Action 的資料投影。逐項比對 [Undo／Redo 前後資料](action-semantics/history.json)。執行 Save Project，另開獨立 Chrome 環境，以 Open File (Smart) 載入，再依序選取兩種 Fresh Projection。三次匯出的整份 `activityData` 均與最後一次編輯一致。驗證節點座標、節點框不重疊及五個 Pin 的實際 SVG 位置互異。

| 階段 | Layout v2 | Chrome |
|---|---|---|
| 專案重開 | [JSON](action-semantics/actions-reopen.json) | [截圖](action-semantics/reopen.png) |
| Smart | [JSON](action-semantics/actions-smart.json) | [截圖](action-semantics/smart.png) |
| Structured | [JSON](action-semantics/actions-structured.json) | [截圖](action-semantics/structured.png) |

## 重跑方式

Windows、Node 20.19.5、Chrome 159.0.8154.108。於此工作樹執行下列指令，保留 Vite 服務。

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run build
npm.cmd run dev -- --host 127.0.0.1 --port 5187 --strictPort
```

另開 PowerShell 在同一工作樹執行：

```powershell
$env:CHROME_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
node tests/browser/activity-semantic-integration.cjs --actions
node tests/browser/activity-semantic-integration.cjs
```

- 基準 101 個測試檔、1,330 項通過。完成後 102 個測試檔、1,337 項通過，含 [7 項 Action 測試](../../tests/activity/semanticActions.test.js)。
- [Chrome Action 測試](../../tests/browser/activity-action-semantics.cjs)、既有整合測試、Scenario A–E 及 60 組 Smart／Structured 排版通過。
- `npm run build` 包含 `tsc --noEmit` 及 Vite Production Build，兩者皆成功。Vite 提示部分壓縮後的分塊大於 500 kB。
- 未修改共同需求矩陣。基礎分支未包含 `docs/ghip/remaining-work-plan.md`。協作範圍以需求矩陣與組員 C 任務說明為準。
