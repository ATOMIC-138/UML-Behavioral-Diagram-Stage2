# 責任歸屬與對照實驗

## 證據邊界

A 是 [ATOMIC-138 官方基準](https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2/tree/8d9ebb0f20420c80565fbcbbad04d09d2825449f)，main，8d9ebb0f20420c80565fbcbbad04d09d2825449f，獨立 detached worktree。B 是 zty0508/UML-Behavioral-Diagram-Stage2 的本機 ghip/phase7-requirement-completion，產品 4e1a7e28011d695da106a4f38bfcd8341483fd13，瀏覽器測試至 5dfc3c5402afa8ba8346f3ec965644e346a89ea9。尚無公開永久連結。C 指受控正例，D 是單欄刪除，E 只在需要改共用介面時才做。以下未認定任何其他組有已證實的缺陷。

### 5.6　SHARED_COMPATIBILITY_BLOCKER 僅指原版入口，GHIP_IMPLEMENTATION_GAP 已有條件解決

1. A 在空白 Chrome 開 AD，以原生表單和 Inspector Target AD 檢查 i1 seq i2、i1 seq (i2 par i3)。預期依供給的依賴生成。只輸入文字時語法合法，官方 Inspector 報「Valid process algebra. The selected diagram cannot display this expression.」原生同在第 1 行第 4 欄報「Conversion to a Activity Diagram is not implemented」。見 official-gui.log。原版不會進入依賴檢查，不能從此推斷提供足量資料的其他圖種也會失敗。
2. 路徑為 [Inspector L106](https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2/blob/8d9ebb0f20420c80565fbcbbad04d09d2825449f/src/ui/ProcessInspector.tsx#L106) → [processDocument L71、99](https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2/blob/8d9ebb0f20420c80565fbcbbad04d09d2825449f/src/conversion/processDocument.ts#L71) → [compatibility L37、83](https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2/blob/8d9ebb0f20420c80565fbcbbad04d09d2825449f/src/conversion/processCompatibility.ts#L37) → [AD L377](https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2/blob/8d9ebb0f20420c80565fbcbbad04d09d2825449f/src/activity/semanticIntegration.ts#L377)。seq 僅列 SD，PROCESS_UNSUPPORTED 在 AD 前。這符合[既有 conversion 文件 L33](https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2/blob/8d9ebb0f20420c80565fbcbbad04d09d2825449f/docs/process-language-compatibility.md#L33)。教師最新 AD 要求另有適用範圍。
3. B 以同式先直接生成，顯示依賴診斷。按[弱序操作](PHASE71-WEAK-SEQUENCE.md)確認參與者後重試，兩入口均生成。src/activity/weakPlan.ts L10、L74，weakSequence.ts L15、L114、L130，semanticIntegration.ts 的 weakSequence 分支與 libraryBindings.ts L8、137。只在 AD 有正式確認的資料時處理 seq。R 組無須先變更既有 conversion。
4. C 按 tests/browser/activity-phase71.cjs 的 shared 案例，把範例 P2 改成 i1 seq i2 seq i1，保留 OP1、I1、U1、U2、S1–S3，位置 [0,2)、[7,9)、[14,16)。以 left／right／left 確認動作。實測只有 0→2。D 各由完整 C 複製，分別移除 weakSequence.sites[1].siteId 及 participants。前者顯示「Participant or IUT binding changed」，後者「Missing participant or mismatched occurrence」，匯出圖除時間戳完全相同。C 與 D 的被刪欄位是本地 adapter 契約，不能反推共享資料提供者有錯。另測單獨清空 dependencies 及反向、重複、跨獨立臂的錯誤表。對照見 candidate/fields.log、phase71.test.js、phase7.test.js。
5. E 沒有需要帶入正式產品的共用變更。ZIP 的 try3 只放寬相容性仍得到 Weak sequencing 'seq' is not part of activity diagrams，不能修復下游生成。沒有套用該補丁。若希望其他工具也能表達 AD 專屬能力，再和 R 組共同約定 capability。缺少 sender 與 receiver 分離事件、互斥分支及動態迭代的正式映射屬 SPECIFICATION_AMBIGUITY。GHIP 未實作其組合屬 GHIP_IMPLEMENTATION_GAP。尚無 Group C 違反必填契約的證據。

### 5.9　UPSTREAM_EXISTING_DEFECT → RESOLVED（本機）

A 輸入 i1 par i2、i1 par i2 par i3、i1 par (i2 par i3)，不需要其他類別的補充欄位。原生會回退並在 par 附近報 Expected '.' or 'strict' after the interaction。Inspector Check 可接受，不能由 Check 推得預覽已成功。獨立 ZIP 的 redlog 含 native／common 的 6 個呼叫失敗。[原始 adapter](https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2/blob/8d9ebb0f20420c80565fbcbbad04d09d2825449f/src/activity/processAlgebra.ts#L74) 建 par 樹時沒有標記 supportedChain。B 用同樣三式，確認各組大小 [2]、[3]、[2,2]、fork／join 及 action multiset。最小修正為本機 processAlgebra.ts L111–112 的旗標。此問題不依賴 IUT，沒有可刪除的必要外部欄位，D 採原版缺旗標對照，不歸因於外組。完整 ZIP 核對見回歸報告。

## 原十項複核

phase7Cases.cjs 內 A/B/C 是舊測試的局部名稱，表示本地、共享或衍生、單欄刪除，與本頁版本 A–E 分開。比較輸入取該檔末尾 add 呼叫。phase7Comparison.test.js 和 compare7.log 比對重建、錯誤與畫面。

列 | 單欄移除 | 實際結果與責任判斷
--- | --- | ---
4.2 | iCall.reference | 回退為 iCall。未證明共享庫自帶 Pack，INSUFFICIENT_EVIDENCE
4.8 | interactions[0].signature | 保留 OP1 但無完整簽章。允許缺值，無他組缺陷證據
7.3 | clauses[0].decider | 拒絕缺 Boolean test 的 clause，GHIP 驗證
7.5 | items.elementTypeId | 拒絕不完整 collection reference，GHIP 驗證
8.2、8.5 | library.interactions[0].id | 不完整記錄安全拒絕。完整 I1 及本地事件可用
8.3 | interruptBindings[0].triggerUsageId | 拒絕遺失的使用位置。完整資料 e2 S1→S2 成功
8.4 | regionConditions.iCancel | 無法解析該受控條件時拒絕。完整資料 C1→C2 可用
8.6 | library.structure[1].id | 記錄缺 ID 拒絕。B2→B1、Pin、合法目標可用
9.3 | iBuild.receiverTypeId | 拒絕無型別目標，原始 P2 僅供 operation 對照，createObject 為衍生資料

## 可直接轉交的草稿，未傳送

**R 組**　12/26 要求 AD 接受有依賴的 seq。我們保留原有 conversion 規則，AD 自行驗證表格。請協助確認未來共用 Check 如何區分 AD generation 與 Assignment 2 conversion，並一起確認巢狀 ref、alt、loop 的支援界線。

**C 組**　我們已用 P2 的 U1/S1、U2/S2、U1/S3 保存 I1、OP1 及角色。若正式專案有逐事件 send／receive、呼叫路徑或邊遍歷觸發的對照資料，請提供一份最小樣本及對應欄位，方便驗證更細的相依。現有結果未顯示 C 組契約錯誤。

**官方整合負責人**　#48 已合併。本機補件處理 5.9、需確認資料的 5.6、處理器編輯和 Finding 5。請以最新 main 查核 AD 入口及 SD／SMD 回歸，保留 conversion 能力邊界。建議另審來源改寫的限制，勿套用 diagnostic-only.patch。
