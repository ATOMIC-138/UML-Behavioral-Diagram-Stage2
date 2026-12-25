# Group O 整合驗收

**GROUP O INTEGRATED — READY FOR AFO INTEGRATION**

交付分支 [group/o-sd](https://github.com/YiTongLin0721/UML-Behavioral-Diagram-Stage2/tree/group/o-sd)。最終程式、測試及圖檔交付 SHA 為 `de4eb691b5d0d71cbfe3720177140147f0db6c5d`。其後僅提交本報告。含報告的交付 SHA 可用 `git log -1 --format=%H --diff-filter=A origin/group/o-sd -- docs/afo/reports/Group-O.md` 查得，避免報告自我引用。結論限 Group O，正式跨組案例仍待整合。

## 版本與衝突

獨立工作樹 AFO-O-Integration，起點為 origin/group/o-sd 與 Foundation 共用的 `edd4b701685170bb66b36834e399d19cd9af50f9`。開發指令版本為 `e8462986aaf219efa60075080d43e6b6190db7da`。依下表順序以一般 merge 保留歷史。

|來源與原報告|交付 SHA|合併|
|---|---|---|
|[feature/o1-ordering-gates](O1.md)|3f3b12c0f8d3dd713cecf192e6bb0bd140a40cbc|d1ab69a|
|[feature/o2-time-duration](O2.md)|3f5a015e7b530a5737e41f4d38f5dca4c0351d49|bc8e379|
|[feature/o3-invariants-constraints](O3.md)|1c31b8c5b49b84202809ff357d9b90aa11535097|04c2921|

第三次合併時 SequenceWorkspace.tsx 保留兩側控制項、掛載及清理。sequenceSvgRenderer.js 保留 annotationBoxes、執行端與邊界量測，共用由內而外的 mapPoint。後續整合做了以下調整。

- src/sequence/features/groupO.js 集中註冊 ordering、timing、annotations，最後一個用戶卸載時反序釋放。正式 Workspace 右側提供 Timing，沿用同一 editor、editFeature、meta.afo.records 及 renderer。換圖時清理監聽器，訊息或時間資料改變時更新選單。巢狀子圖點擊不選取同 ID 的父圖項目。
- Ordering 不再覆寫訊息原始座標。Timing 量測標籤錨點，Note 讀取實際 Gate 與 Timing 幾何，已轉換的 Execution 與 Gate 不重複轉換。模型記錄身分、端點及語意，座標由 layout 和 measure 決定。
- Auto Layout 遇到 Group O 資料時從目前模型再投影，保留編輯、刪除及使用身分。沿用 storage 驗證、瀏覽器儲存、JSON 和 SVG 匯出。表達式與顯示文字分開保存，觀察名稱改動不會自動改寫自由文字公式。

## Inventory 36–45

下表 ✓ 表示在現有 SD 契約下由模組及整合測試共同驗證。生成使用合法 Pretty 輸入或結構化 fixture 搭配已解析記錄。操作涵蓋新增、屬性編輯、改接與刪除，含相依保護。各欄不代表每種排列都曾在瀏覽器操作。GeneralOrdering 以兩端方向及作用範圍作為屬性，沒有獨立名稱要求。

|項目|模型及生成|繪製及版面|新增／屬性／改接／刪除|重開及再生|SVG|主要驗證點|
|---|---|---|---|---|---|---|
|36 GeneralOrdering|✓|✓|✓|✓|✓|send、receive、循環拒絕、插入後身分|
|37 StateInvariant|✓|✓|✓|✓|✓|condition、生命線及事件位置|
|38 Continuation|✓|✓|✓|✓|✓|跨線覆蓋、對稱配對及解除|
|39 Formal / Actual Gates|✓|✓|✓|✓|✓|角色、邊、名稱、ref 範圍與配對|
|40 Time Observation|✓|✓|✓|✓|✓|名稱、單端點及引用保護|
|41 Time Constraint|✓|✓|✓|✓|✓|事件、觀察、公式及單位|
|42 Duration Observation|✓|✓|✓|✓|✓|起訖事件和名稱|
|43 Duration Constraint|✓|✓|✓|✓|✓|起訖、範圍、單位及無效值拒絕|
|44 General Constraints|✓|✓|✓|✓|✓|expression 與顯示文字、多目標|
|45 Explanatory Notes|✓|✓|✓|✓|✓|拖移、文字、改接、跨模組錨點及舊註記|

## 重現與結果

- npm.cmd ci 成功，未變更依賴或門檻。安裝時有 1 moderate、2 critical 警示，未執行 audit fix。驗證使用 Node 22.24.0。npm.cmd run typecheck、npm.cmd run build、git diff --check、暫存區差異檢查通過。Vite 有超過 500 kB 的 chunk 警告。
- npm.cmd test 預設並行 86 檔 937/937 通過，含 Metrics 13/13，未觸發隔離重跑。專項可用 npm.cmd test -- tests/afo/group-o。共 52/52，含 [Ordering](../../../tests/afo/group-o/ordering/ordering.test.js) 7、[Timing](../../../tests/afo/group-o/timing/timing.test.js) 15、[Annotations](../../../tests/afo/group-o/annotations/annotations.test.js) 25、[Combined](../../../tests/afo/group-o/combined.test.js) 5。
- [Combined fixture](../../../fixtures/afo/combined.js) 在註冊後呼叫 combined()。同圖包含三次使用、兩個 Pay、兩層 activation、兩個 gate 及其餘九類。測試逐筆比對儲存、重開、JSON 往返及再生記錄，驗證刪除保護、其他模組不被覆蓋、交換生命線位置、ref 收展、compact 座標、隱藏和匯出。
- [正式 Workspace 腳本](../../../tests/afo/group-o/combined.cjs) 使用外部 playwright-core 及 Edge 159.0.4402.72。將 NODE_PATH 設為工具的 node_modules，於根目錄執行 node tests/afo/group-o/combined.cjs，使用 127.0.0.1 連接埠 5197。首次冷啟動 9 秒逾時，增加導覽等待後成功。舊版 SD 四種時間項目逐一新增、改接及刪除。整合圖改觀察名稱、Gate 所屬 ref 和 invariant，Save to Browser、重開、Auto Layout、SD → AD → SMD → SD、核對儲存資料及實際下載 [SVG](../../../fixtures/afo/group-o.svg) 通過。[畫面](../../../fixtures/afo/group-o.png) 顯示正式面板及圖表。切換只驗證工作區切換與 SD 保留。
- 另重跑各模組 browser.cjs。O1 Edge 通過，O2 Chrome 158.0.8127.108 示範頁通過，O3 Edge 首次載入超過 6 秒，預熱 Vite 後原腳本通過。未執行真人手動驗收或課堂 Live Demonstration。

## 正式案例與交接

**Case 4 外部阻塞。** tests/afo/integration/baseline.test.js 實際輸入 `i1 >> i2 >> i1` 得到 `Expected '.' or 'strict' after the interaction. at character 4`。合法 `i1 . i2 . i1 . C` 及持久使用 ID 測試通過。前插後 middle.send 仍連往 last.receive，沒有轉向第一個 i1。尚待新版 Parser、Process Library / IUT 穩定使用鍵及回寫。不得用 occN 推斷跨次解析身分。

**Case 6 部分驗證。** Gate、既有雙層 Activation、時間區間、Invariant、Note 和巢狀參照同圖通過。重排、收合展開由 SVG 自動化測試驗證，瀏覽器另驗實際匯出。舊排版未指定位置的 ref 每隔 70px，預設高度可能重疊。fixture 明訂高度 66 和 180，測試檢查兩框分離。仍需 F2 正式 bindings 和 F3 獨立 Occurrence / Execution 及密集排版聯驗。

本次核對 upstream/main `64cf31911c4b2ee0bedef5bf7ee8a4bfe5368f69` 未取得上述新版契約，F2、F3、group/f-sd 及 integration/afo-sd 仍在 Foundation。IOD Inline SD host 尚未聯驗。AFO 整合時依共同順序只註冊一次 Group O，保留 renderer 的量測階段、storage 驗證、編輯交易與 Workspace 卸載。取得外部契約後再驗正式 PA、回寫、ref 綁定、獨立執行端及 IOD。未合入 A、F 或執行最終整合。
