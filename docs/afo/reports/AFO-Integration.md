# AFO 整合候選驗收報告

**LOCAL INTEGRATION CANDIDATE — 跨組聯驗通過；正式外部契約及最終提交仍 PENDING**

以共同 Foundation `edd4b701685170bb66b36834e399d19cd9af50f9` 為起點，僅在獨立工作樹 `afo-integration` 與本機 `integrate/afo-validation` 執行。遠端 `integration/afo-sd` 仍停在 Foundation；未合入 main、未修改任何個人或組內分支，未執行 force push 或 Revert PR #2。

## 輸入確認

|組別|遠端 SHA|獨立全量測試（本機重跑）|驗收|
|---|---|---|---|
|A1/A2/A3（共同接手成果）|50b61902f966fdc08c5b0183ea0f7582017f2834|924/924|[Group A](Group-A.md)|
|F1/F2/F3|b6286b9fcd6e176934994f43ff0b9f489cca8b19|910/910|[Group F](Group-F.md)|
|O1/O2/O3|9c35729ace746a4b83fef3b80df8ee6e735ab628|937/937|[Group O](Group-O.md)|

F 與 O 六條個人分支均為組內分支祖先。A1/A2/A3 個人分支仍為 Foundation，依共同接手方式使用 A 組完整報告及程式，而非宣稱三人各自 Push。三組交付 SHA 均為此候選分支祖先。O2 個人提交 `3f5a015e7b530a5737e41f4d38f5dca4c0351d49` 保留。

## 整合實作

- A → F → O 以一般 merge 保存歷史。A/F 八個、F/O 五個共用檔案衝突由整合分支統一處理；各組功能皆保留。
- 保留 A 的 PA fallback、字義／型別、獨立非同步信號與回覆、弱序、分支 guard、Coregion、orderedBands；F2 收集的 UUID 及 operand.contents 由同一遍 Pretty traversal 取得，兼容 A 的 members 與空分支。旧 ref 編輯保留 A 表單，契約 ref 使用 F2 表單和 placement。
- F1 定義／單次使用編輯保留，單次非同步消息 actuals 和 payload、operationRefId / signalRefId 分開。重新投影不刪除 typed lifeline。沒有擴充資料的舊 Pretty 模型不被強制加入空 meta.afo。
- 同一正式 Workspace 註冊 F（interaction definition、hierarchy、occurrences）後註冊 O（ordering、timing、annotations），卸載反序，保留 execution toolbar 與 timing panel 同時操作。共同 renderer 先量測 F3 再 O，維持原本局部位置及 mapPoint，保存及 layout 同時檢查 execution 與 annotations。
- O 組密集 fixture 的子圖實際 lifeline ID 為 a，將 generic fixture 的 buyer 綁定改成真實 child ID a，以滿足 F2 驗證，未放寬檢查。
- 新增 crossGroup fixture、三項整合檢查及實際瀏覽器腳本；紀錄實際輸出 SVG、PNG。

## 可重現驗證

環境 Linux、Node 24.24.0、Python 3.12.16、Chromium 158.0.8127.0（各組 Windows 報告另列 Node 22/Edge）。沿用共同鎖檔乾淨安裝的依賴，未更新依賴及門檻。

- A/F 初次整合 TypeScript PASS，AFO + sequence 101/101。
- A/F/O 初次測試 148/153，五項空 meta.afo 相容失敗，修正後 153/153。加入跨組測試後全量 `python scripts/run_checks.py`：99 檔 1004/1004、typecheck、build PASS。Vite 既有大 chunk 警告保留。將密集 fixture 抽出後再次執行 crossGroup 3/3。
- Chromium 實際工作區：A `tests/browser/afo-a.cjs`（適配 F1 actuals 直接編輯後 PASS）；F `tests/afo/group-f/combined.cjs`（舊圖 execution、Case 3、frame/arguments/ref/endpoints、lifeline drag、切換、重開、再生、SVG PASS）；O `tests/afo/group-o/combined.cjs`（四種時間項 CRUD、gate、invariant、保存重開、重新配置、切換、SVG PASS）。Linux F/O 使用暫時副本改 browser executable 和證據輸出路徑，未覆蓋原本 Group F/O 圖檔。
- 新 `tests/afo/integration/crossGroup.test.js` 3/3：Case 5 在 F1 單次使用模式保持 async call / signal actuals；Case 6 同圖 F3 三條執行、A Coregion、O Timing/Gate/Ordering/Invariant/Note；重排、收合、保存重開及資料再投影；Case 4 插入較前訊息後穩定 ordering 鍵保留。
- `tests/afo/integration/crossGroup.cjs` 真實 Chromium PASS：匯入無預存配置的組合 raw 模型，編輯 O2 時間觀察及 F3 execution finish，保存重開、Auto Layout、核對 A Coregion、訊息使用 ID、執行端點、兩 ref、實際下載 SVG、無 pageerror。證據 `fixtures/afo/afo-cross-dense.png`、`fixtures/afo/afo-cross-dense.svg`。

## 待驗與判定

|正式案例|候選結果|限制|
|---|---|---|
|1 複合弱序|SD 入口投影測試 PASS|獨立舊 parser 原入口仍拒絕；正式共用文法與寫回待驗|
|2 三分支 guard|模型及保存 PASS|編輯寫回官方 PA 待驗|
|3 獨立 ref|正式 Workspace PASS|正式 IUT 與 Inline SD 主機待驗|
|4 穩定 Ordering|模型插入、重投影 PASS|正式 Parser/IUT 使用鍵和結構交易待驗|
|5 call / signal|正式 Workspace、單次使用保存重投影 PASS|外部正式宣告／IUT 聯驗待驗|
|6 密集圖|跨組同圖實際 Chromium 及模型 PASS|所有排列的視覺品質、IOD/Inline SD 與真人完整演示待驗|

45 項分工以三份組內逐項報告為準。本候選不是老師 45/45 端到端完成宣告。未合入老師 upstream 最新資料庫，不使用 occN 猜測跨次解析的使用身分。正式 Process/Interaction/Condition/Structure Library 與 IUT 回寫、Parser 正式入口、IOD Inline SD 主機仍須以外部約定介面驗收；A 組報告中的部分直接操作與新 PA 再生仍標 PENDING。完整交付必須在教師要求的目標環境重跑、再經授權發佈。

### 執行命令（專案根目錄）

```sh
npm run typecheck
npm test -- tests/afo
npm test
npm run build
python scripts/run_checks.py
git diff --check
# playwright-core 須位於 NODE_PATH
AFO_BROWSER_EXECUTABLE=/path/to/chromium node tests/afo/integration/crossGroup.cjs
```
