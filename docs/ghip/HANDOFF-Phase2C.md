# GHIP Activity Diagram 交接 · Phase 2C

## 目標與版本

本組負責從已接受的 PA、共用定義及使用資料產生活動圖，讓使用者直接編輯，儲存後仍能從更新的語意重建。以老師 TaskActivityDiagram--GHIP.docx 第 4 至 10 節為驗收依據。語法由 parser 組負責，無須執行 token 或求值。

- 儲存庫 https://github.com/zty0508/UML-Behavioral-Diagram-Stage2.git
- 整合分支 ghip/complete-activity-diagram。下次請由該分支最新版本另開工作分支，保留組員進度。不要在 main 操作。
- 前一基準 9db59e0cb7388e2a26df07bc69a75fdf514353cc。Phase 2C 工作分支 ghip/phase-2c-semantic-persistence，實作 f5150e9、003ff28，驗收 3ff3f2c。
- 建議先讀 [本次驗證](phase-2c-verification.md)、[68 項矩陣](GHIP-requirement-matrix.md)、[五組示範](GHIP-five-scenario-acceptance.md)，再讀 [Phase 2B-2](phase-2b2-verification.md) 與 [semantic-foundation](semantic-foundation.md)。

## 安裝、啟動及重測

需要 Git、相容 Vite 6 的 Node.js、npm、Python 3 及 Chrome。建議 Node 22.12 以上的 LTS。以下以 Windows PowerShell、全新工作目錄為例。已有專案先檢查 git status、remote 及分支，避免重複 clone。

```powershell
git clone --branch ghip/complete-activity-diagram https://github.com/zty0508/UML-Behavioral-Diagram-Stage2.git GHIP-ActivityDiagram
Set-Location GHIP-ActivityDiagram
git log -8 --oneline
npm.cmd ci
py -3 scripts/run_checks.py
npm.cmd run dev -- --host 127.0.0.1 --port 5187 --strictPort
```

瀏覽 http://127.0.0.1:5187/ 。另開終端機，進入同一專案目錄。依實際 Chrome 安裝位置調整。macOS 或 Linux 可用 python3、npm、CHROME_PATH。

```powershell
$env:CHROME_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
node tests/browser/activity-semantic-integration.cjs
npm.cmd test -- tests/activity/semanticPersistence.test.js tests/activity/ghipScenarios.test.js
```

Chrome 主腳本透過 CDP 啟動隔離瀏覽器並呼叫 activity-semantic-persistence.cjs，不需要單獨執行後者。測試會列印下載路徑，請勿提交瀏覽器 profile、dist 或下載樣本。

## 手動重現

1. 切到 Activity Diagram，開啟 PA 對話框，輸入 `iStart . iWork . C`，搭配下方 context。選 Smart 生成。
2. 在 iStart 的 Inspector 修改個別標籤及輸出 pin 的名稱和型別，選控制流調整 guard、名稱與限制。用「+ 節點」及「+ 連線」建立活動和控制流。選邊後可改起點或終點。物件流需要 out 與 in，仍有連線的 pin 不能直接刪除。
3. 拖動節點及路徑後 Save JSON。也可 Save to Browser，再從瀏覽器清單開啟。同一來源及瀏覽器設定檔才能看到本機儲存。若要跨電腦請使用檔案。
4. 用 Views 儲存一個視圖，繼續修改後按 Save Project。以全新瀏覽器工作階段的 Open File (Smart) 開啟專案。核對座標、物件流、標籤及 guard。切換舊視圖再返回暫存工作。一般匯入重設 Undo/Redo，只有原工作階段暫存工作會回復自己的歷史。
5. 在工具列 Fresh Projection 旁選 Smart 或 Structured，按 Fresh Projection。版面重新計算，手動路徑會改變，語意 ID 必須相同。再編輯、復原、重做、匯出並重新開啟。

```json
{
  "interactions": {
    "iStart": {"outputs": ["ticket : Ticket"]},
    "iWork": {"inputs": ["ticket : Ticket"], "guard": "pending"}
  },
  "objectFlows": [{"from": "iStart", "fromPin": "ticket", "to": "iWork", "toPin": "ticket"}]
}
```

## 架構與資料契約

