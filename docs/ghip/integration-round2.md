# GHIP 第二輪整合驗收

`ghip/integration-round2` 從 Julie 的 `cd388f8` 建立。該提交包含 `81ae0be` 的第一輪整合、`063f27b` 的 7.1 結構節點整合，以及 9.9 的活動邊界參數 Streaming。A 的 9.1、9.2 提交 `83e79f3` 已在這條祖先路徑。

## 本批已整合

- **9.6** 沿用 A 的 `50aebdc`，以物件流的 `transformationBehavior` 保存參照和前後型別。獨立 SVG 標註沿用既有連線，計入圖面邊界，並避開同一條流上的 Rate、Weight 等標註。C 的 `ed8784d` 提供舊檔驗證與兩種速率的 Chrome 往返案例。讀入 C 檔案時，將 `transformation.behaviorId` 轉成 `transformationBehavior.reference`。若同一條流的兩份參照或型別值衝突，會拒絕開啟並提示原因。[轉換驗收](transformation-behavior.md)
- **9.7** 納入 A 的 `6cc0a7e`。運算式屬於 Decision 節點，Guard 及其邊 ID 由原有分支模型管理。B 的嚴格順序及平行成員重排保留原先的身份對照，重建時另帶入 Decision 運算式。[Decision 驗收](decision-input-behavior.md)
- 同一條活動參數物件流的聯合測試涵蓋 Transformation、Selection、Weight、零 Probability、Rate 與 Streaming。儲存重開及兩種 Fresh Projection 都核對活動參數、邊與 Pin ID。[聯合測試](../../tests/activity/edgeWeight.test.js)

## 測試

- 基底 Vitest 122 檔、1,531 項通過。整合後專項 139/139，完整 Vitest 124 檔、1,540 項通過。TypeScript 和 Production Build 通過，Vite 顯示大型分塊警告。
- Chrome 9.6、9.7 專項通過，包含 C 舊版 JSON 的 Smart Open、原連線及節點識別、Undo／Redo、跨工作階段重開及 Smart／Structured Fresh Projection。
- Chrome 主套件 33 組通過，含 Smart／Structured 共 60 組排版與 Julie 的活動邊界參數 Streaming。另通過 9.1／9.2、9.5、Call 參數、Continuous／Discrete Rate，以及 B 的嚴格順序專項。本機完整套件使用暫存副本讓 Chrome 測試分頁維持前景。

## 下一批候選

以下各一個提交尚待整合。以本批程式碼試合併的結果列出重疊點。

| 需求 | Fork 分支與提交 | 衝突範圍 |
| --- | --- | --- |
| 4.9 Action labels and parameters | `ghip/c-action-parameters` · `6cd37b7` | `semanticDocument.ts`、`semanticEditing.ts`、`semanticIntegration.ts` 的共用互動和個別參數，以及流速和整合 Chrome 測試。 |
| 6.13 Edge constraint | `ghip/c-edge-constraint` · `06fac6c` | `editor.js`、`pad/builder.js`、`uml-bridge.js` 的迴圈界限與連線屬性，另有流速和整合 Chrome 測試。 |
| 7.2 Structured Loop Node | `ghip/structured-loop-node` · `0053e65` | `editor.js`、`semanticData.ts` 的結構邊界、參數和迴圈成員。其前置 `9390caf` 已在本批基底。 |
