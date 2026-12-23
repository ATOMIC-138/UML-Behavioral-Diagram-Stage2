# GHIP Phase 1A 實作與驗證紀錄

基準 `c4dd535` · 分支 `ghip/complete-activity-diagram` · 2026-12-23（Asia/Taipei）

## 檔案與用途

| 檔案 | 用途 |
|---|---|
| [src/activity/semanticDocument.ts](../../src/activity/semanticDocument.ts) | AD semantic schema v1、ID/binding 檢查、語意 JSON 讀寫、usage 查詢與 immutable condition 編輯。 |
| [src/activity/semanticProjection.ts](../../src/activity/semanticProjection.ts) | 讀取真正的 accepted AD AST，透過 PrettyAD builder 一次性 materialize。Fresh projection 將語意模型交給現有 UML bridge。 |
| [tests/activity/fixtures/semanticFoundation.ts](../../tests/activity/fixtures/semanticFoundation.ts) | 重複 Interaction 的 PA、明示 occurrence 對照、pins、object flow endpoints 與最小 guard。 |
| [tests/activity/semanticFoundation.test.js](../../tests/activity/semanticFoundation.test.js) | 使用真實 ProcessCheck、原生 PrettyAD builder、AD bridge、ActivityModel smart layout 與 SVG exporter 的九項自動測試。 |
| [docs/ghip/semantic-foundation.md](semantic-foundation.md) | 現有與待協調的契約、AD schema、provisional adapter、資料流與工作包接點。 |
| 本文件 | 測試結果、重現方式、交付界線與 Git 狀態。 |

## 可重現證據

```sh
npm test -- tests/activity/semanticFoundation.test.js --reporter=verbose
python3 scripts/run_checks.py
```

本次使用 Node.js v20.19.5、npm 11.6.4 及 Python 3.13.5。完整檢查 exit code 為 0。TypeScript typecheck 通過，90 個檔案的 **1027／1027** tests 全數通過，production build 通過。逐檔比對基準稽核的測試記錄，原有 89 檔、1018 項的數量及通過狀態均一致，新檔新增 9 項。Vite 仍有基準已知的 minified chunk 超過 500 kB 警告。

| 案例／測試位置 | 實際結果 |
|---|---|
| A　同一 Interaction 的兩個 occurrences（`semanticFoundation.test.js:50`） | 通過。兩個 node 的 interactionId 都是 `interaction:cancel`，各有獨立 usageId 與 nodeId。依 `usage:second-cancel` 取到 node，object flow 實際從 `node:second-cancel`／`pin:second-result` 到 `node:check`／`pin:check-input`。SVG 的 edge source 確認指向第二次使用。 |
| A　local edit、前置 action、顯示名稱與既有 IDs（:75） | 通過。第二次使用可顯示 `Retry cancellation`，第一次維持 definition 的 name。加入前置 action 並修改 definition name，重開語意 JSON 後，原有 usages、nodes、pins 和未替換的 edges 繼續使用各自的 IDs。 |
| B　guard 編輯、語意 JSON 與 fresh SVG（:121） | 通過。原圖 guard 為 `[cancel confirmed]`。修改 condition expression、儲存並重讀 semantic JSON 後，bridge 輸入沒有 x/y，`prepare` 以 auto 模式排版。原 edgeId 與 conditionId 不變，新 SVG 顯示 `[retry requested]`。 |
| A　legacy PA 一次性 ID materialization（:145） | 通過。無明示對照時建立三個獨立 usage IDs，兩次取消共享一個本地 interactionId。保存與重讀後，兩次投影的 process、usage、node 與 edge IDs 一致。 |
| A　named equation 的新版 source offsets（:159） | 通過。用真實 checker 檢查在原 PA 前插入 action 的 named equation，以新 offsets 連到原本的 explicit usages、nodes 和 pins。Parent equation 中的新 action 接到原第一個 occurrence。這個案例對照明示 ID，跨匯入的 control-edge reconciliation 另待實作。 |
| C　accepted compound sequence 與 process reference（:183） | 通過。Checked compound operands 產生正確的 call 進出邊。`ref Recover` 的 editor `ref` 保有 `process:recover`，現有 PrettyAD renderer 出現 rake。 |
| A　漏綁／錯綁／重複／多餘（:198） | 通過。四種類型均會報錯，避免基準中同名用例回落到第一個的行為。 |
| C　Parser 相容性與 Phase 1A 邊界（:210） | 通過。AD checker 拒 `seq` 的結果無法進入匯入路徑。checker 可接受的 expansion region 由 Phase 1A 清楚報出超出範圍。通過 checker 的 ref 若缺 process ID 對照，同樣有明確錯誤。這些斷言證明失敗有診斷。 |
| B／C　無效持久化與 endpoint（:225） | 通過。拒絕未知的語意格式版本、失效的 conditionId 與錯誤 pin owner。 |

## 已驗證範圍與後續

- 重複 Interaction 的明確綁定、已有 IDs 的保留、control flow guard 的語意保存與 fresh projection，均在 Phase 1A 的獨立路徑驗證。Pin ID 引用由語意 model 保持，現有 GUI 透過 pin 名稱更新的基準缺口仍需接上 ID-based 交易。
- 既有 Activity layout JSON、Hierarchy、Named Views 與其他圖表路徑仍使用原有實作，原有測試全部通過。本階段的 SVG 與 smart layout 驗證由 Node 測試呼叫真實 AD 引擎。瀏覽器的 GUI 寫回、localStorage 或 project 內保存 semantic v1、模型驅動的 Named Views 是後續整合項目，尚未做端到端驗收。
- 範圍限定於基本 sequence、action、call、continuation、flow final 與 guard 更新。Interrupt、Expansion、多維 partitions、joinSpec 與其他進階能力留待各工作包。需要與 Parser／Library／IUT 協議的資料欄位及建議介面見[架構契約](semantic-foundation.md)。

## Git 交付狀態

`git diff --stat` 沒有輸出。這次的變更為六個未追蹤的新檔。新檔統計與 `git status --short --untracked-files=all` 如下。

```text
docs/ghip/phase-1a-verification.md           | 66 +
docs/ghip/semantic-foundation.md             | 68 +
src/activity/semanticDocument.ts             | 184 +
src/activity/semanticProjection.ts           | 217 +
tests/activity/fixtures/semanticFoundation.ts | 35 +
tests/activity/semanticFoundation.test.js    | 233 +
 6 files added, 803 insertions(+)
```

```text
?? docs/ghip/phase-1a-verification.md
?? docs/ghip/semantic-foundation.md
?? src/activity/semanticDocument.ts
?? src/activity/semanticProjection.ts
?? tests/activity/fixtures/semanticFoundation.ts
?? tests/activity/semanticFoundation.test.js
```

HEAD 為 `c4dd535`，工作樹交付人工 review。
