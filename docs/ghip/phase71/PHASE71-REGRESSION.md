# GHIP Phase 7.1 驗收與獨立審查

驗收對象為本機 Assignment 4，產品 4e1a7e28011d695da106a4f38bfcd8341483fd13。完整紀錄在桌面 GHIP-Phase71-Evidence，本節路徑均以該處為根。verified 為修正 ID 前的中間檢查，candidate 為最終產品的 Chrome 驗收。比較既有產品與獨立報告的版本時，不合併不同分母。

## 來源與基本檢查

項目 | 結果 | 索引
--- | --- | ---
npm ci | 候選工作樹與獨立官方工作樹均成功，此後未修改依賴 | stages.txt、ci71.log、ci-official.log
npm run typecheck | 通過 | type.log
npm test | 184 檔、2,377 項通過，Phase 7 的 2,359 加上本次 11 個弱序與 7 個 Handler 測試 | vitest.log、core.txt
Phase 6／7／7.1 聚焦 | 五檔 129 項通過，含原六個 5.9 案例。補強斷言不重複計數 | focused.log
npm run build | 通過，仍有 Vite 大 chunk 提示 | identity-build.log、steps.txt
Activity hierarchy、Legacy | 完整套件包括 activity-bridge、a1.normalization、hierarchyStage2Compatibility、previouslyLegacy、phase6。最終另跑 i1、pr46 遷移及階層聚焦 17 檔 121 項，不另加總 | vitest.log、candidate/legacy-hierarchy.log
git diff --check | 本輪與官方基準各自檢查，提交前另檢查 staged 差異 | 本機 Git
Chrome | 159.0.8154.113，真實 Chrome 由 Playwright 和既有 Chrome DevTools Protocol 腳本驅動 | candidate/ 內同名 log 和退出碼檔

## Section 10 的五個正式示範

以無 saved drawing 的程序、範例與記錄生成。透過實際編輯器控制項直接建立或修改元素，測試歷史、序列化、重新打開、兩版 Fresh、SVG 與相應模型。Smart Open 載入活動 JSON 和 Save Project 載入整個專案是不同檢查。部分直接建立操作在同套件的其他測例驗證，沒有把從範例開始誤寫成在空畫布手繪全部圖素。

示範 | 教師核對與實測 | 直接建立、重開與比較證據
--- | --- | ---
A Two exits, one interrupt | iWork 重複兩次。選第二次、兩個既有出口只一個有 bolt。移動成員帶動區域並各自重路由，交換指定後重做。比較所有端點及額外四段 | activity-scenario-a 建立／移除 binding、Undo／Redo。activity-semantic-persistence 在隔離工作階段重開、雙 Fresh、SVG。另有 fields/08、10 全專案比較
B Nested regions | region-wide 中斷從區域出發，普通 accept 維持 control，typed catch 守住內層。改 CardError 和 weight，折疊後重開再展開 | activity-scenario-b 比對 graph、collapsed、各邊 kind、雙 Fresh 與 SVG。另有 handlers 建立／移除巢狀處理器、專案重開、歷史
C Branching and joins | 三守衛、終止臂、條件 join，編輯目標、守衛與 joinSpec。核對兩種 final、繼續路徑、具名入邊 | activity-scenario-c 和 explicit-fork 載入生成模型、歷史、隔離重開及雙版面。firm/01、03、04、11 有專案與 SVG。直接新增和重連控制流另看 production Phase 2B
D Data and expansion | 兩輸出只餵一個 buffer。更改 Pin、mode 和流屬性，保留端點、集合與 boundary | activity-scenario-d、expansion-bindings 有新增、刪除、復原、專案與活動檔往返。fields/07、13 和 firm/05、06 補雙版面與匯出
E Partitioned activity | 載入 Station，兩維、顯式排除、配置分區。換序、更名與重新分派，保留 parent、ownerId、typeId 及 exclusions | activity-scenario-e 從結構記錄產生，含歷史、專案、雙版面。fields/14、15 比對完整 plan。沒有聲稱手繪任意外部結構類別

五個主情境與 30 個內建範例 × Smart／Structured 共 60 組輸出都在 candidate/production.log。該檔最後列出當次 temp/ghip-activity-browser-* 資料夾。candidate/guards.log 的 264 筆幾何測量無碰撞。這是指定樣本結果，不能推論任意字體、任意縮放和手放位置。

## 重跑入口

先 npm ci 及 npm run build，再以 Vite preview 啟動本地站，令 GHIP_ACTIVITY_URL 指向它。另需可用的 Chrome、CHROME_PATH、Playwright 或 PLAYWRIGHT_PATH，部分外部腳本使用 playwright-core、NODE_PATH 及 Chrome channel。它們只供 QA。保留 GHIP_CAPTURE=1，將 GHIP_CAPTURE_DIR 指向已建立的證據目錄。每個旗標分開跑，避免多模式被首個分支短路。

