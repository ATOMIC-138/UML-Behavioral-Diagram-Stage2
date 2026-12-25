# GHIP Phase 1A Semantic Foundation

基準為 `c4dd535`，工作分支為 `ghip/complete-activity-diagram`。依老師作業第 1、2、10 節及基準稽核的 E02、E04、E05、E09，先建立能區分重複 occurrence、保存 stable IDs，以及從修改後語意模型重新投影的 AD 專用路徑。這個入口供測試與 GHIP 工作包評估。

## 資料契約核對

| 對象 | 基準已有的可用介面 | 老師要求的缺口與協調事項 |
|---|---|---|
| Accepted AST／ProcessCheck | [checkProcessDocument](../../src/conversion/processDocument.ts) 回傳 [ProcessCheck](../../src/conversion/processCompatibility.ts) 的 `target`、`compatible`、`validSyntax`、diagnostics、entry `ast` 與 source。named equations 會把 span 位移到完整文件座標。[ProcessNode](../../src/conversion/processLanguage.ts) 保留 operator、children、guards、reference、attributes 等資料。 | Span 是某版來源的定位資訊。Parser／IUT 需協議可重用的 occurrence locator、來源版本與 IDs，並明定 reference 解析結果。本階段直接讀現有 accepted AST。 |
| Process definitions | `CheckOptions.definitions` 為 symbol → `ProcessDefinition`（kind、source、可選 origin）。`checkProcessDocument` 也檢查 named equation catalog。 | 現有 `ref` 使用 symbol。跨 Process Library 需提供 stable processId、revision、formal parameters 及導航目標。Phase 1A 以明示對照保留 call target。 |
| Shared Interaction records | [InteractionDefinition 與 InteractionLibrary](../../src/shared/interaction/types.ts) 已定義 ID、name、operation/signature、guard、behavior、AD 欄位與可選結構參照。[readInteractionLibrary](../../src/shared/interaction/library.ts) 會讀 nested context 和 shorthand。 | Shared 定義與 occurrence-local overrides 要有各自的保存及傳播規則。Phase 1A 挑選真實共享型別的 `id`、`name` 供顯示。Richer actions、參數與正式 pin binding 待協議。 |
| Condition records | AST 有 guard/details 文字，共享 Interaction 有 definition guard，[SmdRecords](../../src/conversion/smdRecords.ts) 有 SMD 專用 `conditions`。 | AD 還沒有上游通用 Condition record 及 edge binding。Phase 1A 的 `ActivityCondition` 是 AD 本地 expression snapshot，保留點位的 condition ID，供 control-flow guard 引用。 |
| Structure Library | [structureModel.mjs](../../src/bdd/structureModel.mjs) 有 V2 definitions、features、relationships、views 及交易／遷移 API。[SHARED_RECORD_SPEC.md](../SHARED_RECORD_SPEC.md) 說明 workspace 整合契約。 | AD 要協議 classifier／formal parameter／property 查詢。Phase 1A 的 pin type 可攜帶顯示字串，尚未與 Structure Library 做型別解析。 |
| IUT／usage records | `collectInteractionUsages` 可從已生成圖反查 definition → elementIds。SMD 有自己的 `UsageRecord`，[IBD StructureUsage](../../src/ibd/derived/types.ts) 有已綁定的結構 call-site record。 | AD 缺 在建圖前可消費的正式 IUT。需要取得每次使用的 stable usageId、definition、owner process/scope，以及 local bindings。Phase 1A 的 `provisionalUsages` 是這個切片專用的輸入。 |
| PrettyAD semantic model | [pad/builder.js](../../public/activity-lib/pad/builder.js) 以 PrettyAD AST 及 context 生成 nodes、edges、regions、partitions、notes、layoutTree。本階段重用 builder 計算控制流接續。 | 原生 builder 的 node/edge 序號是暫時建圖 ID。Phase 1A 在匯入後記錄語意 IDs。對同名 Interaction 的行為查找以 explicit usage ID 及 stable node ID 完成。 |
| Activity editor document | [uml-bridge.js](../../public/activity-lib/uml-bridge.js) 將 PAD model 轉 editor 輸入，[ActivityModel](../../public/activity-lib/model.js) 正規化及排版。Layout v2 具 nodes、edges、lanes、regions、notes、hierarchies。 | Editor 的座標、路由、操作履歷仍由現有工作區管理。Phase 1A 產出可交給現有 `prepare` 的 unpositioned editor 輸入。GUI 寫回待下一階段。 |
| Serialization／project | `ActivityModel.serialize` 處理 layout JSON。[projectDocument.ts](../../src/shared/projectDocument.ts) 包裝 workspace snapshots，v2 Named Views 保存 revisions 和 view 狀態。 | Phase 1A 另有 AD 專用的 semantic JSON reader/writer。共用 project schema、Smart Open 與 Named Views 的語意整合仍待設計。 |

## Phase 1A 資料模型

`format: "ghip-activity-semantic"`、`version: 1`。欄位定義與完整性檢查在 [semanticDocument.ts](../../src/activity/semanticDocument.ts)。

