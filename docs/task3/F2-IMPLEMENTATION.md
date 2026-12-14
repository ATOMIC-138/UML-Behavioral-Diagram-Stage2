# F2：共用編輯交易與 SMD 規則

本交付依 `WORK-ASSIGNMENTS.md` 的 F2 所有權實作，只改 F2 交易、SMD 規則及 SMD 建立／Modify 交易接點。起始版本為 `5178f239904084dc913d02f10183e33ef0fe7401`，個人分支 `task3/f2`。未修改其他成員的共用模組、workspace、renderer、文件或測試。

## 三圖比較及選擇

| 圖種／原始入口 | 優點 | 原有限制 | F2 採用方式 |
|---|---|---|---|
| SMD `src/editor/membershipSession.ts`、`useHierarchyModification.ts` | proposal 與正式文件分開；固定／可增／可移成員；Accept 先下載 JSON、成功才安裝文件；保留可修復的分支草稿 | 原本只有文件物件身分檢查；Reject 只清畫面，舊 session 仍可被 API 接受；交易流程未共用 | 以 SMD 的不可變草稿為基底，抽出可供三圖使用的交易流程；補取消失效與內容指紋；沿用原 UI 儲存／套用順序 |
| AD `public/activity-lib/editor.js` 的 `mutate/commit/undo/redo`、`hierarchy.js` 的 `proposal/accept`、`hierarchy-ui.js` | commit 前驗證，失敗還原；保存整份 JSON 歷史和 PA 不同步狀態 | 原生操作可能先改正式物件再 rollback；依賴 classic 全域與 editor history | 吸收「提交前再次驗證」及「歷史由 host 一次安裝」原則；共用交易不寫 editor、storage 或歷史；AD 原生接線由 I2/I3 負責 |
| SD `src/sequence/editor/editorState.js`、`svgEditor.js` | 多數 editorState 操作先 clone；保留 Fragment／Operand／Guard／訊息模型 | 未有與 SMD 完全對應的三種階層建立及會員編輯流程；不可臆造同義操作 | 吸收複製隔離；通用引擎不預設單入口或訊息語意，透過 A2 的 rules／stage 擴充 |

通用交易的正式來源只有 `validation/transactions.ts`。建立與 Modify 的最後提交已實際呼叫這個引擎；保留的 SMD `regionValidation.ts` 是圖種專屬可達性、入口、跨界、正交／固定區塊規則，`model/hierarchy.ts` 是既有幾何及原生寫回，沒有另複製一份規則或修改 F1/I1 模組。

## 修改清單

| 檔案 | 交付 |
|---|---|
| `src/shared/hierarchy/validation/transactions.ts` | `createTransactionApi`，實作 begin／propose／validate／commit／cancel，依現有契約注入 mutations、structure、diagnostics、rules、stage |
| `src/shared/hierarchy/adapters/smd/rules.ts` | `createSmdRules`、`commitSmdHierarchyChange`；保留原生 states、transitions、orthogonal lane／成員，保留 F&O 與一般 UML 語意差異 |
| `src/editor/hierarchyCreation.ts` | 三類建立先在複本產生原生 proposal，再經共用交易；失敗不安裝文件 |
| `src/editor/membershipSession.ts` | Modify 的 Accept 走共用交易；拒絕及取消使同一草稿系列失效；物件替換或同物件內容變動皆視為 stale；原生 writer 失敗可回報及重試 |
| `tests/shared/hierarchy/f2.transactions.test.ts` | 15 項：三圖契約、順序、循環、過期／取消／偽造／舊 token、二次驗證、失敗重試、隔離、診斷、例外 |
| `tests/shared/hierarchy/f2.smd.test.ts` | 13 項：三種建立、固定／合法及非法成員、入口、取消、過期、分支修復、巢狀／正交、PA、JSON、原生 writer 失敗及圖資料保全 |
| `docs/task3/F2-IMPLEMENTATION.md` | 本比較、API、驗證證據與限制 |

## 共用 API 與原子提交

```ts
import { createTransactionApi } from '../../src/shared/hierarchy/validation/transactions';

const transactions = createTransactionApi({ mutations, structure, diagnostics, rules, stage });
const begun = transactions.begin(nativeDocument, snapshot);
if (!begun.ok) return begun;
const proposed = transactions.propose(begun.value, operation);
if (!proposed.ok) return proposed;
const preview = transactions.validate(proposed.value);
if (!preview.ok) return preview;
// Host 應從目前的同一文件取得 revision，不能直接傳草稿舊版本。
const replacement = transactions.commit(proposed.value, currentRevision);
if (!replacement.ok) return replacement;
// 在既有 command/history 接點安裝 replacement.value，並賦予新 revision。
```

- begin 複製 native document 和 snapshot；propose 累積操作但不寫正式圖，也不強制每一步都是合法最終圖。
- propose 會令前一個共用 token 失效，避免誤提交舊 proposal。引擎使用私有 WeakMap 保存資料，外部改 visible draft 不會改真正交易。
- validate 依序執行 I1 `mutations.propose`、I2 `structure.validate`、圖種 `rules.validate`。每一層拿獨立複本，預覽不呼叫 stage。
- commit 先檢查版本，再重新完整驗證，合法才 stage。stage 只準備替換文件；成功後 token 失效，避免重複提交。驗證／stage 失敗保留草稿以便修復或重試。
- cancel 使 token 失效，不呼叫 stage，不改語意、PA、歷史或儲存。預期失敗保留下游 Result；非預期依賴例外轉成 `TRANSACTION_FAILURE`。
- 保留 successful warnings；拒絕 proposal 改 diagram、documentKey 或 revision。
- 草稿範圍必須由 host 綁定同一文件。commit 的 revision 是原既有簽名，沒有額外跨文件識別參數；切換文件時 host 必須丟棄草稿。

