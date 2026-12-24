# 4.9 Action labels and parameters

Developer C · ghip/c-action-parameters · 基準 a18eff7 · 獨立分支驗收通過。未整合或更新共同矩陣。

選取已同步的 Action，開啟 Edit Interaction。名稱、operation、signature 和 behavior 由 interaction ID 共用。標籤覆寫、arguments、returnValue 跟隨 usage ID。Guard 編輯唯一的進入控制流，若有多條則逐邊編輯。共用視窗一次送出形成一筆歷史。其他 Legacy 屬性或重新連結 ID 和個別值變更須分開儲存。沿用共用編輯器逗號分隔參數格式。

## 驗收證據

[專案重開後的 Activity JSON](project.json) · [Smart](smart.svg) · [Structured](structured.svg)

- 同一 iWork 出現兩次，共用 Shared 與 Pack 行為。第一處保留 a、b、ready，第二處覆寫 Retry、x 與 y、result、again。Chrome 核對 Inspector、Undo/Redo、JSON 與 Save Project 隔離工作階段重開、兩種 Fresh Projection、SVG 與再開啟編輯器。
- tests/activity/actionParameters.test.js 和既有 GUI、整合測試 113/113。完整 Vitest 107 檔 1379/1379。TypeScript 和 Production Build 通過，Vite 有分塊大小警告。
- tests/browser/activity-semantic-integration.cjs --action-parameters 執行 activity-action-parameters.cjs 通過。Chrome 主套件 24 組含 60/60 排版。Actions、Accept Event、Call parameters 通過。速率測試初次發生 Pin 輸入焦點競爭，activity-flow-rates.cjs 等待延遲聚焦並增加輸入斷言後，Continuous 和 Discrete 均通過。日誌在本機 TEMP 的 c49-*.log。
- 修改 public/activity-lib/editor.js、src/ui 的 InteractionEditor.tsx 和 useInteractionEditors.tsx，以及 src/activity 的 semanticActionParameters、semanticDocument、semanticEditing、semanticGuiEditing、semanticImport、semanticIntegration。
- 未做跨分支整合。後續比對 9.5、9.6 的語意交易與 6.13 的 Chrome 入口和焦點處理，整合時重跑回歸。