- src/activity/semanticIntegration.ts 選擇 semantic 或 legacy，semanticImport.ts 將接受的 AST 對應至來源綁定。semanticDocument.ts 驗證 ghip-activity-semantic v1。semanticEditing.ts 管理原子交易、參照和退役 ID。semanticGuiEditing.ts 在草稿上協調交易與圖形。
- src/activity/semanticPersistence.ts 的 saveActivity、restoreActivity 共用外層 activity-diagram-layout v2。新增選填 activitySemantic，內有 version 1、document、source、bindings、structuralEdits、stale。document 包含 processId、interactions、nodes、edges、conditions、可選 paBaseline 和 retiredIds。binding 依原始來源偏移、符號和 usageId 識別個別使用，歷史綁定可參照已退役使用。
- 原 meta.source 保存 processAlgebra 和 context。外層仍保存 lanes、nodes、edges、notes、regions、hierarchies 與版面。hierarchies 是現有的子活動成員記錄，重建時拷貝成員關係並去除舊 geometry，交由 hierarchy.js 驗證及重算。視圖、相機與工作版本沿用 src/shared/namedViews/。無新欄位的舊檔仍可讀。
- readActivityPayload 可直接讀取 activitySemantic 與 meta.source，無須 layout。freshActivity 使用 semanticProjection.ts 將 document 轉成全新模型，來源字串只作來源記錄，未重跑原 PA。Structured 先由 PrettyAD 排節點，再由 editor.js 用實際節點和 pin 重算邊。Smart 由 model.js 的 prepare 排版。正常開檔與重新投影的用途不同。
- public/activity-lib/editor.js 的 snapshotForSave、prepareSaved、applyInput、freshProjection 連接 JSON、storage.js、專案和編輯器。先驗證後替換，失敗不提交。src/activity/loadActivityEngine.ts 與 src/ui/ActivityWorkspace.tsx 注入 API 和工具列。Smart Open 經 src/App.tsx，專案走 src/shared/projectDocument.ts。Named Views 透過 src/ui/NamedViews.tsx 及 store.ts 擷取版本。
- sourceStale 代表原 PA 已落後，仍可能有同步語意。語意 stale 則表示有未映射的行為編輯，保留最後模型和圖形並拒絕 Fresh。加入註解即可重現，原工作階段可 Undo。重開後無舊歷史，請保留同步版本。勿用舊 PA 覆蓋已編輯的圖。

## 實測及已知限制

基準 93 檔 1178 項，現為 95 檔 1199 項，typecheck 和 production build 通過。Vite 有大型區塊提示。Chrome 16 組增至 17 組，60 次排版全通過，6 次 semantic、54 次 legacy。修正原來重開會遺失投影、Smart Open 未傳遞匯入失敗、階層操作使模型失去同步及 Fresh 的 Structured 路徑穿越目標節點等問題。代表圖的兩種版面都檢查了 pin 端點、箭頭、非零路徑和節點相交，密集圖仍需人工檢視文字位置。

68 項中 VERIFIED 8、PARTIAL 43、MISSING 17、IMPLEMENTED BUT UNVERIFIED 0、BLOCKED 0。五個完整示範 A 至 E 都是 PARTIAL。請使用驗收文件中的輸入逐項重現。直接選 T8 可見事件型中斷，無法指定重複使用中的第二次。T6 可改 joinSpec，但 Fresh 會拒絕相容圖。Data store and central buffer 無語意 buffer。Partition dimensions with notinlane 將多維資料展平成 lane。expansion 仍會被拒絕。這些進階項目不應由舊圖形座標推測。

## 後續優先順序

1. 先與 parser、Process Library 和 IUT 組確認正式 usage ID 和來源版本。建立可表示 region、trigger、handler 和 exit edge 的交易及驗證，先完成 A。為兩條出口、巢狀邊界、重接和區域移動增加 SVG 交點測試。
2. 共用前項區域記錄完成 B 的區域級指示器、非中斷 accept、typed exception 與摺疊。接著做 C 的 decision、merge、fork、joinSpec 及終止出口規則。
3. D 先補物件、共享 buffer、邊界 pin 與 expansion mode。E 保留分區樹、多維 membership、exclusion 和 allocate。最後依結構庫契約擴充專門動作及 SysML 流屬性。每次擴充都要測舊版相容、無座標重建及新工作階段重開。

## 可直接交給下一位 AI 的提示

> 請從 zty0508/UML-Behavioral-Diagram-Stage2 的 ghip/complete-activity-diagram 最新遠端版本另開工作分支。先閱讀 docs/ghip/HANDOFF-Phase2C.md、GHIP-requirement-matrix.md、GHIP-five-scenario-acceptance.md 及老師的 TaskActivityDiagram--GHIP.docx。重跑完整檢查和 Chrome 基準。優先完成示範 A，確認正式 IUT 可用欄位，依使用 ID 綁定區域、觀察事件與既有中斷出口。不得靠顯示名稱選第一筆或建立假替代節點。沿用 semanticDocument、交易、版本化儲存和 Fresh Projection。驗證移動、改接、重綁、Undo/Redo、隔離工作階段及兩種排版後只有正確邊界有閃電。保留相容路徑，更新矩陣和驗收紀錄，不更改 main。
