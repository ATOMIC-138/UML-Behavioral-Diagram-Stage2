# GHIP Phase 1B Semantic Validation, Editing Transactions and Stable Identity

2026-12-23（Asia/Taipei） · `ghip/complete-activity-diagram` · Phase 1A `edeb871` · 原始基準 `c4dd535`。開始時工作樹乾淨。延伸 [Phase 1A 語意架構](semantic-foundation.md)，讓 GHIP 能在相同 semantic v1 文件上繼續實作老師的 68 項 AD 功能。Parser 和共享 Library 使用專案現有契約。

## 檔案與責任

| 檔案 | 變更 |
|---|---|
| [semanticDocument.ts](../../src/activity/semanticDocument.ts) | 擴充 schema 驗證、draft／complete 驗證、結構化診斷、Activity Final、ID 退役記錄、PA baseline 及語意 JSON 序列化。 |
| [semanticEditing.ts](../../src/activity/semanticEditing.ts) | 新增空文件 factory、以 stable IDs 操作模型的命令及原子交易。 |
| [semanticImport.ts](../../src/activity/semanticImport.ts) | 接收從 Phase 1A 移入的 materialization 和 provisional source adapter。加入以明示 IDs 重匯入線性 action 流程、控制流與 pin 的衝突診斷，以及經原生 builder 匯入 Activity Final。 |
| [semanticProjection.ts](../../src/activity/semanticProjection.ts) | 專注將語意文件交給既有 PrettyAD bridge。原本的匯入 API 由此 re-export，既有 Phase 1A 呼叫方式仍可用。 |
| [semanticEditing.test.js](../../tests/activity/semanticEditing.test.js) | 包含 Phase 1B 原有的 29 項測試及 review 新增的 12 項回歸測試，沿用 [Phase 1A fixtures](../../tests/activity/fixtures/semanticFoundation.ts)。 |
| 本文件 | 記錄實作契約、結果、驗證界線與 Phase 2 接入建議。 |

## Validation 與語意 JSON

- Node、edge、pin 共用元素 ID namespace，usage、interaction、condition 各有自己的 namespace。重複 ID、空 ID、再用已退役的 node／edge／pin／usage ID 會報錯。
- Action 的 interactionId 必須存在，control guard 須指向現有且有 expression 的 condition。Flow source／target 都須存在。Control 以 node 為端點。直接 object flow 必須由其 source node 所屬 output pin 接到 target node 所屬 input pin。Object edge 無 control guard。
- Flow Final 與 Activity Final 都禁止 outgoing flow。Initial 禁止 incoming flow。可存在多個 Initial、尚未連線的 action 或 pin、未接初始點的局部模型。驗證沒有新增全圖連通或 Initial 數量規則。
- Process call 要保存非空的 target processId，重綁維持 node ID。若呼叫方有可用的 process ID catalog，可傳 `{ processIds }` 查核目標是否存在。舊 semantic v1 snapshots 只帶目標 ID，缺 catalog 時查核 ID 及資料形狀，實際解析交由持有現行 catalog 的呼叫方。
- 交易預設用 draft。兩種模式皆驗證 ID、端點及引用。Draft 容許尚未綁定的空 condition，讓使用者可分步建立。綁到 edge 時已有 guard expression 才能提交。Complete（reader、writer、projector 預設）會檢查所有 condition。需要保存草稿時，可明示對 reader、writer 設 `mode: 'draft'`。
- 保留 `format: "ghip-activity-semantic"`、`version: 1` 與原有欄位。新增 `activityFinal` 種類，以及可選的 `retiredIds.elements`、`retiredIds.usages`。現有 Phase 1A JSON 省略這兩組退役清單仍可讀。已知的 view 欄位，例如 x/y、width/height、waypoints、points、routing、ports、zoom/pan、selection、layoutSnapshot，在讀寫時會移除。原有的語意值與參照完整保留。未列入 schema 的其他欄位會以 `UNKNOWN_FIELD` 和欄位路徑拒絕，未支援版本會回報 `UNSUPPORTED_FORMAT`。有新語意欄位時需為它建立明確契約。Code Review Fix 新增可選的 `paBaseline`，保存上次接受的 control edge ID／端點與明示 pin 資料。這些資料用於比對來源改版，與現有可編輯的 edges、pins 及 layout 各自保存。

## Editing API

