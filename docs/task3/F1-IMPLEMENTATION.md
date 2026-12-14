# F1 實作與交付

F1 實作共用階層索引和查詢，並串接 SMD 的原生資料。AD、SD 已以符合共用契約的標準化 fixtures 執行同一份查詢；其原生 adapter 串接仍由 I1/A1 負責。

## 完成項目

- 階層與元素以 ID 索引，雙向查詢 direct membership，透過 parent、children、roots、depth 支援多根與多層。
- 查詢指定階層或元素、父層與子層、全部祖先或後代、所屬階層、root、root-to-target path、LCA，以及 direct/recursive 包含關係。
- 支援孤立元素和空森林；重複／未知 ID、未知 parent、循環、壞 membership 和 LCA 歧義回傳 `Result` 診斷。圖種重疊政策和語意由 I2 與圖種規則決定。
- 索引為特定 `documentKey/revision` 的結構讀取視圖。新增、刪除、移動或 Undo/Redo 改變拓樸後，以新 snapshot 重建。舊索引仍可查其原有拓樸。
- SMD 的子機器查詢、父子層查詢、成員、PA export、JSON metadata 和 transition owner 查詢走共用核心。沿用 Rooted、Enclosing、Nested、Modify、交易歷史、正交區域和既有畫面。

## 三圖比較與取捨

| 來源 | 優點 | 缺點與選用結果 |
|---|---|---|
| SMD `regionHierarchy.ts` / `hierarchyMetadata.ts` / `regionValidation.ts` | parent map、迭代走訪、共同區域；分清狀態、Region、Composite 與 orthogonal scope；保留原 entry／PA | 原本各自建立 ancestry、cycle check、membership。以顯式 parent 和索引為基底，改在共用核心 single pass 建 forest；保留 Graph transition reachability、scope 及 UML 規則 |
| AD `public/activity-lib/hierarchy.js` | `ancestors` 遇重複停止，`validateDocument` 先辨識 ID 和參照；`refresh` 與遞迴 membership 可重建 | `get` 反覆掃描陣列；套用 Map 和 explicit 診斷，吸收成員集語意並讓 reverse index 保留所有直接容器；不替代 entry、Fork/Join、邊界 control/object flow |
| SD `layout/nesting.js` / `layoutEngine.js` / `pretty/adapter.js` | AST parent 優先，明確根可與缺省區分；以 occurrence 保留巢狀和 operand | Legacy subset 與幾何包覆不等於一般父子查詢。保留多重 membership 能力；父層推論由 A1，operator、guard、順序、生命線和幾何由 SD 原生路徑與 A 組處理 |

移除了 SMD 端重複的 parent-chain、共同區域比較、通用 cycle／reference 檢查，以及自行向上遍歷來索引成員的實作。`regionHierarchy.ts` 將共用結果映射回原生 scope。SMD transition 指向 Composite 時用其外層 scope，和狀態端點查詢區分。`regionValidation.ts` 保留 transition 診斷，將核心結構錯誤轉回原 SMD diagnostic code。`hierarchyMetadata.ts` 保留原文件的成員排序、entry 與 PA 狀態。正交 lane 的 Layout lifting 和 collapsed proxy 邏輯仍屬 Task 2、F3/I3 接點。

## API 與順序

```ts
import { hierarchyQuery } from '../../src/shared/hierarchy/core/index';

const indexed = hierarchyQuery.build(normalizedSnapshot);
if (indexed.ok) {
  const { value: queries } = indexed;
  const roots = queries.index.roots;
  const parent = queries.parent(targetId);
  const path = queries.path(targetId);
  const elements = queries.memberIds(targetId, 'recursive');
  const owners = queries.memberships(elementId, 'direct');
  const nearest = queries.commonAncestor(targetId, siblingId);
}
```

原 `QueryApi`、`HierarchyIndex` 和 `HierarchyQueries` 接口繼續接受 Base mocks。正式入口的結果子型別 `IndexedHierarchyQueries` 增加 `getHierarchy/getMember/memberships/root/path/isAncestor/isDescendant` 及 `parentsById/depthsById`。若只需 Base 功能可保持依賴 `QueryApi`。索引無直接寫回 API。

