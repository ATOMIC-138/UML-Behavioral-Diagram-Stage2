# I1 共用階層結構操作與驗收

2026-12-12。起始 main 5178f23，工作樹乾淨，含 F1 f0f3b88。個人分支 task3/i1-mutations。依據 Downloads 的 NewAssignmentDueMondayNight.docx（未找到同名 PDF）與 AFI 九人詳細分工 PDF。老師要求三圖整合，I1 的正式寫入範圍是 AD。SMD 和 SD 目前只有共用操作的資料測試與原生回歸，尚待各負責人串接。

## 三圖比較與選擇

|來源與函式|可取之處及限制|採用、移除與保留|
|---|---|---|
|SMD 的 src/model/hierarchy.ts（createHierarchyModel、placeRegion）、regionHierarchy.ts（indexEndpointRegions）、hierarchyMetadata.ts（indexRegionMembers）、src/editor/hierarchyCreation.ts 和 useHierarchyModification.ts|以新資料描述移動、移除及子層提升，F1 索引能分辨直接與遞迴成員。原生 Region 位置、入口及驗證依賴 StateMachineDocument。|選為資料變更基底。以 parentId 為準，從 F1 取得 children。保留 composite、正交區域、固定成員、entryByRegionId、跨界 transition、PA 與草稿歷史於 SMD。|
|AD 的 public/activity-lib/hierarchy.js（maximal、validate、create、accept、remove、refresh）、hierarchy-ui.js（modify、accept、reject）|三種建立與單一入口規則完整，但直接 push、splice、改 parent 會立刻改原圖。memberNodes 包含整個子樹，無法直接當 direct。|吸收整組子層移動與解除後保留節點。移除三個寫入入口的手動結構操作。保留可達性、Fork/Join、成員候選、語意、畫框、控制與物件流方向、介面和 PA 更新。|
|SD 的 src/sequence/layout/nesting.js（isDirectOrContainedChild、encloseChildren）|明確 AST parent 即使成員相同也有效。舊資料使用嚴格子集，不能從相同集合推導方向。包覆只調整幾何，沒有對等的通用解除操作。|採明確父層優先，允許空直接集合。保留原生 fragment、operand、guard、lifeline、訊息順序和舊版排版推導。|

## API 與交接

- src/shared/hierarchy/core/mutations.ts 的 mutations.propose({base, operations}) 回傳 Result。依序套用 add、reparent、set-membership、ungroup。以 F1 檢查原始資料和每步結果。每步重建索引，成本與節點、成員及直接關係總數成正比。重複加入、移除非直接成員、未知參照和循環失敗，整批不寫回。允許 F1 支援的跨容器共享，重疊政策及能力檢查留給圖種與 I2。解除時直屬成員及子層提升一級，根解除後成員仍在 members。只讀欄位共用參照，保留 revision 和 documentKey。
- adapters/activity/model.ts 的 activityModelAdapter.read 產生 NormalizationInput。A1 完成前 activitySnapshot 使用 activity:hierarchy: 與 activity:member: 加原生 ID，缺 parent 視為根，不猜測舊檔歧義。從遞迴集合扣除直接子層覆蓋範圍。父子同集合時父層可無直接成員。F1 API 足夠，沿用 hierarchyFailure 等待 A2。
- stageActivityEdit 是經 AD 驗證後的內部接點。create、accept 帶 record，remove 帶 id。共用結果重建 childIds 並核對遞迴集合，保留原生順序。refresh 先更新候選邊界與幾何，install 再沿用舊物件身分，保留 UI 持有的參照。一般圖形編輯及載入仍需 refresh 重新推導 childIds。Reject 不呼叫 install。F2 應以正式文件鍵及版本取代暫用 active、draft，提交前接 I2 和版本檢查。
- src/activity/loadActivityEngine.ts 在 classic script 前提供暫用 window.AFIStageActivityEdit(document, edit)，待 I3 收入正式 bridge。未改 contracts-only 握手。tests/activity/loadActivityLib.js 注入同一 TS 函式。單獨載入 hierarchy.js 的其他宿主也須提供此服務才可編輯。

## 驗收紀錄

|檢查|修改前|修改後|
|---|---|---|
|npm ci（略過 audit、fund）、npm run typecheck|通過|通過|
|npm test|48 檔 540 項通過|50 檔 552 項通過|
|npm run build|通過，chunk 提示|通過，chunk 仍超過 500 kB|

tests/shared/hierarchy/i1.test.ts 在三種 F1 fixture 從空樹建立三層、移動、加入移除、提升與檢查索引，另含八項失敗回滾案例。tests/activity/i1.test.js 測舊式輸入、三種建立、等集合、縮小再擴大、解除、兩類流與自訂欄位、JSON 重開。既有 F1 及 AD 測試預期未修改。

Edge 瀏覽器驗收使用外部 playwright-core 1.58.2 與 Python Playwright，未變更套件清單。初次沙箱啟動 esbuild 遇 EPERM，改在授權環境執行。npm 提示 core-js 與 esbuild 安裝腳本政策。未執行遠端 CI、團隊合併或其他瀏覽器。

|瀏覽器腳本|結果及覆蓋範圍|
|---|---|
|node tests/browser/task3-base.mjs|開發與正式預覽通過。classic 握手、AD 重開、巢狀 SD 往返、BDD Smart Open。|
|node tests/browser/stage2-regression.mjs|通過。三圖工具列、SMD 三種建立、SD 與 AD 儲存重開、排版及 SVG。|
|node tests/browser/o3-modification.mjs|通過。SMD 修改、Accept/Reject、巢狀及儲存重開。|
|python scripts/e2e_activity_hierarchy.py http://127.0.0.1:4179/ %TEMP%/i1evidence|正式預覽 23/23。AD 三層開檔、Rooted、Nested、刪框留節點、Undo、草稿色彩、Esc、Accept、SVG、Smart Open、非法編輯回滾。Enclosing 由 Vitest 驗證。暫存證據為 activity-subactivity.png 和 saved-with-hierarchy.json。|
