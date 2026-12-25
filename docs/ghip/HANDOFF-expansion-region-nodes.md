# 7.4 與 7.5 擴展節點

基底 5a175b36a9945631a0c37d9f46b260339b0574df，沿用 7.1–7.3、情境 D 的 accepted AST 與本機 dataBindings。見 tests/activity/expansionCollections.cjs。7.4 在既有頂層三種模式及 ref ProcessOrder 範圍 VERIFIED。7.5 READY WITH LIMITATIONS。

semanticIntegration、semanticData 由明示的 boundary 與物件流 Pin ID 取得額外集合，剩下一個具型別的輸入與輸出沿用 items、results。多個未指定 Pin 會拒絕，不自行配對。semanticStructured 將區域及邊界歸屬納入父層內外流。editor、model、uml-bridge 支援區域新增多個四格節點、未連線時換向、刪除及結構外包。沿用既有端點選擇器，每方向至少一個集合，區內同方向集合名須相異。既有識別碼不跟著名稱變更。

npm.cmd test -- tests/activity/expansionCollections.test.js tests/activity/expansionBindings.test.js tests/activity/semanticData.test.js tests/activity/structuredActivity.test.js 通過 48/48，新增 6 項。npm.cmd test 1429/1429，npm.cmd run typecheck、npm.cmd run build 通過，Vite 有分塊警告。啟動 Vite 5193，設定 CHROME_PATH 及 GHIP_ACTIVITY_URL 後 node tests/browser/activity-semantic-integration.cjs --collections 通過 1/1，%TEMP%/ghip-activity-browser-nz3pPs。檢查兩入三出、單一本體、非法同名、歷史、隔離 Smart Open、兩版語意與 SVG。最初關閉 Chrome context 時下載檔消失，測試已先讀回核對再複製。

未取得跨組 Collection ID、Element Type ID、巢狀 PA 多集合對照。已測結構父層包住擴展，尚未驗證 expansion 包 expansion。已接外部物件流者須先配置合法的結構邊界。多 Pin 密集圖仍可能有線條靠近文字。後續以情境 D 回歸既有 GUI 改接與位移。
