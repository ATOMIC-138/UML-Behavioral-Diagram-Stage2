# Group A 開發檢查點

基於 group/a-sd b8917bfb1270b436c5049414329fc24b47e2d4c4。保留既有 SD 方言，遇到舊入口無法接受的合法 PA 時，以官方 processLanguage.parseProcess 的子樹與 guards 投影。未改動 AD 或 SMD。

重跑方式

    npm.cmd test -- tests/sequence/afoProcess.test.js tests/sequence/afoExistingContract.test.js tests/integration/processCompatibility.test.ts --maxWorkers=2

已驗證案例 1 的巢狀順序與三種 strict 拼法、案例 2 的第三個 guard 編輯與 JSON 重開、案例 4 的重複互動投影。occ 編號僅代表一次生成內的分離，未證明跨生成身分。這是部分自動化證據。

## 恢復工作

Object : Type 已在 pretty 入口、編輯器、layout 接入 instanceId、instanceName、typeId、typeName。model.library.structure 或 context.structure 的 ID 決定顯示名稱。objectType、afoProcess、afoExistingContract 共 19/19 通過。正式 Workspace 瀏覽器和官方 Library 端到端同步仍待驗。
## Group A 整合輸入

保留 b8917bfb1270b436c5049414329fc24b47e2d4c4。新增 PA 轉接 9d840cd、Object : Type b6e64af、非同步語意 c3f7836、Reply 16d0773、Coregion 6871d6d。

- npm.cmd run typecheck、npm.cmd run build 通過。首輪 899/908，舊 parser 3 項及平移 5 項失敗，已限制 revised PA 至生成入口並避免無區段時查詢 DOM。Metrics 189ms 超出 150ms，隔離 13/13 通過。npm.cmd test -- --maxWorkers=2 最終 88 檔 908/908。未變更門檻。
- Edge 159.0.4402.78，提供 playwright-core 後執行 node tests/browser/afo-a.cjs。正式工作區匯入 fixtures/afo/group-a.json，在共用屬性編輯展開 Common fields 分別改 arguments 與 payload，右鍵 Add coregion，選同生命線兩事件，存檔重開及 Auto Layout 後匯出。證據 group-a.png、group-a.svg。點選區段端線可修改或刪除。
- PA 再生成另由 asyncKinds、objectType、coregion、replyUsage 測試。Reply 使用顯式 messageUsages，尚須正式 IUT 回寫。跨框座標、F/O 整合、所有 1–23 逐列瀏覽器驗收與六例最終版尚待確認。未執行真人驗收。
