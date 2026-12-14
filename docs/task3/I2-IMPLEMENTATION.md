# I2 階層結構與子活動驗證

基底為 task3/i2 的 5178f23。共用入口在 src/shared/hierarchy/validation/structure.ts，AD 規則在 adapters/activity/rules.ts。

## 比較與選擇

|實作|強項與限制|決策|
|---|---|---|
|SMD src/model/regionValidation.ts|以索引處理 parent 與範圍，選取不可切割既有區塊。正交區域和 transition 規則不適用於所有圖。|使用 F1 的 hierarchyQuery.build 檢查 ID、引用、成員重複與循環，保留 SMD 語意給 F2。|
|AD public/activity-lib/hierarchy.js|原 validateDocument 為每層建立祖先集合並成對比對。須允許父子同集合，禁止不相關階層共用成員。|移除原文件驗證的父鏈與兩兩比對。檢查原生 memberNodes 包含子層後才轉為直接成員。分開處理合法草稿和已提交文件。|
|SD src/sequence/layout/nesting.js|明確 parentId 優先；相同訊息集合不等於相同父層。舊資料允許用嚴格包含推導。|尊重標準化後的父層。共用驗證不從集合猜測 parent，不套用 AD 的單一入口。|

## 呼叫與交接

- structure.validate(candidate, policy) 回傳 Result<void>。allow 仍檢查 ID、引用和循環。disjoint 使用同父層各子樹的遞迴成員索引，所有不同分支的重疊都會出現在某對兄弟子樹。forbid-partial-overlap 只拒絕有交集且兩邊各有獨有成員的情況，需比較不同集合，適用於允許完整包含的圖。
- createStructure({ diagnostics }) 接受 A2 實作。尚未接入正式 A2 時使用符合 DiagnosticsApi 的暫用建構器。F2 應先驗結構，再呼叫 createActivityRules(check, diagnostics).validate(original, base, candidate)。check 使用原 AD 的 validateSemantics，入口來自候選 metadata.entryNode，修改入口時需同步更新。
- AD editor.js 的 commit、匯入檢查仍經 hierarchy.js 的 validateDocument。檢查失敗沿用原 rollback 和提示。保留候選色、Accept、Reject、PA 失效標記及控制流和物件流的區分。validateSemantics 同時供草稿和文件使用，沿用 walk、parallelGroups、splitParallelGroup。
- 目前分支尚未包含 I1 轉換器。validateNative 在送交 F1 前暫時把原生遞迴成員投影為直接成員。整合後請與 I1/A1 合併此投影，保留轉換前的重複 ID、父子包含及失效資料檢查。I3 正式 bridge 可接手 loadActivityEngine.ts 的 AFIValidateActivity 注入。測試使用相同 TS 函式。
- 本次未改 SMD 或 SD 編輯器。其正式驗證入口由 F2、A2 接入；三圖 fixture 已測試共用 API。尚未驗收共同交易、其他未合併分支與三圖全量手動操作。

## 驗證

基底 npm test 540 項。新增 tests/shared/hierarchy/i2.test.ts 共 11 項，合計 551 項通過。npm run typecheck 及 npm run build 成功，Vite 提示部分區塊超過 500 kB。正式版 preview 執行 scripts/e2e_activity_hierarchy.py 通過 23/23。以 task3/i1 的 2f9c102 在獨立工作樹試套 I2 修改，無衝突，typecheck 和 563 項測試通過。未推送或修改遠端分支。