- node tests/browser/activity-semantic-integration.cjs 不帶旗標為 production，另逐一加 --phase3、--phase3-extra、--phase4、--phase3-a、--decision-input-behavior、--actions、--accept-event、--action-parameters、--edge-constraint、--structural-link-actions、--selection、--transformation、--collections。
- node tests/browser/activity-phase6.cjs 不帶旗標為 matrix，另逐一加 --startup、--edit、--regeneration、--mixed、--references、--special、--expansion、--upgraded、--advanced、--decision、--guards、--phase7、--compare7。覆蓋 nested references、Decision Input、Mixed Projection、處理器組合、舊檔及雙入口。比較組的 30 列有 22 列生成或保留退回語意，8 列安全拒絕，另測兩個重綁。
- 另執行 activity-phase5.cjs、activity-library-drafts.cjs、activity-keyboard.mjs、project-startup.mjs、sequence-navigation.mjs、smd-label-classification.mjs、sd-lifeline-classification.mjs、process-algebra.mjs、task-de-plain-pa.mjs。共用功能只計回歸，不作 GHIP 貢獻。外部 typed.cjs latest、focus.cjs、headers.cjs 來源為 GHIP-Phase7-Evidence/db5b7ce 的拷貝，typed 含六組 Editor、SVG、Fresh 文字案例。
- 以上合計 40 次，見 candidate/first.txt、second.txt、third.txt。另跑 node tests/browser/activity-phase6.cjs --phase71 後分別接 weak、handlers、firm、fields。每次將 PHASE71 設為獨立目錄，PHASE71_CASES 留空。輸出對照 [Finding 5](PHASE71-REGENERATION-MATRIX.md)。從工作樹根執行 node tests/browser/activity-phase71-replay.mjs，附上 firm/finding5、fields/finding5、handlers/finding5 三個證據目錄的實際路徑。此三組原跑 28 組通過。後加的普通具名邊另存 ordinary/finding5，重跑時加此第四個路徑，合計 29 組，見 model-replay-all.log。最新版 firm 已含 name，不必重複計算。不要把瀏覽器執行次數或重建筆數加入 Vitest 總數。

- 另以 node 執行 tests/browser 下獨立的 activity-combined-join-fork.cjs、activity-decision-continuation.cjs（預設、--strict、--loop）、activity-flow-rates.cjs、activity-parallel-branches.cjs、activity-structured-activity.cjs（預設、--loop、--conditional），共九組，見 additional.txt、more.txt、modes.txt 及重跑記錄。涵蓋 5.4、5.5、5.7、5.9、5.13、5.14、7.1–7.3 和流量屬性。另以 --phase71 firm 的 name 案例檢查一般邊名稱。以上均在最終產品執行。

## 失敗與重跑

- handlers1.log 有兩個單動作 wrapper 失敗，修正 revisedChain 後 handlers2.log 通過。b2.log 的 TS narrowing、idtype.log 及 idbuild.log 的 endpoint union 已以明確檢查修正，成功版見 identity-build.log。初次 h1.log 拒絕測試的唯一區別是 savedAt。現只正規化該匯出時間，仍全量比較圖與來源。
- edit.log 初次等待 Inspector 診斷逾時，空白弱序狀態元素攔到查詢。a725427 改為單獨的 aria-live，未改原 --edit 斷言。verified/edit.log 及 candidate/edit.log 通過。
- candidate/weak.log 首次在 clearDiagram 等待預設節點消失時逾時，尚未開始第一個 seq 生成。React 的隱藏檔案欄位早於 mount 註冊 change。可能是初始化時序，沒有證據顯示為排序演算法錯誤。保留原命令與原時限重跑 weak-retry.log。另加等候 doc-status 的初始化條件，仍須證明空節點、空邊及後續完整矩陣，見 weak-ready.log。未擴大 30 秒時限。兩次重跑均完成八個正例和三個保護案例，weak-ready 另有 32 組 PNG／SVG。
- structured-activity-conditional.log 首次在 activity-structured-activity.cjs 第 243 行 Undo 後以固定上邊框點選 quote，等不到屬性表單。原腳本和原時限連續兩次成功，詳見 conditional-retry.log、conditional-repeat.log。相同資料的 compare7 也成功。與渲染及命中時序相符，但首次未捕捉 elementFromPoint，無法排除偶發的 GUI 選取問題，保留 7.3 限制。
- 預覽站更新期間曾提前讀取 dist/index.html，檔案尚未寫完。正式套件在建置完成、HTTP 200 且 index.html 和 editor.js 位元比對一致後執行。

## 獨立原件與 5.9

GHIP-A4-review.zip 的 SHA-256 為 f04fa3fb53b82db1bb7adea3e766182757ced52f4cc07598284aa9c4003a41d7。archive.sha256、review/ 保留原件內容。核過 README.md、CODEX-PROMPT.txt、GHIP-5.9.patch、redlog、greenlog、a4focused、buildlog、diagnostic.test.js、compatibility.test.js、compatibility.log、diagnostic-only.patch、try1、try2、try3。只採為審查資料，無執行夾帶腳本或套入共用實驗。

原件為 9fb30e67e99fe952f00531ab81c45c09faef238a，當時官方對照 2ac9c6d。redlog 52 通過、6 失敗，a4focused 58 通過，greenlog 為 179 檔 2,298 通過，建置成功。try1 為 10 失敗、6 通過，try2 僅改 par 後 4 失敗、12 通過，try3 只改相容性仍有 10 失敗。這些是獨立歷史資料。原始相容性記錄可解析 seq 且 SD 接受，AD 拒絕。測試呼叫 common 不能代替真實 Inspector。

patch-diff.txt 與本機 249473b8c0928467b9583ad6eda36a07fe913bd5 分段對照如下。

區塊 | 核對
--- | ---
src/activity/processAlgebra.ts | 同因同解。revisedChain 已組裝 par，但未設 supportedChain 而回傳 null。兩者均在 par 分支設旗標。原件在獨立官方工作樹 apply --check 成功。產品已具備，不重套
tests/activity/phase6.test.js | 三個來源各 native／common 共六例皆已涵蓋。獨立補丁另逐組比較 [2]、[3]、[2,2]、head 對 fork、tail 對 join 及動作代碼多重集合。bbee1af 把欠缺的斷言加入既有案例
路徑與輸出 | 原件只檢查生成時的核心結構。Phase 7 與本輪再驗真實 Inspector、Native、編輯、歷史、Save/Open、Smart／Structured Fresh 與 SVG，見 phase7.log、phase6.test.js、phase7.test.js。沒有重複加入六項測試
