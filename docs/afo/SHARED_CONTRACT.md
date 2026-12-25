# SD 擴充契約 v1

沿用 src/sequence/types.ts 的 SequenceRawDiagram、SequenceLayoutModel 和 ProcessAlgebraMeta。實作見 [foundation.js](../../src/sequence/contracts/foundation.js)，可執行範例見 [uses.js](../../fixtures/afo/uses.js) 及 [測試](../../tests/afo/integration/foundation.test.js)。

## 身分與結構

一個 diagramId 為一個命名空間。定義沿用 InteractionDefinition.id，message.interaction 指向定義，message.id 識別使用。lifelines[].id 識別該圖生命線，沿用 participant ID 時須一對一，若分離以 kind 為 participantBinding 的紀錄保留 participantId，targets 指向 lifeline。ref.id 和 targetDiagramId 分別代表使用和定義。participantBindings、arguments、returns 放在該 ref。每個新使用只呼叫一次 newId(kind)，寫回來源並永久保存。匯入已確認 ID 直接沿用。禁止用陣列、座標、名稱重算。現有 Pretty occN、fragmentN、refN 僅適用舊輸入，缺穩定來源時不可猜測跨次對應。

meta.afo = {version:1, records:SequenceExtensionRecord[], revision?:string}。JSON 純資料，不放座標、DOM 或函式。基礎 kind message/lifeline/frame/ref/annotation/execution 依序對應 messages/lifelines/fragments/references/notes/activations 之 id。新 execution、note 必須給 id。其他 kind 以 records 內的 kind + id 唯一識別。operand 以 frameId 指向 frame，records 中同一框的 operand 出現順序就是分支順序，guard 與訊息條件分開。contents 為直接子元素的有序 {kind,id} 陣列，可空、純 ref、巢狀 frame、註解或擴充項目。scope 指向所在 frame 或 operand，省略表示圖根。syncOperands 產生舊版 messageIds 和 parentOperandIndex，這些是衍生資料。移出框時同時清除舊 parent 欄位。不可在兩個分支放入同一使用。

## 端點與配置

SequenceTarget 為 {kind,id,end?}。message 使用 send 或 receive，execution 使用 start 或 finish。省略 end 指整個物件。targets 按角色順序保存，例如 ordering 為 before、after，duration 為起、迄。gate 用獨立 id 和 scope。具體語意限制由模組檢查。resolve 查語意，point 每次從當前配置查座標，無位置時回傳 undefined。measure(model, geometry, view) 以 geometryKey(target) 寫入 {x,y}，用於 gate、執行端、變形後端點、生命線特定高度。移動、重排、展開後重新量測。預設 frame 取左上角，自訊息接收用目前 28px 迴圈。呼叫 view.presentation 與 hierarchy 依當前視圖處理隱藏和變換。排版需為標籤、guard、執行條與側註保留間距。手動偏移另存配置。

## 接線與同步

```js
import { uses, endpoint } from "./fixtures/afo/uses.js";
import { edit, project, resolve } from "./src/sequence/contracts/foundation.js";
import { computeInitialLayout } from "./src/sequence/layout/layoutEngine.js";
const raw = uses();
const changed = edit(raw, draft => {
  draft.meta.afo.records.find(r => r.id === "relation").targets[0] = endpoint("first","send");
});
const view = computeInitialLayout(project(changed, {}));
resolve(view, endpoint("first","send")).record.id; // first
```

在 Vite 或 Vitest 執行。registerFeature(name, {project,measure,render}) 回傳解除函式。project(raw, context, records) 複製輸入，依註冊順序呼叫同步 project(draft, context)，再驗證及同步分支。context 由呼叫端傳入實際解析結果和已解析的庫，並非 Parser API。使用 src/shared/interaction/library.ts 的 readInteractionLibrary 和 collectInteractionUsages，後者只有圖種類與 elementId，未涵蓋完整 IUT。Structure 提供參與者與型別、Condition 提供 guard、Process 提供結構與定義。等待正式對應欄位，不從文字猜測。重投影以 ID 更新既有紀錄，避免重複新增。

renderSequenceModel 在既有 notes 後先量測所有模組，再依註冊順序 render(model, view)。view 提供 svg、doc、elements、createSvgElement、interactive、point。重用 umlPrimitives，互動時用 markTarget 標記圖元，selectedTarget(event.target, model) 取選取物件。匯出沿用 renderModelToSvgString，禁止依賴瀏覽器 DOM。以 mountEditor 回傳的 editFeature(change) 建立、改屬性、改 targets 或刪除，回傳 false 表示拒絕。刪除前同一交易清除或改接依賴。validate 拒絕懸空 targets、重複身分與循環分支。並未檢查每種 UML 規則。

位置透過既有 layout 路徑修改，classifyEdit 比對語意及圖形。個別使用只改該 id，共用定義由 useSequenceInteractionEditor 更新並通知所有使用。語意異動需寫回來源及 IUT，結構變更待 Process 介面回寫，sourceStale 不能當成同步完成。

saveLayout/loadLayout 及 serializeLayout/parseImportedJson 沿用舊 JSON。無 afo 資料仍可讀。loadOrComputeLayout 優先保存編輯，來源指定新 revision 時重新配置。再生時明確以更新後的 raw 呼叫 project 與 computeInitialLayout。現有 SequenceWorkspace 的 currentRawRef 不會自動回寫這些擴充，正式來源同步與跨視圖重建仍須整合驗收。
