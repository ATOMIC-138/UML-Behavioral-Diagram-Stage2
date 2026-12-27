# Assignment 4 · Phase 7 驗收

受測產品 `2e76dcd3fc1b7b8cad1d24e07a635b7b36eb8ad3`，tree `bed1c08d40cb55433834a302a8f22b2f4bb24e47`。官方基線為 `8d9ebb0f20420c80565fbcbbad04d09d2825449f`。本機目錄 GHIP-Phase7-Evidence，原始日誌與圖片不放進 Git。以下檔名相對於該目錄。

## 可追溯結果

階段 | 結果 | 原始證據
---|---|---
依鎖檔重裝 | npm ci 成功，後續 package 與鎖檔未改 | ci.log
5.9 修正前 | phase6 52 通過、6 失敗，三個 PA 各兩個入口，ParseError | red6.log、red6.err
只改 5.9 後 | phase6 58/58，全專案 179 檔 2298/2298，build 成功 | a4focused.log、greenlog.log、buildlog.log
S4／S5 追加對照 | 修改前 I1 通過、iCancel 失敗，33/34 | eventred.log
最終專項 | phase6 58、phase7 19、phase7Comparison 34，合計 111/111 | target-50.log
最終全專案 | 182 檔 2359/2359。含其他團隊測試，總數涵蓋整個 Repository。111 項已包含在內 | vitest-50.log
型別與建置 | typecheck、build 成功，Vite 大型 bundle 提醒仍在 | type-50.log、build-50.log、post50.txt
Chrome 159.0.8154.113 | 26 次獨立命令均為 0。包含 3 個既有外部檢查腳本 | 2e76dcd/group0.txt 至 group5.txt 及 stable50/group0.txt 至 group3.txt，按下方規則取最後結果
SVG 補驗 | XML 解析 56 份，包含 A／B／C 的 44 份，另存 66 張截圖。程式比對標記與模型，不代表逐張人工審圖 | stable50/guards、2e76dcd/guards、stable50/svg-audit.json

前期調試紀錄另存。首輪將測資插在原陣列中間使既有索引偏移，多出一個非產品失敗，改為附加後得到可解釋的 6/58 失敗。初次 GUI 指向決策邊選單，平行分支應使用 data-par-swap。Conditional 應點區域邊界。修正選取方式後按原要求重跑。較早的 2349 項是加入事件別名兩個案例前的中間版。事件修正後以 #48 為基線時為 181 檔 2351 項。納入官方 #50 後淨增 8 項，逐檔對照顯示全數來自 tests/integration/smdPlainProjection.test.ts。GHIP 新增測試為 6 + 19 + 34 = 59。正式結論只採用最後的版本。沒有使用 diagnostic-only.patch。

## Chrome 版本核對

比對建置檔案時間時，發現預覽站換版期間有命令過早啟動，expansion 遇到一次 page.goto 的 ERR_HTTP_RESPONSE_CODE_FAILURE。較早啟動的 production 在 Scenario D 等待 Activity 新工作階段時也曾逾時。兩者均以原時限完整重跑，包含 A–E 與 60 組版面。第一次以 PowerShell 文字比對未通過，未採用該次檢查。改以原始位元組比對預覽站的 index.html 與 activity-lib/editor.js，兩者皆為 HTTP 200 且完全符合 dist。stable50 中 production、advanced、decision、phase3、phase7、compare7、expansion、startup、edit、special 以此次重跑結果為準，其他命令使用 2e76dcd 的結果。原始失敗日誌保留。stable50/hash0.txt 至 hash3.txt 記錄伺服器回應、產品 SHA 與首頁檔案摘要。stable50/browser-index.json 以命令為鍵列出採用的日誌目錄及退出碼。

## 重跑

在 Phase 7 工作樹根目錄執行。Chrome、Playwright 和本機輔助程式僅供驗收。指定 GHIP_ACTIVITY_URL 為預覽站網址，PLAYWRIGHT_PATH、CHROME_PATH 分別為已安裝的模組和 Chrome 執行檔。GHIP_CAPTURE=1 且 GHIP_CAPTURE_DIR 指向可寫目錄時會保留圖檔。先確認預覽服務已就緒。

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd test -- tests/activity/phase6.test.js tests/activity/phase7.test.js tests/activity/phase7Comparison.test.js
npm.cmd test
npm.cmd run build
git diff --check
git diff --cached --check
git diff --check 8d9ebb0f20420c80565fbcbbad04d09d2825449f HEAD
node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5481 --strictPort
```

以下在另一個 PowerShell 執行。對外提供的程式庫不需額外 QA 檔案。

```powershell
$env:GHIP_ACTIVITY_URL='http://127.0.0.1:5481/'
node tests/browser/activity-phase6.cjs
foreach ($mode in 'advanced','decision','guards','startup','edit','regeneration','mixed','references','special','expansion','upgraded','phase7','compare7') {
  node tests/browser/activity-phase6.cjs "--$mode"
  if ($LASTEXITCODE) { throw $mode }
}
node tests/browser/activity-library-drafts.cjs
node tests/browser/activity-keyboard.mjs
node tests/browser/activity-semantic-integration.cjs
foreach ($mode in 'phase3','phase3-extra','phase4','phase3-a','decision-input-behavior') {
  node tests/browser/activity-semantic-integration.cjs "--$mode"
  if ($LASTEXITCODE) { throw $mode }
}
node tests/browser/activity-phase5.cjs
```

正式腳本共 23 次。另在工作樹根目錄以 node 執行外部 2e76dcd/typed.cjs latest、focus.cjs 與 headers.cjs。typed 驗 6 個 Editor／SVG／Fresh 案例。production 含 A–E、60 個版面與 JSON／SVG。matrix 覆蓋 10 組雙入口，--phase7 另有 5 組。--guards 檢測 264 次，碰撞 0。--compare7 的 22 個正向或有退回行為的輸入和 8 個拒絕控制，另有兩個額外綁定流程。以上均為相互重疊的範圍，不可與 Vitest 相加。

LOCAL-5.9-249473b.patch 是由本機 249473b 匯出的差異，已對產品執行 git apply --reverse --check。外部獨立環境 ZIP 未取得。上述數據均在本機重跑，未核對原環境日誌及補丁雜湊。