```ts
const document = createActivitySemanticDocument()
const result = applyActivityTransaction(document, [
  { type: 'create-interaction', interaction: { id: 'def:work', name: 'Work' } },
  { type: 'create-node', node: { id: 'node:start', kind: 'initial' } },
  { type: 'create-node', node: {
    id: 'node:work', kind: 'action',
    occurrence: { usageId: 'usage:work', interactionId: 'def:work' },
  } },
  { type: 'create-edge', edge: {
    id: 'edge:work', kind: 'control',
    source: { nodeId: 'node:start' }, target: { nodeId: 'node:work' },
  } },
])

if (result.ok) {
  const semanticJson = writeActivitySemantics(result.document)
  // Keep the semantic JSON as the durable model for a later fresh projection.
} else {
  // Present result.error.code, result.error.path, and result.operationIndex.
}
```

| 編輯層 | 命令 |
|---|---|
| Shared definition | `create-interaction`、`rename-interaction`。Rename 更新同一定義，所有 usage IDs 維持，已有 local label 的 occurrence 持續使用自己的值。 |
| Occurrence／call | `create-node` 的 action 需要 nodeId 與 usageId。`set-occurrence-label` 以 usageId 定位，省略 label 回到 shared label。`delete-occurrence` 與 `rebind-process` 以既有 IDs 定位。 |
| Condition／guard | `create-condition`、`update-condition`、`set-edge-guard`。省略 conditionId 解除 guard，保留可能供其他 edges 使用的 condition。 |
| Pin | `create-pin`、`rename-pin`、`set-pin-type`、`delete-pin`。省略 pinType 清除型別文字。Pin 改名、改型均保留 pinId。 |
| Graph connection | `create-edge` 支援 control 與 direct pin-to-pin object flow。`reconnect-edge` 改端點，保留 edgeId、kind 和 guard。`delete-edge` 退役該 ID。 |
| Graphical geometry | 仍由 Activity layout／view 層管理。語意交易的資料與命令均以模型欄位和 entity IDs 表示。 |

### 原子提交、刪除與身份

交易依命令順序在隔離工作副本中執行，整批完成參照檢查後才回傳新文件。失敗回傳原文件與 `ActivitySemanticError.code/path/message`。命令執行失敗時也給 0-based `operationIndex`。整批提交檢查失敗時以 schema 路徑定位。GUI 可持有提交前後的文件快照作為 undo／redo 的資料。呼叫方應以新 UUID 建立新元素，快照恢復才沿用同一個既有身份。此模組只處理單一交易。

刪除有連線的 pin 或 action 會回報 `ELEMENT_IN_USE`。需要移除時在同一 batch 明示刪除或改接相關 edges，再刪 pin 或 action。刪 action 同時退役該 action 所擁有的 pins，保留共用 definition 和 conditions。刪除所退役的 IDs 隨語意 JSON 持久化。同一份已提交的編輯 lineage 中，舊 ID 無法用來新建另一個元素。Undo 回到舊快照是在恢復原本的元素。Phase 2 若從舊快照另起編輯分支，新元素仍應配置 UUID。

### 有界的 PA reconciliation

`reconcileActivitySemantics(previous, checked, options, PrettyAD.buildActivityDiagram)` 使用 `semanticImport.ts` 的 provisional adapter。輸入為 revised checker 的 accepted linear action path，以及涵蓋原有和新增 uses 的明示 usage 對照。已匹配的 usageId、interactionId／nodeId、pins 與 local edits 繼續沿用。原有共享定義保留目前的 name。舊入口與出口沿用單一且相同語意角色的 ID。相同 nodeId 端點對能唯一確認時，重用原 control edge 與 condition。只有現有 control topology 與儲存的 PA baseline 相符，才自動套用 incoming PA 的增邊與無 guard 替換。獨立 object flows 與條件資料維持原 ID 和引用。

同名文字不足以辨別 occurrence。漏失原有 usage 對照、ID 衝突、邊界不唯一或改變、有 guard 的邊失去對應時，adapter 回報明確診斷並保留原文件。來源定位失效時，診斷會帶 `INVALID_USAGE_BINDING` 與 `$.accepted.ast@offset`。帶 process calls 或無法判定圖形對應的 PA 改版仍需 explicit call-site／region IDs。此範圍解決 Phase 1A 的部分重匯入缺口，provisional fixtures 為 GHIP 本地 adapter。

## 驗證結果

```sh
npm test -- tests/activity/semanticEditing.test.js --reporter=verbose
python3 scripts/run_checks.py
```

實際以 Node.js v20.19.5、npm 11.6.4、Python 3.13.5 執行。TypeScript typecheck、production build 均通過。Review 後 Vitest 為 **91 檔、1068／1068**，含原始 1018 項、Phase 1A 的 9 項、Phase 1B 的 29 項及 Review Fix 新增的 12 項。正式建置仍出現基準的 500 kB chunk 警告。測試採實際 ProcessCheck、PrettyAD builder、fromPadModel、ActivityModel.prepare 及 SVG exporter。Fresh 案例從重讀的 semantic JSON 生成沒有 x/y 的 editor input，並檢查 `prepare` 的 auto 模式。

