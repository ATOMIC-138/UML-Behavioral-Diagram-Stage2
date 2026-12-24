# Group F 整合與驗收

**GROUP F INTEGRATED — READY FOR AFO INTEGRATION**

分支 [group/f-sd](https://github.com/YiTongLin0721/UML-Behavioral-Diagram-Stage2/tree/group/f-sd)，最終程式、測試與畫面 SHA `2cdd2d395662f6334788d7c718730037f05c747f`。下一筆僅提交本報告。含報告的交付 SHA 可用 `git log -1 --format=%H --diff-filter=A origin/group/f-sd -- docs/afo/reports/Group-F.md` 取得，避免檔案自我引用。

## 版本和整合範圍

獨立工作樹 AFO-F-Integration，起點 `edd4b701685170bb66b36834e399d19cd9af50f9`。依老師 TaskSequenceDiagram--AFO.docx 的第 24–35 項及正式指令 `e8462986aaf219efa60075080d43e6b6190db7da` 驗收。整合前共同庫 PR #3 仍為 open 且未合併。依序以一般 merge 保留以下歷史。

|來源和模組報告|來源 SHA|合併|
|---|---|---|
|[feature/f1-interaction-definition](F1.md)|780e497f27020805ca8a51c76ae5b8e600969b29|1576608|
|[feature/f2-reference-hierarchy](F2.md)|5508dbc71786f1059419253316ff8d617a38da8b|f895525|
|[feature/f3-occurrence-execution](F3.md)|9f6dcea038b16b986e25f4a8234be398fc9d1105|68ffc89|

F2 合併時在 editorState.js、layoutEngine.js、pretty/adapter.js 解決匯入與投影衝突。保留 F1 的 title、parameters、訊息覆寫與共用標籤，F2 收集有序成員和獨立使用 ID，最後共用一次投影。F3 保留原有 activation，獨立執行由 executionSpan 提供明確兩端，未替任意訊息推測區間。

## 正式 Workspace

- src/sequence/features/groupF.js 依序註冊定義、階層與執行。SequenceWorkspace.tsx 使用同一 mountEditor，右欄提供執行編輯，重開文件及切換頁籤時清理控制項和監聽器，最後一個 Workspace 卸載時反序解除註冊。
- diagramId 指向 interactionDefinition。訊息的 interaction 指向共用定義，使用 ID 索引 messageProperties。透過 Edit scope 選擇共用定義或單次使用。根層 interactionOrder.contents 與 operand.contents 保存有序子項目。ref.id 代表各次使用，targetDiagramId 指向共用定義，participantBindings、arguments、returns 各自保存。
- 藍點為 message 使用 ID 加 send / receive。白點為 execution ID 加 start / finish。選擇新增後依序點兩個藍點，選執行條或白點可重接、縮放區間或刪除。跨度與順序由事件決定。編輯、版面和儲存檢查失效端點。Auto Layout 依當前模型重新投影，保存導覽模式。
- 共享 message 座標留在局部空間。presentation.mapPoint 由內而外轉換一次，execution 邊界為畫布座標。一般及 compact 圖層分離，同生命線相交區間分配不同水平偏移。控制點只在互動畫布顯示。

## Inventory 24–35

✓ 代表以該列模組測試與整合驗證共同覆蓋。生成從無配置模型及解析後資料開始。直接操作含建立、屬性、適用的改接與刪除。再生以更新後的 SD 資料為準。各列沒有宣稱所有操作排列都曾在瀏覽器重跑。

|列|模型及生成|繪製、版面、SVG|直接操作與適用範圍|保存、重開、再生|證據|
|---|---|---|---|---|---|
|24 sd Name Frame|✓|✓|建立圖即建立框，改名保留 ID。根框無端點及獨立刪除|✓|F1、組合|
|25 Formal Parameters|✓|✓|增刪、名稱、方向、型別、return，無圖形端點|✓|F1、組合|
|26 Message Labels / Guards|✓|✓|新增及刪除訊息、單次或共用編輯、改接。條件獨立於分支|✓|F1|
|27 Signatures / Arguments / Results|✓|✓|定義簽章、個別引數與結果，隨訊息建立和移除|✓|F1、組合|
|28 Interaction Use|✓|✓|新增、改名、改目標、刪除|✓|F2|
|29 Reference Inside Operand|✓|✓|指定、調序、移入移出或刪除 ref|✓|F2、案例 3|
|30 Mappings / Arguments / Returns|✓|✓|每次使用獨立設定或清除映射與回傳|✓|F2、組合|
|31 Expand / Collapse / Navigate|✓|✓|右鍵框線收展，依路徑開啟定義。視圖無獨立端點或語意刪除|✓|F2、案例 3|
|32 Send / Receive Occurrences|✓|✓|隨訊息增刪、分別選取及附著，未知端不建立|✓|F3、組合|
|33 Activation Bars|✓|✓|明確建立、重接改變長度、刪除|✓|F3、舊圖|
|34 Nested / Overlapping Activations|✓|✓|建立獨立區間、改接及移除，層次偏移自動計算|✓|F3、組合|
|35 Execution Start / Finish|✓|✓|分別選取與重接，不可單獨移除必要端點|✓|F3、組合|

[定義測試](../../../tests/afo/group-f/interaction/definition.test.js) · [參照測試](../../../tests/afo/group-f/hierarchy/uses.test.js) · [執行測試](../../../tests/afo/group-f/occurrences/execution.test.js) · [組合測試](../../../tests/afo/group-f/combined.test.js)

## 實際案例

[輸入](../../../fixtures/afo/groupF.js) · [瀏覽器腳本](../../../tests/afo/group-f/combined.cjs) · [正式畫面](../../../fixtures/afo/group-f.png) · [匯出 SVG](../../../fixtures/afo/group-f.svg)

1. Case 3 採原式 `ref Pay alt ref Pay`。兩次 Pay 初始分別綁定 Client、Server，收展第一框後改為 Backup，再收合、儲存、重開、Auto Layout。第一框仍收合，第二框仍展開，綁定為 Backup、Server。再次展開可見兩個子圖。測試核對原 ID、分支順序及相同 Pay 目標。
2. Case 6 的 F 組部分使用 strict 內的訊息及巢狀 alt 參照，另以 project(raw, context) 提供三條有證據的執行區間。Editor 修改框名、引數、第一個 ref 及 inner 終點，重排生命線、切換 AD / SMD / SD、重開並再生。SVG 含三條執行、兩個子圖和更新後的呼叫，不含編輯控制點。模型測試另驗插入、刪除、拒絕懸空及跨生命線端點。完整 Case 6 待 O 組聯驗。

## 本次驗證

- Node 22.24.0。npm.cmd ci、npm.cmd run typecheck、npm.cmd run build、git diff --check 及 git diff --cached --check 通過。安裝出現 1 moderate、2 critical 與安裝腳本提示，建置有大於 500 kB 的 chunk 提示。未修改依賴或門檻。環境無 Python 3.12，未另跑 scripts/run_checks.py。
- npm.cmd test -- tests/afo 通過 6 檔 34/34，其中 F1 8、F2 5、F3 7、整合 5，共 25 項 Group F 測試。另有基準 9 項。npm.cmd test 預設並行通過 86 檔 910/910，含 Metrics 13/13。
- Edge 159.0.4402.78 無頭自動化通過。在專案根目錄將 NODE_PATH 指到既有 playwright-core 所在的 node_modules，執行 node tests/afo/group-f/combined.cjs。自啟本機 Vite，操作正式 Sequence Workspace。首次腳本誤用已有 meta.afo 的新格式測資及選到巢狀訊息，改用真正舊版 Layout 與父圖訊息 ID 後完整重跑。驗證無擴充資料的舊圖新增及刪除 Execution、案例 3、組合圖改接、切換與同文件重開後清除選取。程式比對保存資料、匯出內容與頁面錯誤。導覽視窗規格由 F2 測試驗證，未進行多視窗真人操作或課堂展示。
- 展示時以 case3() 的 Pretty JSON 或註冊後 combined() 的無座標原始模型匯入，雙擊 Pay 改 Lifelines 映射。點 Edit SD Frame 修改參數，雙擊訊息修改單次使用。透過 Save to Browser、開啟瀏覽器存檔、Auto Layout、Export SVG 重現。

## AFO 最終整合注意事項

- 本次唯讀核對 group/a-sd b8917bf 的 operands[].members。合組需按 kind 和 ID 對應 operand.contents，保留直接子項目順序、guard 及空分支，勿從 messageIds 推回全部成員。
- group/o-sd 9c35729 的 Ordering、Timing、Annotation 對局部訊息使用 mapPoint，Gate、Execution 已量測為畫布座標。合組保留兩種 activation layer、transforms、mapPoint、O 的 boundaries 與 annotationLinks，先量測 F 再量測 O，勿二次轉換。兩端分屬不同縮放系統或收合隱藏時，F3 暫不繪製跨框區間。未合併 O 或驗證完整 Case 6。
- upstream/main 6813f9f 已有 Process、Interaction、Condition、Structure 與 IUT，整合時以 usageId 和 siteId 關聯既有訊息使用，核對 operationRefId、形參型別及結果目的地，結構修改走 saveProcessRecord 或 splitUsage 等約定介面。本次未合入官方資料庫，未驗證寫回。未提供正式來源識別時，重新解析裸 PA 可能產生新 ID，不能用 occN 或顯示字串推測跨次對應。
- IOD Inline SD 尚待主機提供命名空間、穩定圖與使用鍵、保存及事件回呼。沿用 project、computeInitialLayout、mountEditor、destroy 與同一 SVG 匯出器。跨組聯驗與 AFO 最終交付不在本次範圍。
