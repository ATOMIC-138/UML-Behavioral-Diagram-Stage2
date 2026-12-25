# 活動分區 7.6–7.13

基底 3f0c653984fa2120506da1b210a2984fd303c0e2。保留原本原生 partitionFacts、partitionBindings、plan 和 activityPartitions v1。由 semanticPartitions.ts 驗證及重建，editor.js 沿用 Inspector、Undo/Redo，新增父子跳轉，依明示的同層 children 順序匯入，拒絕重複及跨層群組，移除最後一個已選後代時同步排除無效的父層明示指派。

|列|本機驗收|範圍|
|---|---|---|
|7.6|VERIFIED|調寬、排序及同泳道移動維持成員，跨欄拖動由 editPartitions 建立明示指派|
|7.7|VERIFIED|同名群組按 ID、群組標題跨欄與匯入順序|
|7.8|VERIFIED|普通多成員、分維度選擇，繪圖取第一個位置，完整清單在 Inspector|
|7.9|VERIFIED|隱性排除、拒絕祖先衝突、改名重建|
|7.10|VERIFIED|Station receiverRoleId、結構改名與同名物件|
|7.11|VERIFIED|兩維度各自重排、交換軸，不支援第三維度|
|7.12|VERIFIED|新增子層、父子導覽、順序、循環拒絕及重建|
|7.13|VERIFIED|Station R1/R2 配置、改名與 SVG 身分，外組交換待確認|

npm.cmd test -- tests/activity/semanticPartitions.test.js 39/39，新增各列各一及排序、隱含父層兩案。npm.cmd test 1441/1441，typecheck、build 通過，有大型分塊警告。node tests/browser/activity-semantic-integration.cjs --lanes 1/1，見 tests/browser/activity-partition-tree.cjs，證據 %TEMP%/ghip-activity-browser-aTIxnu。從 src/activity/partitionExample.ts 內建範例直接生成、編輯多成員、歷史、建立父子與導覽、改名及第二維重排，關閉後隔離重開並比較兩版完整圖及 SVG。7.10、7.13 的共用庫 GUI 另見情境 E。未宣稱支援任意混合區域、外組 IUT 與配置交換。
