# 情境 E • Partitioned Activity

基底 398c0c9f43717b79b35071a7d721512d66786cb9。VERIFIED，範圍為 Station V2 與本機配置對照。node tests/browser/activity-semantic-integration.cjs --partition-demo 1/1。證據在 %TEMP%/ghip-activity-browser-p0iyQA，包含 e-before、e-assigned、e-undo-assignment、e-redo-assignment、e-project、e-restored 及兩種 Fresh 的圖與 JSON。完整測試見 tests/browser/activity-scenario-e.cjs。

透過 BDD 開啟 Station Library，在 AD 以 src/activity/partitionExample.ts 的 PA 與 context 生成。先驗 receiverRoleId 改名與歷史，再生成 Department、Location 兩維度與 Company 父層。Finance 移至第一欄並改名 Billing，結構 R1 改為 orderSensor，切換 R2 後復原。核對 project.structure 儲存的 id、ownerId、typeId，兩版 SVG 中唯一 Company 及 d1-p2 群組上的 data-allocation="R1"。iCheck 指派與 d1-p1、d1-p3 排除並存，矛盾修改被拒。iQuote 切換至高雄後 Undo、Redo，調寬及同欄拖動不改行為。關閉原 Chrome context，完整專案、JSON、Smart Open、兩版 Fresh 和命名視圖均比對模型。

尚未驗證外組提供的任意模型、三維度、混合區域，不能以標題猜測無法解析的識別碼。
