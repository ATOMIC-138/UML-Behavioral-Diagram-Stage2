# Task 3 API 契約

所有路徑相對 `src/shared/hierarchy/`。TypeScript 檔案為函式簽名的唯一來源。測試替身位於 `tests/shared/hierarchy/mocks.ts`，所有 mock 預設拋出可辨識的未配置錯誤。

## 資料與診斷

- 同一 snapshot 代表一個 `diagram + documentKey + revision`。ID 必須穩定並帶圖種與 `hierarchy/member` 命名空間。不同原生子型別有相同原 ID 時由 adapter 以穩定子型別限定並保留 `nativeId`。比較跨文件 ID 時必須先確認文件身分。
- 明確 `parentId: null` 是根，缺省僅適用於 legacy source。以 parent 作唯一本體，children 從索引衍生。直接成員是本層指派，遞迴成員是本層和所有後代的聯集。成員可以無所屬或有多個直接容器，是否允許重疊由圖種結構政策決定。lifeline 等非所有關係用 metadata。
- 所有預期錯誤用 `Result<T>`。成功時有 `value` 及選用 warnings，失敗時有 severity/error、穩定 code、source、message、相關 ID 和可選額外 diagnostics。預期非法資料不可透過一般例外中止 host。
- API 以唯讀輸入為前提。讀取不改資料，提案回傳新資料，view state 獨立於語意與 PA。正式寫回需保持原生未知欄位和 JSON 版本。

| Owner | 契約／依賴 | 呼叫示例／結果 |
|---|---|---|
| A1 | `NormalizationApi` 投影輸入，與 F1/I1 對接；SD model | `normalizer.normalize({ source, legacyParentInference: 'strict-membership' })` → snapshot；歧義或非法明確 parent 回診斷 |
| A2 | `DiagnosticsApi`、`SequenceRules`；接 I2/F2 | `diagnostics.error({ code, source: 'semantic', message, ids })`；`sdRules.validate(original, base, candidate)` |
| A3 | `NavigationApi` 依 F1 queries；協調 F3/I3 | `nav.locate(view, id, queries)`、`nav.back(view, queries)`；`path` 回根至目前層，刪除焦點用 reconcile |
| F1 | `QueryApi.build(snapshot)`；消費 A1 格式並返回只讀索引與查詢 | `query.build(snapshot)` 成功後呼叫 `memberIds(id, 'recursive')` 或 `commonAncestor(a,b)`；root depth = 0 |
| F2 | `TransactionApi` 依 I1/I2/A2 和圖種規則 | `begin(doc, snapshot)` → `propose(draft, operation)` → `validate(draft)` → `commit(draft, revision)`；`cancel` 丟棄草稿 |
| F3 | `ExpansionApi` 依 F1、協調 A3/I3 | `expansion.toggle(view, id, queries, defaultForId)`；保留後代覆寫，刪除後 reconcile |
| I1 | `MutationApi` 依 A1 ID、F1 索引；AD model | `mutations.propose({base, operations: [{kind: 'ungroup', id}]})` → candidate，保存原生節點和連線 |
| I2 | `StructureApi` 使用 A2 診斷、F1/I1 的索引與提案；AD rules | `structure.validate(candidate, {unrelatedMembership: 'disjoint'})`；再做 `adRules.validate(original, base, candidate)` |
| I3 | `VisibilityApi` 依 A3/F3/F1 與 AD bridge | `visibility.project(view, queries, defaultForId)`，再清除無效選取；classic 入口由 loader 發布版本物件 |

## 交易與 view

I1 候選沿用 base 的 documentKey 和 revision，保留其來源。主程式於實際安裝已驗證的原生替換後才賦予新 revision。F2 commit 必須重新檢查版本、依序驗證結構和語意，再交 adapter stage。stage 僅準備新值。各 editor 在既有 command/undo/redo 入口一次安裝資料、PA 狀態和必要歷史。驗證失敗保留原文件與可重試的 draft。

導航保存目前層與選取；展開以 id→boolean 記明顯覆寫；可見性綜合焦點、收合與已存在的 ID。對無原生對應操作用 capability 和文件標明。以濾去已刪除資料及回到 root 作安全復原。

## 獨立測試範例

```ts
const { snapshot } = hierarchyFixture('activity');
const query = mockQueryApi();
const queries = mockQueries(testIndex);
queries.depth.mockReturnValue({ ok: true, value: 1 });
query.build.mockReturnValue({ ok: true, value: queries });
expect(query.build(snapshot).ok).toBe(true);
```

各 adapter 以 `vi.fn<AdapterType['method']>()` 注入原生 fixtures。Mock 依賴設在 tests，正式編輯器沿用既有流程。

F1 已提供 `hierarchyQuery.build(snapshot)` 的正式實作。完整查詢、回傳順序、LCA 歧義與 revision 重建規則見 [F1 交付](F1-IMPLEMENTATION.md)。
