# 5.6 弱序與 12/26 Finding 4

本功能的範圍是 Assignment 4 的 AD 生成。老師第 5.6 列要求採用 supplied dependencies，保留運算子和運算元邊界，不加不必要的全域屏障。12/26 特別指出 Assignment 2 轉換的排除條款不能用來排除 Assignment 4。動作粒度的依賴需由資料提供者或使用者確認。這裡沒有推演執行期事件。

## 從空白專案試用

1. 開 Activity Diagram → 程序代數，或 Process Inspector → Target AD。以不帶先前範例的選項或綁定的程序開始，輸入下表一式。若有來源專案，先選對應程序。
2. 選「設定 seq 弱序」。逐一核對使用位置、互動代號與實際 participant ID。每格為該次動作的參與者清單，逗號分隔。角色、簽章、operation 和顯示名稱本身無法證明完整參與關係。相同名稱不合併。
3. 選「確認動作相依」，再按產生或 Generate preview。此確認代表同一參與者在有序兩側須完成前一個完整動作。若手上只有 send／receive 的局部順序，不能作此確認。沒有證據時應保留診斷。
4. 儲存專案，重開，選 Smart、Structured 逐一 Fresh，匯出 SVG。改動程序或 IUT 後須重新核對。直接按生成且沒有有效表格時，兩條教師輸入都會停在 AD seq needs occurrence dependencies。這是有條件支援，沒有宣稱只憑字串即可還原依賴。

測試輸入 | 按出現次序分格，斜線分隔 | 應有且實測的全部動作可達對，從 0 起算
--- | --- | ---
i1 seq i2 | p／p | 0→1
i1 seq (i2 par i3) | p,q／p／r | 0→1，i3 與另兩者獨立
(i1 par i2) seq i3 | p／r／p | 0→2
(i1 par i2) seq (i3 par i4) | p／r／p／r | 0→2、1→3
i1 seq i2 seq i3 | p／r／p | 0→2
i1 seq (i2 seq i3) | p／p／p | 0→1、1→2、0→2
(i1 seq i2) par i3 | p／p／p | 0→1
i1 seq i1 | A／B | 無，兩個不同位置

字母為測試資料。Chrome 兩入口逐式比對所有可達對，Native 儲存重開，兩個視窗各跑雙 Fresh 和 SVG。Common 輸出另在 phase71.test.js 序列化還原。Inspector 的彈出頁未獨立當作第二個完整專案重開。證據在 candidate/weak-ready.log、candidate/weak-ready/seq-* 與 tests/browser/activity-phase71.cjs。測試器以 GUI 載入受控 context，操作依賴無須手寫 JSON。

## 路徑與失敗界線

- processDocument.ts 解析 AST，processCompatibility.ts 保持原本 SD-only 的 seq 表格。ProcessInspector 與 ActivityWorkspace 皆使用 WeakOrderEditor。AD 專用 activityCheck 只處理有效語法且具表格的 seq 診斷，其他錯誤照常保留。共用 checkProcessDocument(source, 'AD') 對上述各式仍為 false。一般跨圖轉換未放寬。
- weakPlan.ts 依樹的 children 與 operator.span 解出逐次使用位置，保留 strict、par、seq 和群組。指定 processId 時，在相同 expression 以 processId、token、start、end 對 IUT。缺失、重複或過期均報錯。已知 caller／callee 或 from／to 可預填，不能移除已記錄端點。使用者補入的 ID 為外部聲明，不宣稱已向任意參與者登錄庫查證。
- semanticIntegration.ts 接受可用的普通或 operationCall 動作，bindLibrary 接回 usage、site、條件及操作。weakSequence.ts 依巢狀運算元建立可允許的方向，strict 依明示嚴格次序，par 不加跨臂邊。weak 只接受允許的有序對、共同參與者與完整的傳遞可達性。反向、重複、迴圈、額外限制或缺失都拒絕。只在需要扇出或匯入的地方建立 fork／join，各終端獨立。a0 等是投影內部節點 ID，不能充作外部 IUT ID。
- 原式與逐次表保存在 meta.source，模型在 activityData.graph。重新解析原式比對 AST、operand spans、使用序號與依賴。verifyWeak 會再次檢查 action 與路徑。semanticPersistence → freshData → UML bridge → SVG。這不是將文字貼到一般有向圖上。
- candidate/fields 的 seq-iut 將正式 LibraryExample 的 P2 改為 i1 seq i2 seq i1，同步修正兩段偏移。逐一保留 U1/S1、U2/S2、U1/S3，I1／OP1 與 left、right、left，只有 0→2。這是明示的受控資料。candidate/handlers 的 seq-ids 以同名 Same、同動作 Read 但不同 Desk／Office 證實互不排序。缺單一 siteId、participants 的負例見 fields.log。
- 原生檢查可讀取含 ref、alt、loop 的相應語法。i1 seq (ref Prepare) 使用 Prepare → Inner → i2 . C，另測 i1 seq (i2 alt[x,y] i3)、i1 seq (loop(2,4)[ok]: i2 . C)。GUI 均拒絕並保存原圖，因現有 adapter 未表示展開後的呼叫路徑、互斥選擇與每次迭代。這三例是界線測試。不能把靜態的單次依賴套用為所有路徑或所有迭代，也不能歸咎於共用 parser。
