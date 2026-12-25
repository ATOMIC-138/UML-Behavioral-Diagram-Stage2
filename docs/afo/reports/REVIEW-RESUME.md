# AFO Review • 交接與重跑

## 工作狀態

2026-12-25（台北）。獨立 clone 位於 C:/Users/USER/Desktop/AFO-Review-Response。upstream = ATOMIC-138/UML-Behavioral-Diagram-Stage2，origin = YiTongLin0721 同名 fork。使用 fix/afo-review-response，沒有直接改動官方或原開發分支。近似中午基準的 detached worktree 在 ../AFO-Review-Response-history。未取得教師原始 ZIP。

- 交付版已合入官方 c224b35b66659a3293c0bdbee0c552753127e069，合併提交 4debc1c7a3ce717c99bf3e2b177c7e36720e6fd6。開工基準 bc359bad6b9e6ff005fac74900d75914d10d188e，歷史合併 PR 34。完整版本考證見 [技術報告](REVIEW-RESPONSE.md)。
- 已推送 40173184bd0b0118ba8649daaa24795f720598e2（實作）、218f90c59fd055a83ab77d27dbea60262e4d6f20（第一批證據）。[目前 fork 分支](https://github.com/YiTongLin0721/UML-Behavioral-Diagram-Stage2/tree/fix/afo-review-response) 和 [對官方 main 的比較](https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2/compare/main...YiTongLin0721:fix/afo-review-response?expand=1) 可查後續 commit。
- 15:03:13 新開 [PR 36](https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2/pull/36)，head 9c3a3c6ed26b7b17b482f89dd8efca1bcd7c4b91。它修改共用解析器與命名定義。隔離合併副本 .browser/joint 首輪 102/104，暴露三分支改走 legacy converter 時被補入 Process 標頭，以及沒有 participant 的 preview 診斷差異。當時改為保留原始 expression 且 fallback 要求 participants。15:17 後已改採官方新版文法路徑。合併副本再跑 commonReview、processAlgebraConversion、processCompatibility，3 檔 104/104。未把對方的提交併入交付分支，未執行合併版完整 CI。
- AFO 回應 PR 尚待建立。公開 API 可讀。此機沒有 gh，GitHub 連線尚未確認。原生 Git 可推 fork。官方 .github/workflows/task7.yml 在 main/integration 的 PR 執行 npm ci、test、build，fix 分支推送不觸發該 push 規則。請勿把 fork 推送視為 CI 通過。
- 下一步先核對 PR 36 與 upstream/main 是否變動，確認沒有相同來源 PR，再由已連線 GitHub 建立官方 main ← YiTongLin0721:fix/afo-review-response。標題可用「AFO SD review: preserve nested references, project revised PA and verify regeneration」。檢查 diff、checks、mergeable、權限，保留由維護者決定合併。若 PR 36 已合併，重驗 16 案及非 SD 目標。其餘待補為 45 列逐一手動對照、巢狀來源回寫與錨點更新。

## Windows PowerShell 重現方式

Node 26.13.1，Edge 159.0.4402.78。Playwright Core 1.66.1 放在隔離的 .browser 目錄，未變更 package.json 與 lockfile。在新 clone 首次重跑才需建立三個 baseline worktree，原工作區已有 history。

~~~powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
git diff --check
git diff --cached --check
git diff c224b35 HEAD --check
git worktree add --detach ../review-noon 6813f9f
git worktree add --detach ../review-base bc359ba
git worktree add --detach ../review-official c224b35
node scripts/review-afo.mjs ../review-official official.local.json
node scripts/review-afo-sites.mjs ../review-noon ../review-base ../review-official .
node scripts/review-afo.mjs ../review-noon history.local.json
node scripts/review-afo.mjs ../review-base latest.local.json
node scripts/review-afo.mjs . after.local.json
node scripts/review-afo-verify.mjs after.local.json
Get-ChildItem tests/integration/*.test.mjs | ForEach-Object { node $_.FullName }
npm.cmd install --prefix .browser --no-save playwright-core@1.66.1
$env:NODE_PATH=(Resolve-Path .browser/node_modules).Path
$env:AFO_BROWSER_EXECUTABLE='C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node tests/afo/integration/review.cjs
foreach ($case in 'officialLibrary','inline','crossGroup') {
  $env:AFO_BROWSER_ARTIFACT_PREFIX=".browser/$case"
  node "tests/afo/integration/$case.cjs"
}
$env:AFO_BROWSER_ARTIFACT_PREFIX='.browser/group-a'
node tests/browser/afo-a.cjs
foreach ($group in 'f','o') {
  (Get-Content "tests/afo/group-$group/combined.cjs" -Raw -Encoding UTF8).Replace('fixtures/afo/group-', '.browser/group-') | Set-Content ".browser/$group.cjs" -Encoding UTF8
  node ".browser/$group.cjs"
}
foreach ($case in 'afo-modal-contract','sequence-navigation','sd-lifeline-classification','process-algebra','rs-conversion','stage2-regression') {
  node "tests/browser/$case.mjs"
}
~~~

## 15:17 更新前的驗證紀錄

- ci、typecheck、build 通過，保留 Vite chunk size 警告。第一輪 1853/1854，舊 rCore 預期拒絕已可表達的子圖。補強完整性與失敗路徑後，新增測試在內 158 檔 1858/1858。PR 36 相容調整後一次預設平行執行 1857/1858，唯一失敗為 tests/metrics/metrics.test.ts:397，461.105 ms 超過 150 ms。未改門檻。
- review-afo-verify 對 16+1 案核對 checker、拒絕訊息、順序、端點、JSON 重開及 SVG。native.json 另記錄 fragments、workflow、messages 獨立生成與重開，合計 12 種運算子，workflow 4 activations、messages 3 activations 及 2 notes。隨機產生的識別碼不可直接比較整份檔案。
- feature-edits、feature-matrix、integration、remaining 四個 .test.mjs 均為 exit 0。Edge 的 A、F、O、officialLibrary、inline、crossGroup 均通過。F/O 使用只更換輸出路徑的副本。O 首次遇開發伺服器熱重載，重跑通過。afo-modal-contract 補上缺漏的 hierarchy fields 模組及 combobox 定位，3/3。sequence-navigation 發現子視窗重複上下文，修正後通過。sd-lifeline-classification、process-algebra、rs-conversion、stage2-regression 通過。
- review.cjs 從正式 Process Inspector 開啟 SD，修改 guard、存 JSON、只用 PA 與原始模型另開新圖。edited.json、guards.png 可查結果。完整 45 列每項直接操作與手動畫等價圖仍為 PENDING。
- f183b20cd6aa7ccd8b1363e3cbfed8841016cf10 保留原 PA，新增 review-afo-verify.mjs。相容調整後再次通過 typecheck、build、review.cjs。npm.cmd test -- tests/metrics/metrics.test.ts 為 13/13，npm.cmd test -- --maxWorkers=2 為 158 檔 1858/1858（135.01 秒，metrics 檔 96 ms）。沒有修改效能門檻，不能據一次重跑排除機器負載敏感性。
- BDD/IBD 額外檢查使用 tests/integration/*.browser.mjs 的隔離副本，僅切換為 playwright-core、Edge、Vite preview 動態埠及獨立輸出。feature-matrix 52/52。workspace、ibd-completion、ibd-task 在 Smart Open 後分別等不到 Part primary、Sensor、logger。直接將三份 JSON 匯入未修改的 bc359ba 和修正版，兩版都回報 Activity editor is still loading or could not start（src/ui/ActivityWorkspace.tsx:140–144）。官方基準也重現完整 workspace 超時。
- 在各次 app-header 上傳前加入 await page.locator('.activity-workspace').getByText(/引擎已就緒/).waitFor({state:'attached'})（換用當前頁面變數）。兩版均可讀三份 JSON，修正版三支流程重跑全部通過，含 IBD 再生及 SVG。沒有修改 AD 或其他組的程式。初始載入競態仍存在。當地副本 .browser/extra.mjs、control.mjs、reopen.mjs、wait-ad.mjs、ready-run.mjs 分別保留原跑法、官方控制組、立即重開、等待就緒重開、加入就緒前置條件的整套驗證。
- git diff --check、git diff --cached --check 和 git diff bc359ba HEAD --check 已執行。教師檔案、瀏覽器套件、臨時控制組均不在提交範圍。

## 整合 c224b35 後的驗證紀錄

- 官方 N 重跑 16 項，11 built、5 rejected。新增第 17 項仍失敗。交付版 16 項結果相同，第 17 項通過。scripts/review-afo-verify.mjs 驗證 JSON、SVG 及三個原生範例成功。scripts/review-afo-sites.mjs 對 H/L/N 和交付版分別跑相同無版面 IUT 模型，輸出 fixtures/afo/review/sites.json。歷史 17 案重跑的 JSON 與保存證據逐位元相同。
- npm.cmd test -- --maxWorkers=4 為 159 檔 1865/1865，124.51 秒。包含官方 revisedPaGeneration 7 項及 AFO commonReview 4 項。npm.cmd run typecheck、npm.cmd run build 成功，Vite 仍有既有 chunk size 警告。正式 Edge review.cjs 再跑成功，確認最新版由共用介面生成、修改第三個 guard、下載 JSON、重新生成。其餘瀏覽器場景見前節，未在 15:17 合併後再跑全部。
- 本版新增的生成入口限於有 IUT、afo、coregions 或 messageUsages 的 SD preview。其餘使用官方 Behavior 路徑，並保留原始 PA。未將其他組 PR 36 合併到本分支。GitHub 官方回應 PR、遠端 CI、合併權限均 PENDING。
