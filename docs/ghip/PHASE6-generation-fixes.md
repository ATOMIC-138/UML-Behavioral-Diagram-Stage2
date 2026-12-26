# Phase 6B、6D、6E　生成與整合修正

## 路徑與責任

上游 `processLanguage.ts`、`processDocument.ts` 已能檢查評審矩陣，`convertDiagram.ts` 也已有 revised behavior 支援。舊 ZIP 的二次分析失敗不能直接推論成目前 main 的根因。這次可重現的是共用轉出圖形文件和原生投影分流。Inspector 先試原生再捕捉例外另行轉出，導致同一個相容輸入可能打開缺少語意記錄的圖。

- `6f6f35b` 將一般 AD preview 的相容檢查結果交給 `generateActivityProjection`，由 `saveActivity` 產出 v2 和相應記錄。保留 common guard 與原生括號標籤。Inspector 等候引擎後只走這條 API。Node 以 package imports 載入相同 PrettyAD 模組與 layout core，無需 DOM、已開啟的 editor 或檔案。瀏覽器仍按需載入。
- 沿用既有 AST、方程式位置和 Group R 相容性。原生前綴語法與 revised chain 由既有適配器處理，未另寫文法。具額外資料的 named preview 使用 readRevisedBehavior 和 flowDocument，沒有回呼共用 generator。保留 source.ts、workflow.ts 的 analyzeSource / convertSource、expandRecordedReferences 與歷史轉圖用途。SD、SMD 及 authoredPaths 另走既有契約。
- `c43ad6c`、`1e4690a` 讓空白編輯器和只有 context.library 的 API 依需要解析未定義名稱。已知 owner 使用作用域和記錄的 site，無 owner 只選唯一無作用域定義。明示 context 定義優先。缺漏、重名、循環與不符的 site 都有拒絕測試。歷史樣本的外部符號需顯式宣告，未放寬共用檢查。

## 五項關鍵驗收

|輸入簡稱|舊 ZIP → main|此次結果|
|---|---|---|
|三路 alt|拋錯 → 已有三 guard，缺共用再生記錄|decision 正好三條出邊，依序 g1→i1、g2→i2、g3→i3，各一次並匯入同一 merge。測具名、四路、巢狀及修改後重建|
|loop|拋錯 → 有迴圈圖|實際回邊與 else 出口、2..4、ok、i1、C。另驗 0..1、1..1、2..8 以及後繼 i2。edge-constraint 編輯 1..3 為 5..8，拒絕不合法上限|
|parallel|拋錯 → 有圖，原生強制 Pin|建立真實區域，僅有模式時標記 unbound，沒有假造集合。可改 iterative、stream、parallel 或主動建立一對集合。有明示綁定時仍驗具型別 Pin、集合與元素|
|interrupt|拋錯 → 有圖，原生 legacy|保護 i1，i2 觸發，起始 handler 指向 i3。重新指定既有 crossing，保留觸發節點和來源邊 ID。僅選中出口含閃電|
|ref Prepare|拋錯 → 有 call|在同組方程、context 及共用庫由空白生成。保留 call、targetProcessId、可用的 referenceId、每次呼叫的引數與結果 Pin。修改後重開並從兩個位置查看同一個新定義|

另將二路 alt 降至既有 branch graph，命名 Check 區域保留結構與成員。詳見 [52 項測試](../../tests/activity/phase6.test.js)。

## 進階編輯與開機

`1e4690a` 讓帶有名稱、限制或 guard 的直接物件流保留在 data graph。handler 改綁以原始邊 ID 作 options.interruptExits 的鍵，驗證同一區域向外、普通控制邊、不可重複佔用。`0f1b90b` 在本機或 data 模型的普通動作提供特殊動作面板，使用既有 typed Pin 和互動 ID，沿用 validateSpecial。共享庫管理的動作仍由其定義控制。無集合的 expansion 可由使用者明確建立成對邊界節點，之後沿用原集合編輯器。

`dd90074` 解決載入程式與實例掛載的時間差。Smart Open 先等 ActivityWorkspace.whenReady，在後續開檔取代前一請求時放棄舊結果。載入失敗顯示原因，可 Retry Activity 再開原檔。沒有靠延遲猜測就緒。`7d10082` 修正獨立 iframe 測試遺漏的主程式依賴，階層測試採樣實際縮放後框線，仍檢查命中與真實操作。
