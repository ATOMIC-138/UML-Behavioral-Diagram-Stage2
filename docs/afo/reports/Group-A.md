# Group A 開發檢查點

基於 group/a-sd b8917bfb1270b436c5049414329fc24b47e2d4c4。保留既有 SD 方言，遇到舊入口無法接受的合法 PA 時，以官方 processLanguage.parseProcess 的子樹與 guards 投影。未改動 AD 或 SMD。

重跑方式

    npm.cmd test -- tests/sequence/afoProcess.test.js tests/sequence/afoExistingContract.test.js tests/integration/processCompatibility.test.ts --maxWorkers=2

已驗證案例 1 的巢狀順序與三種 strict 拼法、案例 2 的第三個 guard 編輯與 JSON 重開、案例 4 的重複互動投影。occ 編號僅代表一次生成內的分離，未證明跨生成身分。這是部分自動化證據。

## 恢復工作

Object : Type 已在 pretty 入口、編輯器、layout 接入 instanceId、instanceName、typeId、typeName。model.library.structure 或 context.structure 的 ID 決定顯示名稱。objectType、afoProcess、afoExistingContract 共 19/19 通過。正式 Workspace 瀏覽器和官方 Library 端到端同步仍待驗。
## Group A 整合輸入

保留 b8917bfb1270b436c5049414329fc24b47e2d4c4。新增 PA 轉接 9d840cd、Object : Type b6e64af、非同步語意 c3f7836、Reply 16d0773、Coregion 6871d6d。

- npm.cmd run typecheck、npm.cmd run build 通過。首輪 899/908，舊 parser 3 項及平移 5 項失敗，已限制 revised PA 至生成入口並避免無區段時查詢 DOM。Metrics 189ms 超出 150ms，隔離 13/13 通過。npm.cmd test -- --maxWorkers=2 最終 88 檔 908/908。未變更門檻。
- Edge 159.0.4402.78，提供 playwright-core 後執行 node tests/browser/afo-a.cjs。正式工作區匯入 fixtures/afo/group-a.json，在共用屬性編輯展開 Common fields 分別改 arguments 與 payload，右鍵 Add coregion，選同生命線兩事件，存檔重開及 Auto Layout 後匯出。證據 group-a.png、group-a.svg。點選區段端線可修改或刪除。
- PA 再生成另由 asyncKinds、objectType、coregion、replyUsage 測試。Reply 使用顯式 messageUsages，尚須正式 IUT 回寫。跨框座標、F/O 整合、所有 1–23 逐列瀏覽器驗收與六例最終版尚待確認。未執行真人驗收。

## 補充獨立驗收（基於 16e70b79e91635dff4b880f0975d86e779df7590）

此補驗以已 Push 的 Group A 最新成果為準，不覆蓋其他工作樹或原有提交。新增自訊息箭頭及 Coregion 自訊息接收端的繪製修正，並以原生 SVG 序列化測試。不修改共用凍結契約或 F/O 模組。

下表的「通過」指列出的自動化檢查或正式 Workspace 操作，並非老師的完整端到端驗收已全部完成。「部分」表示有生成／編輯／重開證據，但未涵蓋該列完整操作組合。「PA 再生」特指重新呼叫 prettyToRaw（必要時使用已編輯的 context），不把 Auto Layout 或 JSON 重開算成 PA/IUT 回寫再生。

