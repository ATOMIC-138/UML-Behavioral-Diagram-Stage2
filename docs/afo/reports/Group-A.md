# Group A 開發檢查點

基於 group/a-sd b8917bfb1270b436c5049414329fc24b47e2d4c4。保留既有 SD 方言，遇到舊入口無法接受的合法 PA 時，以官方 processLanguage.parseProcess 的子樹與 guards 投影。未改動 AD 或 SMD。

重跑方式

    npm.cmd test -- tests/sequence/afoProcess.test.js tests/sequence/afoExistingContract.test.js tests/integration/processCompatibility.test.ts --maxWorkers=2

已驗證案例 1 的巢狀順序與三種 strict 拼法、案例 2 的第三個 guard 編輯與 JSON 重開、案例 4 的重複互動投影。occ 編號僅代表一次生成內的分離，未證明跨生成身分。這是部分自動化證據。

## 恢復工作

Object : Type 已在 pretty 入口、編輯器、layout 接入 instanceId、instanceName、typeId、typeName。model.library.structure 或 context.structure 的 ID 決定顯示名稱。objectType、afoProcess、afoExistingContract 共 19/19 通過。正式 Workspace 瀏覽器和官方 Library 端到端同步仍待驗。下一步處理 async call/signal、reply、coregion、其餘 1–23 與 Workspace 驗收。完成後才推送 Group A。integration/afo-sd 工作樹已建立，仍在 edd4b701685170bb66b36834e399d19cd9af50f9。整合前重新 fetch 並確認 F b6286b9、O 9c35729、upstream 6813f9f 的後續變更。尚未進行三組合併、正式共用資料回寫、IOD、完整測試、瀏覽器驗收或官方提交。
