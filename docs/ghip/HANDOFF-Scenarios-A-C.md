# GHIP Activity Diagram｜情境 A～C 開發交接

2026 年 12 月 24 日 · UML Behavioral Diagram Stage 2 · 交接基準 [8f2e4c7](https://github.com/zty0508/UML-Behavioral-Diagram-Stage2/commit/8f2e4c7)

**下一位先處理情境 D「資料與展開區域」。第一個可驗收的目標是讓兩個輸出 Pin 共用一個 Central Buffer，重新生成後仍只有一個 Buffer。** 現成測試已能驗證圖面存檔往返，下一步要補齊不依靠舊座標的語意重建。

## 1. 從哪個版本開始

[情境 C 分支](https://github.com/zty0508/UML-Behavioral-Diagram-Stage2/tree/ghip/scenario-c-branching)包含 A、B、C。三個分支在各自交付時均已推送。下表依本機提交歷史整理。交付時尚未合併至組內整合分支，也未向上游 main 開 PR。接手時請先更新遠端資訊，確認後續提交及 PR 狀態。

| 順序 | 分支 | 提交 | 內容 |
| --- | --- | --- | --- |
| 基準 | `ghip/complete-activity-diagram` | `eaecaa3` | Phase 2C 編輯、儲存及重新投影 |
| A | `ghip/scenario-a-interrupt` | `55edc23` | 既有中斷出口、閃電位置與重綁 |
| B | `ghip/scenario-b-nested` | `800481b` | 巢狀範圍、區域級中斷與例外處理 |
| C | `ghip/scenario-c-branching` | `8f2e4c7` | 分支、終止路徑、Guard 與 joinSpec |

這三個提交有先後依賴。若逐一審查，可依 A → B → C 處理，每次先核對 PR 的差異範圍。直接從 C 向尚停在 Phase 2C 的整合分支開 PR 會包含三個情境。

### 已有專案的接手步驟

在專案根目錄開啟 Windows PowerShell。確認 origin 指向 `zty0508/UML-Behavioral-Diagram-Stage2`，先保留任何未提交的變更。

```powershell
git status -sb
git remote -v
git fetch origin
git branch -a --contains 8f2e4c7
git log -5 --oneline origin/ghip/scenario-c-branching
git branch -a --list '*scenario-d*'
```

若尚無 D 分支、組內仍未整合 C，且遠端 C 分支包含交接版本，可從遠端 C 最新提交建立工作分支。

```powershell
git switch --no-track -c ghip/scenario-d-expansion origin/ghip/scenario-c-branching
```

若已有 D 分支，接續現有進度。若 A～C 已整合，先核對整合分支內容，再從最新整合版本開始。不要把組員的後續進度重設回交接版本。

## 2. 已驗收的範圍

依老師 `TaskActivityDiagram--GHIP.docx` 第 4～9 節，[68 項需求矩陣](GHIP-requirement-matrix.md)目前有 **12 項完整驗證、40 項部分完成、16 項尚未實作**。第 10 節的五組示範另行追蹤。A～C 均有本機操作證據，A、B 仍有正式輸入整合缺口，C 已通過指定的本機整合示範。D、E 已有部分測試。

| 情境 | 可直接重現的功能 | 尚待處理 |
| --- | --- | --- |
| [A 驗證報告](scenario-a-verification.md) | 指定第二次 iWork，切換兩條既有出口，移動區域成員及改線後核對閃電。支援 Undo／Redo 與雙排版重建。 | 目前使用 GHIP 本機 usageId。需核對正式 IUT、來源版本和 PA 使用位置，驗證老師的 interrupt 輸入能重用既有 Accept 與出口。 |
| [B 驗證報告](scenario-b-verification.md) | 區域級中斷、普通 Accept、具型別例外 Pin 可共存。摺疊、重開及展開後仍保留範圍。 | 條件 ID 和型別為本機設定。需確認 Condition Library、正式事件和共用型別識別。變更範圍或處理端點仍需改 PA。 |
| [C 驗證報告](scenario-c-verification.md) | 同圖驗證三路選擇、局部終止、條件 Join 和兩種 Final。可改 Guard、入邊名稱及 joinSpec，互換同一 Decision 的非空分支目標。 | 任意跨決策改接、增刪分支、混合物件流與迴圈仍有限制。5.13 的單一 Join／Fork 長條未完成。 |

**最快的手動檢查**是用 Smart Open 依序開啟 [A 切換後](scenario-a/scenario-a-after.json)、[B 摺疊後](scenario-b/nested-collapsed.json)、[C 編輯後](scenario-c/branch-edited.json)。確認 A 的閃電只在通往 iCheck 的出口、B 展開 r1 後恢復 iCheck 和 iPay 且保留 CardError、C 的 Join 只有 input0 和 input1 兩條入邊且顯示 allReady。再各跑一次 Smart 和 Structured Fresh Projection。完整輸入、操作及預期結果見[五組示範文件](GHIP-five-scenario-acceptance.md)。

## 3. 測試基準與重跑方式

下列數字來自 C 提交前最後一次完整驗收。環境需有 Node.js、npm、Python 3 和 Chrome。新下載或相依套件變動時先執行 `npm.cmd ci`。

| 檢查 | 交接結果 |
| --- | --- |
| 型別檢查及 Production Build | 通過，Vite 仍提示部分 bundle 超過 500 kB |
| 自動化測試 | 99 個測試檔，1,274 項通過，0 項失敗 |
| Chrome | 21 組通過，包含 30 個原有 PA 範例 × 2 種排版 |
| 每種排版的生成路徑 | 3 個 semantic、8 個 branches、19 個 legacy |

60 次排版中有 38 次只驗證 Legacy 相容性。A、B、C 的專項流程另有測試。請分開記錄一般 JSON 重開和不使用已存座標的 Fresh Projection。

第一個終端機執行完整檢查後啟動網站，保留伺服器運行。

```powershell
py -3 scripts/run_checks.py
npm.cmd run dev -- --host 127.0.0.1 --port 5187 --strictPort
```

第二個終端機執行 Chrome 測試。若 Chrome 安裝位置不同，調整執行檔路徑。

```powershell
$env:CHROME_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
node tests/browser/activity-semantic-integration.cjs
```

[整合腳本](../../tests/browser/activity-semantic-integration.cjs)會呼叫持久化及 A～C 測試。這些子模組需要主腳本提供瀏覽器工作階段。請檢查最後的 60 次排版結果及下載證據目錄。先前曾發生 Pin 面板選擇器偶發失敗，若再現請記錄步驟及錯誤訊息。

## 4. 程式入口與資料格式

外層為 `activity-diagram-layout` v2。請先看 [semanticIntegration.ts](../../src/activity/semanticIntegration.ts) 的生成分流，再看 [semanticPersistence.ts](../../src/activity/semanticPersistence.ts) 的存檔、重開及 Fresh Projection。各路徑的資料不可互換。

| 路徑 | 保存資料 | 開發時要注意 |
| --- | --- | --- |
| semantic | `activitySemantic` v1 | A 沿用此路徑。保留 usage、節點、Pin、連線、區域與來源綁定。從 [semanticDocument.ts](../../src/activity/semanticDocument.ts) 和 [semanticEditing.ts](../../src/activity/semanticEditing.ts) 開始。 |
| handlers | `activityHandlers` v1 | B 以 PA、context 和條件／型別覆寫重建並比對 graph。摺疊清單獨立保存。 |
| branches | `activityBranches` v1 | C 以 PA、context 和編輯後的 graph 重建。參考 [semanticBranches.ts](../../src/activity/semanticBranches.ts)。 |
| legacy | 圖面 JSON | 保留原圖與路徑。未同步或欠缺語意時，不應以原始 PA 覆蓋使用者修改。 |

B、C 的識別碼依同一份 PA 的生成順序建立，尚未驗證跨 PA 修訂。新增 D 時特別注意 C 目前只接受受支援的控制流，混合物件流需明確選擇生成路徑。若擴大支援範圍，要同步檢查瀏覽器測試中的路徑數量與實際驗收內容。

## 5. 下一個任務 D｜資料與展開區域

老師要求兩個輸出共用一個 Buffer，修改 Pin 名稱、展開模式及流屬性後，保留 Buffer、所有綁定和邊界節點。優先對照矩陣 6.6、6.10、7.4、7.5。

1. **先重跑現有案例。** 在 [ghipScenarios.test.js](../../tests/activity/ghipScenarios.test.js) 找 D，或在 PA 選單選 Data store and central buffer。現有測試將兩個 Order 輸出接到同一個 centralBuffer，改第二個 Pin 名稱為 renamed，並設定流限制 `{batch}`。已驗證圖面 JSON 與 SVG。
2. **先完成共享 Buffer 的語意重建。** 現有直接物件流要求兩端都是 Pin。擴充端點模型與驗證，讓兩條邊分別保留自己的來源 Pin ID，目標共用同一個 Buffer ID。保留直接 Pin 到 Pin 的既有行為。優先在 [語意匯入](../../src/activity/semanticImport.ts)、[投影](../../src/activity/semanticProjection.ts)和 [UML 轉換](../../public/activity-lib/uml-bridge.js)核對 ID。
3. **確認正式 expansion 輸入。** 交接紀錄中 `([expansion[parallel,"orders"]]: iWork . C)` 尚無法生成。向 Parser 和模型組確認 mode、collection、元素型別及邊界輸入／輸出節點的綁定來源。測試資料需標明本機用途。
4. **接上編輯與驗證。** 支援 iterative、parallel、stream。改 Pin 名稱、模式和流屬性，測試 Undo／Redo 及非法操作回復。介面與圖形處理可從 [editor.js](../../public/activity-lib/editor.js)、[model.js](../../public/activity-lib/model.js) 和 [builder.js](../../public/activity-lib/pad/builder.js) 追查。
5. **保存證據。** 在新工作階段重開，兩種排版各重建一次。另用不含舊座標與路徑的測試副本，確認只有一個 Buffer、兩條來源不同的物件流、邊界節點及型別綁定。提交示範輸入、測試、編輯前後 JSON 和 SVG，更新矩陣及示範文件。

快速重跑既有子測試可用 `npm.cmd test -- tests/activity/ghipScenarios.test.js -t "D:"`。

## 6. 後續工作與繳交

- **E 多維分區。** 從 Partition dimensions with notinlane 開始。現有測試保留泳道排序與來源文字。要在分區樹扁平化前保存兩個維度、排除規則、成員和 Allocation 目標 ID。重排泳道並重新命名被配置的 part 後，再核對結構連結。
- **跨組整合。** 向 IUT、Parser、Process、Condition 和 Structure Library 負責人索取正式資料範例與 ID 規則。逐項記錄缺少的欄位、受影響的驗收步驟和測試結果。共用資料背景見[跨組規格](../SHARED_RECORD_SPEC.md)。
- **最後繳交。** 依老師第 10 節準備整合編輯器與投影器、逐列附測試依據的需求矩陣、範例輸入及自動化測試。展示生成、直接建立、編輯、存檔重開與重新投影，比對模型及 SVG。五組示範之外，仍須逐項確認第 9 節特殊動作與 SysML Flow Properties，列明未完成項目。
