# Task 3 共用階層架構

上游基準為 `ATOMIC-138/UML-Behavioral-Diagram-Stage2` 的 `3c45ba556e0564ae628fec02bef7a5050369a1c5`。Base 包含型別、模組入口、測試替身和 AD 載入握手。原編輯器仍使用現有操作。

F1 已將 SMD 的成員、父子關係和 transition scope 查詢接到共用索引。查詢的正式入口和其他圖種的呼叫方式見 [F1 交付](F1-IMPLEMENTATION.md)。

| 項目 | SMD | AD | SD |
|---|---|---|---|
| 資料／識別 | `graph.ts` 的 Region/State ID，`RegionNode.parentId`、`StateNode.regionId`；UML Composite 可含正交 lane | `hierarchy.js` 的 `hierarchies`、`id/parentId/childIds/memberNodes`；`memberNodes` 是遞迴集合，還有 entry、邊界 control/object flow 與 interface | `pretty/adapter.js` 保留 AST parent、occurrence ID 和 operand；`layoutEngine.js` 與 `nesting.js` 對舊資料用嚴格集合包含 |
| 查詢 | `regionHierarchy.ts` 有索引、循環防護、端點路徑與共區域，`hierarchyMetadata.ts` 另外累計成員 | `ancestors` 防循環，但依 `get` 重掃列表；`refresh` 重建 childIds 和邊界資料 | layout 建幾何父層與包覆；顯式父層（連同 null）優先，缺省才用集合；沒有一般階層索引 |
| 編輯／驗證 | `hierarchy.ts` 建立、重掛、解除及更新；`regionValidation.ts` 驗證入口、可達、固定區塊、跨界及正交規則 | `hierarchy.js` 建立／移除／更新；校驗單一入口、可達、Fork/Join、subset/overlap 和邊界流 | `editorState.js` 的建立、刪除、拖拉、resize 和 operand divider；維持 operator、guard、lifeline、訊息順序。無 SMD/AD 式子圖交易或一般 reparent 命令 |
| 交易／復原 | `membershipSession.ts` 草稿與 stale 檢查，`useHierarchyModification.ts` Accept/Reject；接受後寫回與歷史同步 | `hierarchy-ui.js` 保留 draft，`editor.js` 快照、驗證、還原與 undo/redo；Reject/Esc 清草稿 | `svgEditor.js` 以 clone/update/emit 連接 Workspace；分隔線與拖動屬既有編輯，沒有 AD/SMD 的階層 Accept/Reject |
| 顯示／導覽 | 右鍵收合、Inspector 和 `visibleProjection.ts` 的外層 proxy；`hierarchicalLayout.ts` 使用 Region 作用域 | 虛線 frame、候選色和父層名稱，仍在同畫布；無原生收合棧；沿用 SVG/PNG 匯出 | `encloseChildren` 幾何包覆、guard 與 operand；沿用 selection，無原生子層巡覽或收合 |
| 儲存／PA | `serialization.ts`、舊 F&O JSON，`metadata.task2Hierarchy` 的 entry 與 PA pending/synchronized | `storage.js` 支援 v1/v2 JSON、原欄位與 PA；真實語意編輯會清除 `meta.processAlgebraSynchronized` | `persistence/storage.js` 接 LayoutModel、RawDiagram、Pretty；保留 `meta.source/context` 和原存檔，語意變更由 `svgEditor.js` 標記轉換來源已過期 |

## 採用與吸收

- 用 SMD 的顯式 parent、索引與安全路徑作共用查詢起點。用 AD 的集合檢查與子層一致性設計可配置的結構檢查。用 SD 的 AST parent 優先和合法舊資料才推導 parent 的規則設計標準化。
- SMD 的草稿先驗證再套用，AD 的失敗回復與保留成員解除群組，分別提供交易與純資料變更的基礎。學習 SMD 的展開狀態和 AD 的非侵入顯示，將 view state 與模型分開。
- 原始資料經 adapter → A1 normalization → F1 index/query。I1 建候選、I2 先做結構驗證、A2/F2/I2 的圖種規則做語意驗證、F2 產生可原子安裝的原生文件。A3/F3/I3 消費只讀索引。
- 圖種保留自己的 UML 控制流／事件／訊息語意與渲染。進入現有程式後，以共用演算法替換通用走訪，舊入口可保留作格式相容層。Layout 的幾何演算法、Undo/Redo host、Smart Open、BDD、轉換與 PA parser 沿用原入口。

## Activity 載入

Vite loader 在 classic scripts 載入前發布 `window.AFIActivityHierarchy`。版本 1 的 `ready` 物件提供 `stageEdit`、`validate` 和 `projectView`。瀏覽器和 Node 測試共用同一份 ESM 服務。原生引擎沿用既有掛載順序，並在存取服務前確認版本與狀態。
