# 九人分工

每人交付三圖比較、共用模組、所屬圖種串接、commit、相容說明、正負／邊界測試及可重現的驗收證據。以下共用路徑以 `src/shared/hierarchy/` 為準。個人測試放 `tests/shared/hierarchy/<成員>.*.test.ts`，個人文件放 `docs/task3/<成員>-IMPLEMENTATION.md`。

| 人／分支 | 修改所有權與原生接點 | 驗收 |
|---|---|---|
| A1 `task3/a1` | `core/normalization.ts`、`adapters/sequence/model.ts`；SD AST/Pretty 匯入、包含輸入 | 穩定 ID、明確 parent 優先、合法推導、重複診斷、保留 operand 與 occurrence、往返 |
| A2 `task3/a2` | `validation/diagnostics.ts`、`adapters/sequence/rules.ts`；`editorState.js` 與 `svgEditor.js` 編輯提交 | operator、nesting、guard、operand、lifeline、順序；非法或循環無半成品 |
| A3 `task3/a3` | `view/navigation.ts`、`adapters/sequence/view.ts`；`layout/nesting.js` 幾何輸入、選取接點 | 多層定位／返回、失效安全復原、包覆與分隔線 |
| F1 `task3/f1` | `contracts/types.ts`、`core/queries.ts`、`adapters/smd/model.ts`；`regionHierarchy.ts`、`hierarchyMetadata.ts`、`types/hierarchy.ts` 共用查詢入口 | 空／兄弟／三層／LCA／非法 ID／循環、舊存檔及 PA、三圖查詢 fixtures |
| F2 `task3/f2` | `validation/transactions.ts`、`adapters/smd/rules.ts`；`regionValidation.ts`、`membershipSession.ts`、`useHierarchyModification.ts`、`hierarchyCreation.ts` 的交易及規則 | 三類建立、固定成員、入口、跨界、失敗／拒絕／取消，Undo/Redo |
| F3 `task3/f3` | `view/expansion.ts`、`adapters/smd/view.ts`；StateMachine Workspace 收合和 `visibleProjection.ts`、選單與提示 | 多層覆寫、收合恢復、刪除清理，維持邊界提示，PA 不變 |
| I1 `task3/i1` | `core/mutations.ts`、`adapters/activity/model.ts`；`hierarchy.js` create/remove/reparent 與寫回 | 新增、移動、解除、三層、保全成員和邊界流，舊存檔 |
| I2 `task3/i2` | `validation/structure.ts`、`adapters/activity/rules.ts`；`hierarchy.js` validate 與 `editor.js` 驗證／commit 接點 | 失效 ID、循環、部分重疊、入口、可達、Fork/Join、rollback 和 PA |
| I3 `task3/i3` | `view/visibility.ts`、`adapters/activity/{view,bridge}.ts`；AD loader、`hierarchy-ui.js` 顯示 | 多層可見性、選取、重新開啟、dev/preview、虛線框與 SVG/PNG |

A3、F3、I3 共管 `contracts/view.ts`，分別負責焦點、展開、可見性。既有檔案有共同接點時由責任人各改指定函式，如 A1 維護 parent 資料，A3 接入包含與畫面；AD I1 修改寫回、I2 修改驗證、I3 修改顯示及載入。共用型別介面變更須同步更新 docs、fixture 與 mock。

F1 的正式共用查詢及 SMD 串接已交付，可直接使用 [F1 API 和驗收紀錄](F1-IMPLEMENTATION.md)。

- Task 2（KN）由 F3/A3 提供階層結構與可見資料。
- Task 5（EOT）由 F2/I3 對接交易、歷史與焦點。
- Task 6（BC）由 A1/I1 確認 ID 與文件相容。
- Task 1（JMP）與 Task 7（RSD）由 F1/I2 確認入口、邊界及 PA 同步。
- Task 8（GH）由 A2 彙整各組驗收證據。
