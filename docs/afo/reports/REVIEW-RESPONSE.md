# Assignment 4 • AFO Sequence Diagram 技術回應

## 交付前兩項阻塞修正（起點 a7a2c8d）

本次檢查時官方 main 為 24efa6f5e79cf94bc174c1d6d33edff67da7ba18，PR [#36](https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2/pull/36) 已在 2026-12-25 15:31:59 台北時間合併。該 PR 處理共用文法、三分支 guard、具名 preview 引用和 AD 整合。AFO 分支保留 c224b35 基底，沒有合併 main。下文 H/L/N/F 是先前各次評估版本，N 固定指 c224b35。最新相容性驗證另見交接文件。

### 空集合的處理

原本 convertDiagram.ts 以物件或陣列的真假決定是否改走 native adapter。空陣列也成立，使合法的 region、ref 被送往缺乏相同資料的路徑。revisedSequence.js 的 hasSequenceExtensions 現在檢查 processId 或非空的 records、coregions、messageUsages。僅剩空集合的文件繼續使用官方一般生成路徑。若其他有效資料仍需要 native 投影，只在送入 adapter 的副本移除空 messageUsages，避免 bindSites 把它解讀為一項「訊息數必須為零」的約束。非空 usage 仍接受既有計數和身分檢查。實際刪除最後一個 coregion 會留下 usage，測試確認重建後保留 usageId。

### 引用定義的處理

舊擴充入口可能在缺少 participants 時拋錯，或在補入 participants 後只保留 targetDiagramId。現使用官方展開後的 equations、readRevisedBehavior 及 sequenceDocument 取得可達子圖與引用參與者，交由原生投影使用。正式 IUT 則追蹤 Process Library 的 targetProcessId，以 process ID 共用子定義，以每個 binding ID 保留個別使用。遇到遞迴或無效綁定拒絕建立不完整的圖。擴充輸出和一般 SD 共用 requireSequenceReferenceDefinitions。Binding、arguments、returns 在每次使用各自複製。另補上原生投影對單一具名 region 的處理，供有真實擴充記錄時使用。

兩個問題是已重現的功能缺失，本輪提供針對性回歸。尚未逐列手動畫圖的項目仍是驗收缺口。測試沒有證明能把任意編輯自動寫回所有來源。一般 PA 的重新生成以傳入的 context 為準，個別編輯的跨重建持久性需要相應的穩定來源綁定。Activity 載入競態、任意巢狀來源回寫及跨組欄位維護均未修改。

## 結論與原始要求

建議回覆 iii。中午近似版及 14:38 的主線均重現教授列出的六項生成失敗。15:17 的官方更新已獨立修復這六項。AFO 交付保留官方共用解析器，補上 operand 內 ref、結構記錄、原始 PA 回寫與導覽修正。修正後，16 個輸入中 11 個可生成，其餘 5 個因目標限制或混用運算子被拒。這些結果只代表指定輸入。完整 Assignment 4 還要求每個語意元素能從 PA 和模型記錄建立、直接編輯、儲存重開、捨棄 geometry 再生、與手動建立結果比較。六案例與逐列證據見 [驗收矩陣](REVIEW-TEST-MATRIX.md)。尚無 45 列每一種操作都經正式 UI 獨立重做的證據。

本機查閱原始評估 HTML、TaskSequenceDiagram 作業、docs/afo 需求與分工、Group A/F/O、AFO-Integration、AFO-Final-Acceptance 和先前整合工作區 RESUME。兩個教師檔案均不收入版本控制。歷史報告中的測試數及畫面不算本輪成果。

## 版本與時間線

時間使用 Asia/Taipei。GitHub [PR 34](https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2/pull/34) 於 2026-12-24 23:47:18 建立，API merged_at 為 2026-12-25 14:21:20。Git merge 3745f151f343ea1e9ce02d26b913fcfd8f8a0f57 的 committer 時間是 14:16:44。兩欄意義不同。父提交為 6813f9f 與 18f464605564d52b7aa3661bdc4e18f66216a9df。相對第一父系新增的 33 筆歷史含 merge，見 [commit 清單](review-commits.txt)。主要內容包括 A 的訊息種類、角色與結構，F 的定義、分支與事件，O 的順序、閘門與時間，最後接上共用 IUT 及 IOD 內嵌工作區。

12 月 25 日中午前最後可驗證第一父系為 6813f9f3bedee2b65034d8769270124ba0afefc4，尚無 PR 34。未取得教師 ZIP 或 SHA，無法確認教師下載時間、分支及本機內容。隨後主線依次為 3745f15、14:21:11 的 8cc722c（async/signal、空綁定、operand members、IOD 快取）、14:31:49 的 d49bc5f（PR 35）、14:38:10 的 bc359bad6b9e6ff005fac74900d75914d10d188e（AD 定義與空 exchange 保存）。修正分支從 bc359ba 新建。15:17:06 官方新增 c224b35b66659a3293c0bdbee0c552753127e069，採用 revisedBehavior 和共用 definitions 展開。已在獨立工作樹重測後合入修正分支。日期不能代替祖先關係。可用 git log --first-parent --format="%h %ci %s" 及 git log --oneline 3745f15^1..3745f15^2 重查。

## 批評逐項判定

H 是中午近似版，L 是開工時 bc359ba，N 是 15:17 官方 c224b35。分類針對完整生成路徑。H 的擴充功能沒有逐一執行歷史瀏覽器測試，因此保留 UNVERIFIED。

|批評|H|L|N|證據及處置|
|---|---|---|---|---|
|Compound weak sequencing|JUSTIFIED|JUSTIFIED|ALREADY RESOLVED|#6 通過 checker，舊 converter 解析失敗。修正後第二 operand 直接指向 par，沒有新增 strict。|
|opt|JUSTIFIED|JUSTIFIED|ALREADY RESOLVED|#8 投影 opt，guard 為 ok。|
|ignore|JUSTIFIED|JUSTIFIED|ALREADY RESOLVED|#9 保存 filter i1，實際訊息只有 i2。|
|三分支 guarded alt|JUSTIFIED|JUSTIFIED|ALREADY RESOLVED|#5 保留三個獨立 guard。測試修改第三個再從 PA 生成。|
|bounded loop|JUSTIFIED|JUSTIFIED|ALREADY RESOLVED|#7 保留 min 2、max 4 及條件 ok，不依賴標題字串。|
|Library Context|JUSTIFIED|JUSTIFIED|ALREADY RESOLVED|#15 先前 checker 有定義，converter 報未定義。現在只引入可達的 Prepare，根 ref 指向含 i1 的子圖。|
|operand 內 ref|JUSTIFIED|JUSTIFIED|JUSTIFIED|#17 在 context 展開前先遇到未定義。內聯 equations 的 dSequence 另證實原本明確拋錯。現保留 members、父框與 operand index。|
|GeneralOrdering|UNVERIFIED|PARTIALLY JUSTIFIED|PARTIALLY JUSTIFIED|L 原生已有 ordering/index.js 及 regenerateLibrary.js，可依 site 保留端點。共用生成過去未消費這些資料。新測試核對 s2.send 到 s3.receive，缺端點拒絕。|
|Coregion|UNVERIFIED|PARTIALLY JUSTIFIED|PARTIALLY JUSTIFIED|L 原生 shared/coregion.js 已檢查同生命線事件。共用路徑現由 IUT usageId 加 end 建立，不以 y 座標選事件。|
|Formal / actual gates|UNVERIFIED|PARTIALLY JUSTIFIED|PARTIALLY JUSTIFIED|L 原生已有配對驗證。共用測試將正式 gate 接到 s2.send，actual 接到 s3.receive 並指定 parallel frame。|
|Timing|UNVERIFIED|PARTIALLY JUSTIFIED|PARTIALLY JUSTIFIED|L 原生已有四種時間資料與編輯器。共用測試同時投影 time/duration observation 和 constraint，驗證 JSON 重開與無版面重建。|
|語意編輯使來源 stale|JUSTIFIED|JUSTIFIED|JUSTIFIED|svgEditor 的行為變更分支會標記過期，保護無法回寫的來源。新增可驗證的獨立 alt guard 回寫。其他未支援變更仍保留警告。|

[四版 IUT 對照](../../../fixtures/afo/review/sites.json) 使用同一份官方格式 Process、三個 sites、兩個 gate、ordering、duration 和 coregion。四版 checker 均接受。H/L 在 weak seq 失敗，N 在 i1 缺收發端失敗，修正版由 sites 取得端點並核對全部記錄。這只證明該組合的共用路徑，H 個別原生功能仍保留 UNVERIFIED。

## 根因、採用方案與程式定位

1. src/ui/ProcessInspector.tsx 的 options 會合併 Library 和 local definitions。generate 呼叫 src/conversion/convertDiagram.ts:44–114。checkProcessDocument 使用新版 processLanguage，H/L 後續 convertSource 仍依賴另一套文法。這解釋相同輸入的 compatible=true 和 generator error 為何可以並存。
2. 保留 checker、跨圖限制與既有 converter。SD preview 透過 processDocument.ts:205 的 expandRecordedReferences 展開可達定義。官方 N 版在舊解析失敗時改由 readRevisedBehavior 建立共用 Behavior，覆蓋早期 AFO 分支的文法 fallback。只有 context 有 processId 或非空的 afo.records、coregions 或 messageUsages 時，revisedSequence.js 轉入 pretty/adapter.js、pretty/parser.js 和 computeInitialLayout。未改共用運算子優先序，未用畫好的圖替換來源。src/conversion/source.ts 的跨圖資料限制仍生效。
3. sequenceDocument.ts:99–221 走訪直接成員，將 frame、ref、message 的身分按順序放進各 operand，另保留供既有 layout 使用的遞迴 messageIds。原本只有訊息的檢查會誤拒只含 ref 的分支。dSequence.test.ts 和 rCore.test.ts 以前要求拒絕這些合法圖，現要求可重開、子圖完整、錯誤互動仍失敗。未改其他圖種的生成邏輯。
4. 原生 SequenceWorkspace 載入 Group F/O。共用生成也在投影時安裝並在 finally 釋放同一組功能。context.afo.records 放額外語意記錄，context.coregions 放使用事件。正式 context.processId 與 library 必須對應同一 expression。siteId 來自 IUT。可選 frameSites 用 id、start、end 和精確 token 對應 parser span，結尾不含在內。錯位、重複和剩餘錨點報錯。詳見 tests/afo/integration/commonReview.test.js:35。這是本分支新增的輸入欄位，尚未成為全組 Library 自動維護的欄位。
5. svgEditor.js:149–165 比較行為與版面。alternativeSource.js 僅對非 Library、無過期標記、單層 alt、每支一訊息的既有明示 guard 執行來源更新。先比對完整語意差異，再按 AST span 反向換字並重解析。其他變更沿用 stale。F1 的 libraryEditing.ts 仍以 splitUsage 處理正式 IUT，避免修改其他使用。SequenceWorkspace.tsx 移除焦點已存在時重複的上下文面板，避免子視窗有兩組相同控制項。

## 限制和交付

- 在 IUT/擴充路徑組合新版語法加多條命名 equations、任意跨庫遞迴 ref 與沒有明確參與者的定義，未證明完全可生成。裸 PA 不足以推斷 gate、事件和時間資料。未指定穩定 site 的普通圖，不能假設每輪隨機 ID 相同。
- 群組 C 的 Process/IUT 需提供同步 expression、使用位置與 binding。變動 expression 後必須一併更新對應位置。自動重寫任意巢狀語意與通用雙向 PA 編輯尚未完成。不能用取消 sourceStale 代替來源一致性。
- 跨組測試另發現 Smart Open 在 Activity 編輯器就緒前可能拒絕專案。官方與修正版皆重現，等待就緒後三種 IBD 存檔皆可打開。未修改其他組的載入機制。
- 測試命令、實際結果、分支和 GitHub 狀態見 [恢復紀錄](REVIEW-RESUME.md)。修正不等於已合併，正式回覆應保留 iii。

最新官方 main 在續作時已更新至 000bda0（#37、#38）。隔離套用結果及分支測試見 [交接紀錄](REVIEW-RESUME.md) 文末。
