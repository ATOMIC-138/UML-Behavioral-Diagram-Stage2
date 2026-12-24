# 6.8 活動參數節點

在 Activity Diagram 開啟 Process Algebra，選「6.8 · 活動參數節點（宣告 v1）」並載入。[範例](../../../src/activity/dataExample.ts) 在 context.options.activityDeclaration 宣告 review，三個參數的型別都是 Report。

1. 比對[初始 JSON](parameters-before.json)。左側 source 綁定 draft，右側 destination 綁定 approved。read 和 write 連到 Review 的輸入與輸出 Pin。
2. 將 source 改綁 approved，方向錯誤應回復原圖。再改綁 revision，將宣告名稱改為 Revised，並將 destination 的宣告改名為 Accepted。
3. 復原、重做並匯出，再匯入[編輯後 JSON](parameters-edited.json)。核對 activityData.graph 的參數 ID 與連線端點。原始 PA context 保留匯入前的宣告。
4. 執行 Fresh Projection。核對 [Smart](parameters-smart.svg) 和 [Structured](parameters-structured.svg) 的兩側節點中心落在活動框線上，且標籤為 Revised 與 Accepted，型別均為 Report。

[單元測試](../../../tests/activity/activityParameters.test.js) 涵蓋同名重綁、方向與型別錯誤、未知 ID 及兩種排版。[Chrome 測試](../../../tests/browser/activity-semantic-integration.cjs) 在 JSON 匯入後執行 Save Project，於獨立的瀏覽器工作階段重開整份專案，再執行兩種 Fresh Projection。[專案重開後匯出的活動圖](parameters-project.json) 與編輯後的 activityData 相同。新版宣告、舊檔相容性與跨組互通範圍見[接手驗收](../julie-handoff.md)。