|列|功能|生成／SVG|編輯及保存重開|PA 再生|測試證據及未驗條件|
|---|---|---|---|---|---|
|1|Participant lifeline|通過|通過|部分|GA：新增、改名、重排、刪除；新 PA 保留原參與者 ID，完整結構回寫待驗|
|2|Actor / boundary / control / entity / database|通過|通過|通過|GA：五角色投影、SVG role、個別角色修改及重開／再生|
|3|object : Type|通過|通過|通過|OT、BW：結構 ID、型別名、CRUD、重開與新 PA；正式 Structure Library 聯驗待驗|
|4|Synchronous call|通過|部分|部分|GA、BASE：實心箭頭；兩端、操作編輯的完整新 PA 待驗|
|5|Asynchronous call|通過|通過|通過|AK、BW：operationRefId、arguments，與 signal 同外觀而異語意|
|6|Asynchronous signal|通過|通過|通過|AK、BW：signalRefId、payload，獨立類別|
|7|Reply / return|通過|通過|通過|RU、GA：虛線、特定 call 使用 ID、回傳值與綁定；真實 IUT 欄位待聯驗|
|8|Self-message|通過|通過|部分|GA：同端點 sync／async／signal／reply，開放箭頭及虛線；跨 IUT 再生待驗|
|9|Create / destroy|通過|部分|部分|GA、BASE：生命線新起點與 X 終點、移動後匯出；全部生命週期編輯待驗|
|10|Found / lost|通過|部分|部分|GA、BASE：缺省端、實心圓、不額外建立生命線；直接建立及跨再生待驗|
|11|alt|通過|通過|待驗|AP、EC：三 guard、獨立訊息條件、空 guard；正式 PA 回寫待驗|
|12|opt|通過|部分|待驗|GA：原生範例、guard 編輯與重開；延續分支及新 PA 回寫待驗|
|13|par|通過|部分|部分|GA、AP、EC：獨立分支、巢狀成員；編輯後 PA 待驗|
|14|loop|通過|部分|待驗|GA、EC：guard、框、重開；內容更新及 PA 回寫待驗|
|15|Loop bounds|通過|通過|待驗|EC：min、max、僅 max、省略及無效值；PA 回寫待驗|
|16|break|通過|部分|待驗|GA：guard、框位移、保持成員及重開|
|17|critical|通過|部分|待驗|GA：operator、成員保持及重開；涵蓋生命線重新計算待驗|
|18|strict|通過|部分|部分|AP、GA：三種拼法、複合運算元、重複使用；ref 混合內容及 IUT 待 F2 聯驗|
|19|seq|通過|部分|部分|AP、GA：複合弱序由 SD 生成入口的官方 parser fallback 支援；共用文法整合及編輯回寫待驗|
|20|neg / assert|通過|部分|待驗|GA：各自運算子、assert guard、成員保持及重開|
|21|ignore / consider|通過|部分|待驗|GA、EC：編輯清單、不在內容內的 library ID；新 PA 回寫待驗|
|22|Guards / dividers / nesting|通過|部分|待驗|AP、EC：guard／分隔／巢狀／純 ref 成員，空分支與跨組 F2 ordered contents 聯驗待驗|
|23|Coregion|通過|通過|通過|CR、GA、BW：同線兩端、新增修改刪除、重開及新 PA；自訊息 receive 幾何修正；F3 事件鍵與 par 語意來源待聯驗|

證據索引（自專案根目錄）：

- GA: `tests/sequence/groupAAcceptance.test.js`（新增 14 項）
- OT: `tests/sequence/objectType.test.js`
- AK: `tests/sequence/asyncKinds.test.js`
- RU: `tests/sequence/replyUsage.test.js`
- CR: `tests/sequence/coregion.test.js`
- AP: `tests/sequence/afoProcess.test.js`
- EC: `tests/sequence/afoExistingContract.test.js`
- BASE: `tests/afo/integration/baseline.test.js`
- BW: `tests/browser/afo-a.cjs`（正式 Sequence Workspace，從 Pretty JSON 匯入，屬性、Coregion、重開、Auto Layout、SVG 實際下載；無 pageerror）

### 重現命令

```sh
npm test -- tests/sequence/groupAAcceptance.test.js --maxWorkers=2
python scripts/run_checks.py
# playwright-core 須已安裝於 NODE_PATH，Chromium 路徑可自行指定；
# Windows 預設使用已安裝的 Edge。
AFO_BROWSER_EXECUTABLE=/path/to/chromium AFO_BROWSER_ARTIFACT_PREFIX=/tmp/group-a node tests/browser/afo-a.cjs
```

### 整合前判定

Group A 已有可重現的獨立模組、正式工作區瀏覽器驗證，以及 23 列逐項追蹤。仍非 23 列完整驗收 PASS。合組時必須對接 F2 的有序 contents / interactionOrder 和 F3 的穩定事件端點，避免從位置型 occN 推測 IUT 身分。不要以整合前的單組報告宣稱六個正式案例已全部完成；尤其 Case 6 與 Inline SD 主機須在跨組整合環境驗收。保留 A 組原提交、O2 與其他成員分支不變。

補驗實際結果：Node 24.24.0、Python 3.12.16、Chromium 158.0.8127.0（Linux）。`python scripts/run_checks.py` 通過，89 檔 922/922、TypeScript 與 Build 通過；保留既有 Vite chunk 警告。BW 真實 Chromium 通過 Case 5、Coregion、Save／Reopen、Auto Layout、SVG 匯出及頁面錯誤檢查，測試輸出另存至暫存區，沒有覆寫原有證據。
