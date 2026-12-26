# GHIP Phase 6 獨立審查修正

2026-12-26 在 Windows 與 Chrome 159.0.8154.113 驗收。分支為 `zty0508/UML-Behavioral-Diagram-Stage2` 的 `ghip/phase6-review-fixes`。起點 `b99be8283f3fa32f56350c2c41e54f876df724bb` 已包含 `62e3d32` 和官方 `ATOMIC-138/main@f7482794675e74b4a7e66f0075aa26c14a69910b`。本輪實作與測試截至 `f4a9cbb1e222c631ae627395da835b56788ae134`，其後的文件提交以分支 HEAD 為準。

## 9.8 重現及修正

隊友發現 `editData` 僅在目的地改變時禁止默默移除角色。相同邊改為另一個來源，或仍使用原動作但改接另一個輸出 Pin，都可能失去 `decisionInput`。這是 GHIP 語意交易驗證的缺口。

1. 檢查提供的 ZIP，內含一份修改 `semanticData.ts` 並新增四項測試的 patch。`git apply --check` 通過。以 `git archive` 在工作樹外解開基準，只套用測試檔。
2. 使用 `((i1 . C) alt [yes,else] (i2 . C)) >> ((i3 . C) alt [ok,else] (i4 . C))` 的兩個決策。左物件的額外輸入指向第一個決策，另有普通控制流。在同一交易更換來源並刪除角色。另一案先接至有兩個輸出的動作，再同時換 Pin 與刪除角色。兩案均未如預期拋錯。舊版 Decision Input 2 過 2 敗，Nested Reference 25 過，合計 27 過 2 敗。
3. `44ded89` 原樣套用補丁。對仍存在的同一個 edge ID，在角色消失時檢查 from、sourcePin 及 to。任一變更就拒絕，請使用者先明示清除。只清除角色、保留角色重接、先清除後另一次重接仍合法。
4. `5c552dd` 補足交易與瀏覽器驗證。`9eecd08` 處理實測發現的顯示問題。Structured 曾將 [yes]、[else] 疊在同一位置，第二個決策的 [ok] 也被遮住。共用垂直起始段的控制流在目的端有足夠長度時，將守衛分別標在對應的進入線段。Chrome 比較四個守衛及計算式的實際文字框。

### GUI 驗收

執行 `node tests/browser/activity-phase6.cjs --decision`。從原生 PA 對話框建立兩個決策、普通物件流、額外物件流、控制流、四條守衛和兩個有輸出 Pin 的動作。選取圖上連線後在屬性面板操作。

- 換來源物件、換目的決策、同動作換輸出、另一動作改接、清除角色、普通重接、重新指定角色，皆保留預期的 ID、種類及 Pin。來源及 Pin 各重複兩輪 Undo/Redo。`classify(order)` 存在決策節點，與守衛、額外輸入分開。
- 重複角色、錯誤目的物件、移除使用中的 Pin 會拒絕，核對畫面路徑、欄位及匯出的節點、邊、語意記錄。程式另驗同時換兩端、兩個決策各有角色與刪除再建立。刻意刪除後新建是新邊，可為普通流。
- 目前 GUI 的線段把手只改折線，拖曳沒有替換邊。端點由屬性面板改接，新增連線是另一個操作。沒有宣稱支援拖曳端點重接。
- 手動拖曳後保存，從全新工作階段 Smart Open，核對手動路徑仍在。分別執行 Smart、Structured Fresh，手動路徑消失，語意仍相等。另由 `b99be82` 應用程式保存同一有效專案，在修正版重開並驗證兩版面。未發生未捕捉的頁面錯誤。

[匯出 JSON](phase6-evidence/decision-flow.json) · [Smart 畫面](phase6-evidence/decision-smart.png) · [Structured 畫面](phase6-evidence/decision-structured.png) · [Smart SVG](phase6-evidence/decision-smart.svg) · [Structured SVG](phase6-evidence/decision-structured.svg)

## 4.3 既有修正

`b99be82` 已讓共用庫更新後的現存圖探索新相依，解決原本 `Prepare = ref Check` 時找不到 Check 的缺陷。`sharedSync.ts` 與 [25 項測試](../../tests/activity/referenceRefresh.test.js) 均未修改。重跑 `--references` 以兩處 Prepare 呼叫驗證本機標籤、同一目標及單一 Check 綁定，保存後換新瀏覽器工作階段重開並 Fresh，兩處均能開啟 Check。缺漏與遞迴會停止更新並保留原圖，重新載入有效專案可恢復。亦驗證 Wrapper → Prepare → Check。[詳細案例](PHASE6-regression-report.md) · [呼叫 JSON](phase6-evidence/nested-calls.json) · [子圖](phase6-evidence/nested-check.png)