| 記錄 | 欄位與關聯 |
|---|---|
| Document | `processId` 標記根 process，並保存 `interactions`、`nodes`、`edges`、`conditions`。 |
| Interaction definition | `interactions[].id` 是 interactionId，`name` 是共享顯示名稱。Definition 可由多個 action 共用。 |
| Interaction occurrence | Action node 的 `occurrence.usageId` 是本階段的 occurrenceId，`occurrence.interactionId` 回指共享定義。`occurrence.local.label` 僅覆寫這次使用的 label。 |
| Node／process reference | `nodes[].id` 是 nodeId。Action、call、initial、connector、flowFinal 是目前的種類。Call 的 `processReference.processId` 指向目標，`label` 是其顯示文字。 |
| Pin | Action 或 call 的 `pins[].id` 為 pinId，另有 name、direction、可選 type。改名稱時用同一 pinId。 |
| Control flow／condition | `edges[].id` 是 edgeId，source 和 target 以 nodeId 指定。可選 `conditionId` 回指 `conditions[].id`。`expression` 是供 UML guard 顯示的原始文字。 |
| Object flow | source、target 各有 nodeId 和 pinId。Reader/projector 驗證源 pin 屬於來源 node 且為 output，目標 pin 屬於目的 node 且為 input。 |
| Geometry | 視圖使用 Activity layout v2，保留座標、尺寸、路由、lane 和 view 狀態。Semantic v1 的欄位不包含這些資訊，投影 API 也無需接受 layout snapshot。 |

Node、pin 和 edge 在同一文件的 element ID namespace 內唯一。Condition、Interaction 和 usage 分別查核各自 namespace。Shared definition、usage 及圖形 node ID 各有用途。Projection 會把必要 provenance 加回 bridge 的結果，editor node 的 `interaction`、`usageId`、call 的 `ref`，以及 edge 的 `conditionId` 均可用於追溯。

### Provisional fixture adapter 與一次性 ID materialization

- 有上游 ID 時，以 `provisionalUsages` 提供 `sourceOffset`、`symbol`、`usageId`、`interactionId` 及可選 `nodeId`、`pins`、`local`。Offset 取這次 accepted AST 的 interaction token 起點。正式輸入需由 Parser／IUT 對照，fixture 使用固定 offsets 來重現測試。給了明示表時，每一個 interaction token 都要綁定，漏綁、錯綁、重複或多餘的列會報錯。
- Call 以 `provisionalProcessReferences[symbol]` 交接 `processId` 與 label。Checked AST 可驗證符號能解析，跨表的目標 ID 仍由呼叫方提供。缺對照時匯入會報出缺哪個 reference。
- 支援範圍內的 legacy PA 可直接 materialize。已有 definition ID 的資料可由 caller 提供，未解析到 definition 時，在一次匯入內為同一 PA symbol 建一筆本地定義，並為每個使用分配獨立 UUID。未指定的 processId、nodeId 和產生的 edgeId 也只在匯入時分配。將結果用 `writeActivitySemantics` 持久化。
- 之後以既有 IDs 編輯 semantic graph。新增的 node、pin 或 edge 由建立該元素的 caller 分配一個 ID。未被移除或替換的元素沿用原 ID。匯入另一版 PA 可用更新過的來源對照重用明示的 usageId、nodeId 和 pinId。跨兩次匯入的邊對照與 raw PA diff 尚待整合。舊 layout 若只有顯示資訊，須另做遷移對照以確認真正的 usages。

## 投影資料流

```mermaid
flowchart LR
  A["Accepted ProcessCheck.ast"] --> B["GHIP 匯入 adapter"]
  L["Provisional bindings 與既有 Interaction ID"] --> B
  B --> C["PrettyAD builder"]
  C --> D["持久化的 AD Semantic v1"]
  D --> E["以 ID 修改條件或 occurrence"]
  E --> F["semantic JSON 寫入與讀回"]
  D --> P["projectActivitySemantics"]
  F --> P
  P --> U["現有 fromPadModel"]
  U --> M["現有 ActivityModel.prepare"]
  M --> S["現有 toDrawing 與 SVG export"]
```

匯入時把明示 usage 給 PrettyAD 相異的建圖 key。相同 interaction definition 因此能生成兩個 action。PrettyAD builder 決定 entry、控制流接續、final 或 continuation。Adapter 將建圖中的暫時 ID 映回長期 node/edge records。Fresh projection 直接將目前的 semantic graph 映射成 PrettyAD model，然後交由既有 bridge、smart layout 和 SVG renderer。Guard 文字從 `edge.conditionId` 所指向的當前 condition record 讀取。這個步驟用同一批已保存的 IDs，接受 model-only JSON。

## GHIP 工作包接點

- **Parser／投影**　`materializeActivitySemantics(accepted, options, PrettyAD.buildActivityDiagram)` 是目前的受控匯入入口。支援基本 action、strict chain、括號群組、C／©、flow final 和具有明示 process ID 的 ref。採用來自真正 checker 的 AD `ProcessCheck`。
- **Interaction、Interrupt、Expansion、Partition**　先使用已保存的 usageId、nodeId、edgeId、pinId、processId 和 conditionId 做 fixture 間的引用。 `getActivityOccurrence(document, usageId)` 可取到對應 action。各工作包新增欄位前先協調擴充 schema 與版本。
- **編輯與儲存**　`updateActivityCondition(document, conditionId, expression)` 回傳新文件。後續 editor 交易可接同一類 ID 更新。`readActivitySemantics`／`writeActivitySemantics` 檢查格式、版本、相依關聯。
- **排版與畫布**　`projectActivitySemantics(document, ActivityUML.fromPadModel)` 回傳 unpositioned input，接 `ActivityModel.prepare(input).doc`。SVG 重用 `ActivityUML.exportSVG(ActivityModel.toDrawing(drawing), title)`。現有工作區入口保持其既有行為，這條路徑目前由自動化測試呼叫。
- **下一輪協調**　Parser 組確認 entry identity、source revision 與 reference mappings。Library 組確認 definition/usage/condition 的 ID、每次使用的 actuals 與 pin bindings、跨檔 policy。Structure 組確認 type ID 與顯示名稱查詢。上述協調完成後再將語意編輯與 project snapshots 和 Named Views 接在一起。
