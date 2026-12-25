# 情境 D • Data and Expansion

基底 5e81c73f2f1900b16db5faec4c78b7f879519825。VERIFIED，範圍為第 10 節本機示範。從 src/activity/dataExample.ts 的 accepted expansion PA 和本機物件流投影，無既存圖面。用 Inspector 改 deskOrder 名稱、deskFlow 限制及獨立離散速率 12 Hz，拒絕錯誤跨界，改接與復原，拖動及調整邊界，切換 stream，復原重做。檢查唯一 queue、兩條生產流 ID 與 Pin、下游 collect、consume、produce、archive、模式及四格節點。另建立及刪除新區域。儲存、關閉環境、隔離專案與 Smart Open、雙版 Fresh 和 SVG 比對。修正 renderer.js 水平流速率蓋住 Pin 標籤，兩版截圖均重新檢查。

npm.cmd test -- tests/activity/scenarioDataRate.test.js tests/activity/semanticFlowRates.test.js tests/activity/semanticData.test.js 通過 53/53，新增 2 項含同一輸出直連與經緩衝路徑。node tests/browser/activity-semantic-integration.cjs --data-demo 通過情境 D 及 7.5 改接兩案，%TEMP%/ghip-activity-browser-LirVXC。瀏覽器環境同 A。見 activity-scenario-d.cjs 與 activity-expansion-bindings.cjs。

個別需求沿用 6.1–3 Pin、6.6 緩衝、6.9–12 控制及物件流、名稱、Guard、9.10–11 速率。6.4–5、6.7 的範例狀態可重建，6.8 並非本示範必要條件，6.13 本次只測一般限制。9.4–6 已有 round2 版本，預定於候選分支整合測試。7.4 頂層模式可用，7.5 正式集合型別交換仍待補。