## 五個舊版面範例

依 [PrettyAD 可執行清單](../../public/activity-lib/pad/examples.js) 排除 Invalid 後自 1 編號。逐一在兩種版面核對。原本都經 `generateActivityProjection → fromProcessAlgebra → legacy`，無可供獨立再生的圖記錄。表中為原始 PA，下面另列完整 context。

|序號與名稱|原始 PA|原本缺口和修正後路徑|
|---|---|---|
|22 T11 Process reference|`ref PaymentProcess >> (i1 . ◉)`|外部名稱只有宣告，沒有本機定義。data 保留 ref、呼叫節點與 flow final，不虛構 target ID 或子程序內容。|
|23 Accept, send, call, time event|`i1 . C >> ref VerifyOrder >> i2 . i3 . i4 . C`|外部呼叫與 accept、send、acceptTime 相混。data 保存節點種類、目標、名稱和控制流。|
|27 Exception handlers (two exceptions)|`([catch["DataError": i3 . C, "Timeout": i4 . i5 . C]]: i1 . i2 . C) >> i6 . C`|根為序列，原先只自動辨識根區域。handlers 保留兩個例外、各自入口 Pin、保護範圍及後續 i6。|
|29 Interrupt around a loop|`([interrupt[i4: i5 . C]]: i1 . C >> (loop[more items]: i2 . C) >> i3 . C)`|過去排除帶分支的 handler。已宣告事件配單一簡單迴圈時，handlers 從 PA 重建保護範圍、回邊與出口，按 ID 驗證及重播上下限。|
|30 Notes attached to actions|`i1 . i2 . C`|動作內附註和外部附註未進入可保存的語意圖。data 保存兩份文字及各自 attachTo。|

```json
{
  "22": {
    "externalProcesses": [
      "PaymentProcess"
    ],
    "interactions": {
      "i1": "Print Receipt"
    }
  },
  "23": {
    "externalProcesses": [
      "VerifyOrder"
    ],
    "interactions": {
      "i1": {
        "label": "Order Received",
        "kind": "accept"
      },
      "VerifyOrder": "Verify Order",
      "i2": {
        "label": "Notify Customer",
        "kind": "send"
      },
      "i3": {
        "label": "after 24 h",
        "kind": "acceptTime"
      },
      "i4": "Archive Order"
    }
  },
  "27": {
    "interactions": {
      "i1": "Load Data",
      "i2": "Transform Data",
      "i3": "Log Data Error",
      "i4": "Wait 5 Minutes",
      "i5": "Schedule Retry",
      "i6": "Publish Result"
    }
  },
  "29": {
    "interactions": {
      "i1": "Start Scan",
      "i2": "Scan Item",
      "i3": "Total Bill",
      "i4": "Customer Leaves",
      "i5": "Void Transaction"
    }
  },
  "30": {
    "interactions": {
      "i1": {
        "label": "Validate Input",
        "note": "Rejects empty fields and malformed e-mail addresses."
      },
      "i2": "Save Record"
    },
    "notes": [
      {
        "text": "Data stored for 7 years",
        "attachTo": "i2"
      }
    ]
  }
}
```

五案均可由 GHIP 現有模型獨立修正。`semanticIntegration.ts` 選擇路徑，`semanticData.ts` 的既有 dataGraph 及 freshData 處理線性資料，`semanticPersistence.ts` 和 `editor.js` 讓 handler 編輯、保存、重開與重建保留合法上下限。外部呼叫的定義內容若要進一步導覽仍須提供實際定義。

[七項自動化測試](../../tests/activity/previouslyLegacy.test.js) 對每個案例保存編輯並只傳語意投影給 Fresh，核對 ID、端點、Pin、事件、附註及 SVG。另驗壞掉的上下限、竄改出口或保護成員、未宣告程序及混合分支。`--upgraded` 在 Chrome 逐一選取內建樣本，編輯權重為 3，第 29 案另改上下限為 2..4。每案均經獨立重開、兩次 Fresh 與 SVG 驗證。結果為 5/5，既有 30 案每種版面為 semantic 3、branches 9、partitions 7、data 6、handlers 5，legacy 0。

仍以帶守衛的附註重跑舊版面拒絕 Fresh、Undo、Redo 及 dirty 驗證。未自動升級任意舊檔。混合 handler、分區和資料流、巢狀分支、集合型別契約等範圍見[68 項稽核](PHASE6-remaining-limitations.md)。