交易診斷碼包括 `INACTIVE_DRAFT`、`STALE_DRAFT`、`CANDIDATE_IDENTITY`、`TRANSACTION_FAILURE`；SMD 專屬共用診斷使用 `smd:` 前綴。原生 SMD 對外仍回舊 `HierarchyResult`，保留現有 UI 相容性。

## SMD 接線與相容性

建立：`useDiagramInteraction` → `createHierarchyFromMenu` → 原生 `model.create`（複本）→ `commitSmdHierarchyChange` → 共用交易 → 原 host `setDoc`。

修改：既有 `useHierarchyModification` → `membershipSession.accept` → 原生驗證／`model.update`（複本）→ 共用交易（再次驗證）→ 原 hook 下載候選 JSON → 成功才安裝正式文件及清除 session。下載失敗保留原正式圖與可重試 session；Reject 不安裝候選資料。

原生寫回繼續沿用 F1 的成員歸屬、region 邊界、entryByRegionId 和 `metadata.task2Hierarchy.paStatus = pending`。不改連線標籤、waypoints、節點內容、未知 metadata 或 JSON schema。只對已管理的 F&O 區域套單入口政策，一般 UML composite／orthogonal 不直接視作 F&O submachine。

SMD Modify 以原生 validator 驗證被編輯區域與 scope，再加共用交易的 ID／parent／cycle 及 SMD 原生圖保全檢查；保留原本分支根移除後可修復草稿，但非法草稿不能 Accept。取消和同物件原地修改也會使 session 不可接受。

## 與其他成員的依賴邊界

基線中 I1 `core/mutations.ts`、I2 `validation/structure.ts`、A2 `validation/diagnostics.ts` 仍只有契約。F2 不實作或改寫他們的檔案。

共用引擎已依上述介面完成注入及三圖標準 snapshot 測試。SMD 正式入口以原生模型提供不可變候選，再使用 I2 共用結構驗證、A2 共用診斷及原 SMD 專屬規則。結構驗證使用 F1 索引；原生模型保留幾何、入口及 PA metadata 的寫回責任。

各 editor 透過 `createTransactionApi` 注入 mutations、structure、diagnostics、rules 與 stage。AD 和 SD 的原生編輯接點由各圖種負責。

## 驗證紀錄

2026-12-13，macOS arm64，bundled Node 24.24.0，依專案原 `package-lock.json` 的版本（Vite 6.4.6、Vitest 3.2.7、TypeScript 5.9.3、React 19.3.1）。本機沒有 npm CLI，使用 pnpm 轉讀原 lock 並安裝；未交付新的 lockfile，原 package／lockfile 均未改。

| 檢查 | 結果 |
|---|---|
| TypeScript `tsc --noEmit` | 通過 |
| 全量 Vitest | 50 檔、568 項通過；F2 新增 28 項 |
| Vite production build | 通過；保留既有超過 500 kB chunk 提示 |
| `tests/browser/o3-modification.mjs`，Chrome | 通過：固定／可移／可加提示、Accept／Reject、下載失敗保留、save/reopen、巢狀和低縮放 |
| `tests/browser/stage2-regression.mjs`，Chrome | 通過：三類 SMD 建立、PA pending、Smart Open、儲存、拖曳、排版／SVG；SD、AD 原有流程及 AD undo |
| `tests/browser/task3-base.mjs`，Chrome | dev 和 preview 通過：AD bridge／頁籤重開、SD 巢狀與 guard 往返、BDD Smart Open |
| `git diff --check`、F2 所有權清單 | 通過；其他成員既有檔案無變動 |

重現方式（一般有 npm 的環境）：

```bash
npm ci
npm run typecheck
npm test
npm run build
# 現有 browser scripts 另需安裝 playwright-core 及 Chrome／Edge。
# 本交付使用執行環境已提供的 playwright-core，未改 package.json。
O3_BROWSER_CHANNEL=chrome node tests/browser/o3-modification.mjs
O3_BROWSER_CHANNEL=chrome node tests/browser/stage2-regression.mjs
O3_BROWSER_CHANNEL=chrome node tests/browser/task3-base.mjs
```

## 已知限制及待共同整合

1. SMD 基線沒有 Undo／Redo UI／command history；本交付保留 immutable 原始與替換文件及 PA／entry 資料，測試確認可由 host 保存完整快照、重放和 JSON 往返，但不宣稱新增 SMD Undo／Redo UI。Task 5 的 history 接線及 F3 workspace 變更需由責任人協調；本交付不越界改 workspace。AD 原有 undo 另經瀏覽器回歸通過。
2. 共用引擎的 AD／SD 測試是注入介面的契約驗證；尚未完成其他成員的 AD／SD native transaction 接線，不能當成三圖共同階層 consolidation 全部完成。
3. 未跑 Windows／Edge、所有大型圖效能或人工九人整合／跨組 review。SMD eligibility 原有多次圖驗證仍保留；新增內容指紋於每次 eligibility 計算只取一次，不另每個節點序列化文件。
4. 初次驗收時 GitHub 連線對目標 repository 沒有 push 權限，因此先提供本機 commit、F2-only patch 及來源包。後續權限已開放，提交只使用個人分支 `task3/f2`；遠端提交狀態以 GitHub 分支紀錄為準，不直接合併共同分支。