| 實測案例 | 結果 |
|---|---|
| A　重複 Interaction（[測試](../../tests/activity/semanticEditing.test.js#L91)） | 兩次 usage 共享同一定義。單改第二次的 label、修改 shared name、連到第二次的 object flow、插入 action，再經 save／reopen／fresh，原有 usages、nodes、pins、flow IDs 與綁定均符合預期。 |
| B　Pin rename／type（[測試](../../tests/activity/semanticEditing.test.js#L123)） | 透過 API 建立 actions、pins 與 object flow。重新命名及改型後 edge endpoints 和 pin IDs 不變，SVG 有新 pin 標籤。後續改接 object flow 保留 edge ID。 |
| C　Guard editing（[測試](../../tests/activity/semanticEditing.test.js#L150)） | 由 API 建立 condition、綁定 edge、改 expression。新 SVG 出現新 guard。另測重新指定 guard、reconnect 保留 edgeId／conditionId，以及清除 guard。 |
| D　失敗交易（[測試](../../tests/activity/semanticEditing.test.js#L245)） | 實際拒絕兩種 Final 的出流、Initial 的入流、重複 node／edge／pin／usage／condition ID、未知 interaction／condition／端點、控制邊接 pin、錯誤 pin owner／方向、object flow guard、刪除使用中 pin、以及幾步後中途失敗。每次比對凍結的原始模型 identity 與內容。 |
| E　Direct creation（[測試](../../tests/activity/semanticEditing.test.js#L180)） | 由空文件和命令建圖，包含多個 Initial。保存後從 JSON 重開並 fresh projection。SVG 在可追溯的 nodeId 上驗證 Flow Final 的圓圈與交叉線，以及 Activity Final 的雙圓。 |
| 補充 | Accepted PA 的 Activity Final 匯入、process call 改綁與不合法 catalog ID、退役 IDs 重開後仍禁止重用、draft 可完成與壞資料診斷、geometry 過濾、未知欄位／版本、有界 PA 重匯入及其拒絕案例皆通過。 |

## Code Review Fix

回歸測試先在修正前的實作執行。最初 11 項中有 9 項失敗、2 項通過。修正後原本的 11 項與新增的舊檔相容性案例均通過。失敗案例用凍結的文件呼叫正式 `reconcileActivitySemantics`，比對完整內容及 nodes、edges、conditions 和 PA baseline 的物件 identity。圖形改動透過正式編輯交易建立。

| Issue／案例 | 修正前實測 | 修正後實測 |
|---|---|---|
| 1A　PA 為 Initial → A → B → Flow Final，額外建立 A → Final | 用同一 PA 重匯入未回報衝突，額外邊落入原本的退役路徑。 | 回報 `UNRESOLVED_IDENTITY` 並指出該邊。原文件保留這條 control flow。 |
| 1B　以原 edge ID 重新連接 A 的出邊 | 重新匯入舊 PA 未回報衝突，可用舊接續替換重接結果。 | 以同一 edge ID 比對來源端點時發現差異，回報衝突。原重接端點和 ID 保留。 |
| 1C　來源 PA 插入前置 action | 合法的自動 reconciliation 通過。 | 仍通過，且 save／reopen 後可辨識來源 baseline。原有 usage IDs、pin IDs、未受影響的 edge IDs、conditions 與 object flow 附接都保留。 |
| 1　已刪除 control edge | 舊 PA 會重建同一接續，未回報衝突。 | 回報刪除衝突。原接續仍刪除，退役 ID 保留。 |
| 2　同一 pin ID 改方向、換 owner | 方向差異被忽略。移到另一 usage 時會拒絕，但只回報通用 stable ID 衝突。 | 方向及 owner 各自有具體的 pin 診斷。 |
| 2　incoming pin ID 重複、明示清單移除 pin | 重複或少列被忽略，因為既有 pins 直接取代 incoming 清單。 | 重複 ID 與明示省略仍存在的來源 pin 均回報衝突。測試也涵蓋跨 usage 重複及試圖恢復本地已刪除的 pin。 |
| 2　Pin rename、型別差異 | 可保留本地 rename，但 incoming 名稱／型別改動即使衝突也被忽略。 | incoming 維持上次來源值時保留本地 rename 或型別。incoming 同時與來源和本地不一致時，回報對應的 name／type 衝突。 |
| 2　省略選填 `pins` | 保留既有 pins。 | 保留既有 pins、連線與上次明示的來源值。稍後重新提供同一來源清單，仍保留本地編輯及本地新增的 pin。 |

### 採用的 reconciliation 規則

- **Control flow**　`paBaseline.controlEdges` 保存最後接受的 PA edge IDs 和 source／target node IDs。重匯入若需新增或替換 control edge，會先查核本地 control topology 是否仍符合來源基準。來源符合時可替換已消失的無 guard 邊，仍有 guard 的消失邊要求顯式重綁。若新版 PA 完全符合現有端點對，保留既有 edge IDs，該次成功匯入可建立或更新基準。
- **明示 pin 清單**　同一次匯入的 pin ID 全域唯一，且 matched usage 的 pin owner 與 direction 必須和本地一致。明示清單省略仍存在的來源 pin，或包含沒有本地對應的 pin，均需先處理衝突。已證實為本地新增的 pin 可以保留。若本地和 incoming 都已移除同一來源 pin，仍保留原本的退役 ID。
- **Pin 名稱、型別與本地編輯**　incoming 欄位與本地相同表示兩者一致。incoming 等於上次明示的來源值時，留下已編輯的本地值。其餘不一致回報 `UNRESOLVED_IDENTITY` 及 pin 欄位路徑。Pin ID 和 object-flow endpoints 在此過程中沿用。既有 Interaction definition 名稱和 occurrence-local label 依既有 semantic document 保存，改動經相應的 editing API 提交。
- **省略與舊檔**　`pins: undefined` 表示沒有 pin 更新資訊，保留本地值及上次來源記錄。`pins: []` 是明示空清單。缺來源 pin 記錄的舊檔，明示清單須與現存 pin 資料一致才能建立比對基準。缺 control baseline 的舊檔仍可讀取、編輯與 fresh projection，先匯入相同 topology 才可自動替換來源邊。
- **目前限制**　同時有本地控制流變更和來源 topology 差異時，adapter 保守地回報衝突，需由呼叫方解決後再匯入，尚未提供合併 UI。此來源記錄是 GHIP 的本地 semantic v1 metadata。Fresh projection 直接重畫現有語意模型，無需 PA 或 provenance 對照。

回歸測試使用真正的 ProcessCheck、PrettyAD builder 和 [現有 fixtures](../../tests/activity/fixtures/semanticFoundation.ts)。前置 action 的驗證另走既有 bridge、ActivityModel 與 SVG renderer。[Review 測試](../../tests/activity/semanticEditing.test.js#L388)

## 交付界線與 Phase 2

- **已實作並驗證**　語意 model 的條件及參照驗證、所列編輯命令、原子交易、按 ID 更新及可重開的退役記錄、兩種 final 的控制流規則、model-only fresh projection。直接編輯層已改善 Phase 1A 中需在測試拼裝模型的操作。
- **部分實作**　PA 改版已有明示 IDs 的線性 action 對應。Call-site、nested regions／structured controls 和有歧義的 edge 對應仍需逐項接入。Process target 解析依呼叫方可提供的既有 catalog。目前已測試有 catalog 的確認與拒絕。
- **尚未整合或驗證**　現有 GUI 的 pin editor、semantic snapshot 的 project／Named Views 儲存、production undo／redo、完整 68 項投影及瀏覽器交互。現有 production 入口照原流程運作。本階段所驗證的 renderer、bridge 和排版是在 Node 測試載入原有實作。
- **Phase 2 建議**　由 GHIP 在現有 Activity workspace／Inspector 接入 transaction adapter。以 nodeId／usageId／pinId／edgeId 對應畫布選取及編輯，成功才更新 semantic snapshot 和既有 history。失敗顯示 `error.path`。相同 IDs 的視圖可套回舊 geometry，需 fresh 時則以語意 JSON 單獨建圖。在專案與 Named Views 保存語意和 layout 各自的資料後，再以瀏覽器測試 rename、reconnect、undo／redo、儲存重開及重投影。

## 最終 Git 狀態

HEAD `edeb871`，工作分支 `ghip/complete-activity-diagram`。交付包含兩個已追蹤檔案的變更與四個未追蹤的新檔，等待人工 review。

```text
 src/activity/semanticDocument.ts   | 249 +++++++++++++++++++++++++++++--------
 src/activity/semanticProjection.ts | 157 +----------------------
 2 files changed, 200 insertions(+), 206 deletions(-)
```

```text
 M src/activity/semanticDocument.ts
 M src/activity/semanticProjection.ts
?? docs/ghip/phase-1b-verification.md
?? src/activity/semanticEditing.ts
?? src/activity/semanticImport.ts
?? tests/activity/semanticEditing.test.js
```