- `ancestors` 對階層本身不含其 ID，從根到父層。對元素回所有持有它的直接階層及各自祖先，以深度、再以 forest preorder 排序。故孤立元素回空陣列。
- `path` 含根與目標。深度從根的 0 起算。子層按 snapshot 先後；後代和遞迴成員按 preorder，重複成員只回報一次。
- `contains` 和 `isAncestor` 判斷嚴格包含，階層不包含自己。LCA 對階層可以含自身；跨根回 `null`。元素跨容器時找最深共同容器，同深度有多個時回 `AMBIGUOUS_ANCESTOR`，呼叫端可透過 `memberships` 再縮小作用域。
- `smdModelAdapter.read(doc, revision, documentKey?)` 產出 A1 的 `NormalizationInput`。多文件呼叫須提供穩定且唯一的 documentKey。現有 SMD 原生資料直接使用 `indexSmdHierarchy`，因其已有明確 parent 和直接 state ownership；這條路徑沒有 legacy 推論。Adapter metadata 保留原生參照，消費者須視為唯讀。

## 複雜度

設 H 為階層數、M 為元素數、R 為直接 membership 引用數、D 為最大深度。索引建立與空間均為 O(H + M + R)。使用迭代 DFS 建 preorder，將每個子樹表示為一段範圍。深度、根、查找、階層包含預期 O(1)；元素包含 O(k)，k 為該元素的直接容器數。後代 O(子孫數)；遞迴成員 O(子樹節點 + 子樹引用)。單路徑、祖先及兩階層 LCA 時間 O(D)，兩階層 LCA 額外空間 O(1)。多容器祖先處理先合併去重，再排序，時間 O(k + A log A)，A 為不同祖先與直接容器總數。舊 SMD PA/metadata 要求一次列出各容器全部成員時，另需付出其輸出長度。

## 接點與檔案

| 成員 | F1 提供 |
|---|---|
| A1 | `HierarchySnapshot`、穩定 ID、`build`；缺省 parent 必須先由 normalization 解決 |
| A2 | `Result` 診斷 code、source、ID；可轉成 UI 訊息 |
| A3 | `parent`、`root`、`path`、`ancestors` 及 unknown ID |
| F2 | 查詢已提交及候選 snapshot；重建之後接既有原生交易 |
| F3 | `children`、`descendants` 和 ancestor 供展開／刪除清理 |
| I1 | parent/children 及雙向 membership index，重建驗證純提案 |
| I2 | Index 必要的結構診斷；subset/overlap、AD 規則仍由 I2 |
| I3 | `contains`、`roots`、`memberships`；待 I3 從 ESM 橋接實際 service |

- 核心 `src/shared/hierarchy/core/{index,queries}.ts`。
- SMD `src/shared/hierarchy/adapters/smd/model.ts` 與 `src/model/{hierarchy,hierarchyMetadata,regionHierarchy,regionValidation,serialization,smdAdapter,umlValidation}.ts`。
- 測試 `tests/shared/hierarchy/{f1.queries,f1.smd}.test.ts`，並重跑上游、Base 和瀏覽器案例。

## 實際驗收

2026-12-12，Windows／Node 22.23.1／npm 10.9.8／Microsoft Edge。F1 分支驗證結果。

| 指令／案例 | 結果 |
|---|---|
| `npm ci` | 131 個套件依 lockfile 安裝成功 |
| `npm run typecheck` | 通過 |
| `npm test` | 48 檔、540 項通過，含 12 項 F1 新增案例 |
| `npm run build` | 通過，Vite 有上游同類型 chunk 大小提示 |
| `o3-modification.mjs` | 通過，含 Modify、Accept/Reject、巢狀並重新開啟 |
| `stage2-regression.mjs` | 通過，含三圖、Smart Open、Layout、JSON、SVG |
| `rs-conversion.mjs` | 兩種 popup 情境通過 |
| `task3-base.mjs` | dev／preview 均通過，含 classic bridge、巢狀 SD、BDD |
| `scripts/e2e_activity_hierarchy.py` | 23/23 通過 |

上游 520 項、Base 528 項、F1 540 項自動化測試均通過。

AD、SD 原生呼叫、F3/I3 view 串接、A1 正式 normalization、I1/I2 編輯與驗證仍由責任人接續。上游的依賴 audit findings 和 Vite chunk 提示記錄於 [BASELINE-TESTS.md](BASELINE-TESTS.md)。
