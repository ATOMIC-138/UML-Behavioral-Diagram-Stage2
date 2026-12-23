# GHIP Phase 2B-2 結構編輯驗證

起點為 origin/ghip/complete-activity-diagram 的 94adb4b32d64274c00d6ff042f7c20eb6002abdc。工作分支 ghip/phase-2b2-structural-editing。前置修正 1ebf51c 的 [情境 C](phase-2b1-verification.md) 重現個別欄位改成 Receipt 後，未同步的批次欄位在新增時把 Ticket 寫回。兩種改名也留下舊值。修正後保留未提交草稿並拒絕過期內容。

## 實作與交易

- src/ui/ActivityWorkspace.tsx、public/activity-lib/editor.js 提供六種節點、控制流、物件流及 Inspector 端點選單。建立節點時以泳道限制後的實際尺寸檢查重疊。測試曾重現新活動蓋住接續點，修正後在同一位置放置可通過幾何檢查。
- src/activity/semanticDocument.ts、semanticEditing.ts 擴充 pin 的 side、role、offset，以及邊的名稱和限制。一般節點刪除、整批 pin 和邊文字沿用 applyActivityTransaction。新建 action 分配獨立定義、usageId 和節點 UUID。刪除時先刪相連邊，再移除節點，退役節點、pin、邊和使用 ID。共享定義及歷史 PA 對照仍保留。call 的標籤與 processId 分開。
- src/activity/semanticGuiEditing.ts 在舊圖驗證後對命令批次做完整驗證。src/activity/semanticProjection.ts 從新模型重新投影。新投影和經過 prepareInput、階層檢查的圖形草稿皆須符合模型才進入一次 commit。失敗時丟棄草稿。Undo/Redo 沿用文件、投影及 revision 快照。
- src/activity/semanticIntegration.ts 在相同 PA 與 context 下保留已修改的圖結構，避免重新套用原始線性順序。sourceStale 反映原始 PA 已落後。有效編輯的 semanticStatus 仍為 synced。移動和改路徑維持現有版面歷史。未支援的行為編輯仍使用 stale 防護。
- 物件流須由輸出 pin 到輸入 pin，驗證所屬節點和方向。多個候選時依編號選擇明示 ID。控制流不可連 pin，初始節點不可有入邊，終止節點不可有出邊。仍有連線的 pin 不可單獨刪除。批次欄用方向和唯一名稱對應原有 pin，遇到同方向同名時要求先用個別欄位區分。個別改名以 ID 操作。批次直接換名稱視為刪除與新增。

## 可重現證據

Windows 執行 npm ci、py -3 scripts/run_checks.py。基準及 2B-1 各 93 檔 1174 項通過。2B-2 為 93 檔 1178 項通過。三次 typecheck 和 production build 均成功。最後一次 Vite 提示壓縮後有區塊超過 500 kB。

| 驗證項目 | 測試與結果 |
| --- | --- |
| 六種節點、兩種流、連帶刪除及復原 | tests/browser/activity-semantic-integration.cjs 的 Phase 2B-2 透過工具列、畫布、Inspector 和 Undo/Redo 通過。call 的 prompt 由測試填入 ProcessA |
| 重接與拒絕 | 同一測試重接控制流與物件流兩端，保留 ID、guard、name、constraint。拒絕連至 initial、空 pin 端點及移除連線中 pin |
| 文件隔離 | 同一測試建立 Linked flow 視圖，刪除節點後開啟副本，確認副本無先前 Undo，返回暫存工作後可復原原物件流。另測換圖、分頁、legacy T8、SVG 和 JSON |
| 新模型重新投影 | tests/activity/semanticGuiEditing.test.js 使用 drawSemanticActivity 重新建立 smart 與 structured 圖，驗證重複 iCancel、不同 usage、方向、位置、role、物件流和邊文字。Chrome 另以原 PA 重建並比較邊 ID |
| 回復與階層 | 同檔測試拒絕連線中 pin 刪除、錯誤 owner、不一致候選圖和移除子活動入口，原始模型及圖不變。既有 tests/activity/hierarchy.test.js 與 tests/shared/activityNamedViews.test.ts 全數通過 |
| 版面與匯出 | tests/activity/semanticIntegration.test.js 比對既有引擎輸出、prepare、JSON 序列化往返與 SVG 記號。Chrome 另逐例生成、下載 JSON 與 SVG、比較節點和邊數、檢查 SVG 及 runtime exception。新增節點情境檢查節點框不相交且連線路徑非零 |

## Chrome 逐例結果

16 組 PASS，無未捕捉的 runtime exception。以下兩欄均代表通過，記錄使用的路徑。合計 60/60，semantic 6、legacy 54，與基準分流相同。

| 範例 | smart | structured |
| --- | --- | --- |
| T1 Basic sequential flow | semantic | semantic |
| Sequence continuing into the enclosing process (C) | semantic | semantic |
| T2 Alternative branches | legacy | legacy |
| T3 Guarded alternative | legacy | legacy |
| Loop with bounds and guard | legacy | legacy |
| Decision with an empty branch | legacy | legacy |
| T4 Parallel execution | legacy | legacy |
| T5 Fork and join (3 branches) | legacy | legacy |
| T6 Conditional join | legacy | legacy |
| T13 Nested expressions | legacy | legacy |
| Flow final vs activity final | legacy | legacy |
| T7 Swimlanes | legacy | legacy |
| Lanes with decision and parallel work | legacy | legacy |
| Nested partitions (named group) | legacy | legacy |
| Object partitions: swimlanes[object] | legacy | legacy |
| notinlane restriction | legacy | legacy |
| Partition dimensions (Role × Phase) | legacy | legacy |
| Partition dimensions with notinlane | legacy | legacy |
| Object node between pins | legacy | legacy |
| Several pins and object flows | legacy | legacy |
| Data store and central buffer | legacy | legacy |
| T11 Process reference | legacy | legacy |
| Accept, send, call, time event | legacy | legacy |
| T9 Accept event | legacy | legacy |
| T8 Interruptible region | legacy | legacy |
| T10 Exception handling | legacy | legacy |
| Exception handlers (two exceptions) | legacy | legacy |
| T12 Activity final attribute | semantic | semantic |
| Interrupt around a loop | legacy | legacy |
| Notes attached to actions | legacy | legacy |

## 限制與 Phase 2C

目前範圍為 action、call、initial、connector、flowFinal、activityFinal、控制流和直接 pin 物件流。尚未把進階 PA、區域中斷、例外及物件節點路徑轉成新語意交易，這些仍由相容路徑處理。轉換元素種類或編輯其他未支援結構可能使語意過期。保留已有 usage 與來源綁定，未新增正式 IUT 接口或外部 process 清單查核。物件流檢查方向和擁有者，允許分步修改兩端型別。幾何檢查限於新增情境，未逐張審查所有文字及路徑。現有 JSON 匯出保存版面，跨工作階段語意儲存、開啟後重新投影與完整 68 項驗收待後續處理。詳見 [交接文件](HANDOFF-Phase2B2.md)。
