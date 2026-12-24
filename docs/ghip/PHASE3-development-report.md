# Phase 3 開發紀錄

以老師 TaskActivityDiagram--GHIP.docx 第 4–10 節為驗收依據。在 GHIP-Expansion 同一隔離工作樹依序切換五個累積分支，未變更共用進度表、main、Git 帳戶或 URL。開始時 fetch、遠端與工作樹均指向 5e80d62aa4d9ab1185dc492e452593062b03ef1c，實跑基準 128 檔 1598 項。未找到適用的 AGENTS.md。

## 3A · 動作與邊

兩個來源都從 a18eff7 分出，與基準比較各只差一筆獨有提交。依序執行無自動提交的 cherry-pick，整合 6cd37b733b6970965aeebb82ae31abd082fa19ca 與 06fac6c41b98a20657dcf5c27b0347e599b31a29。手動保留雙方的語意匯入、允許欄位、branchGroups、Selection、Transformation、控制項和 Chrome 分流。semanticData 在此步未衝突。

共享互動定義和 usage-local arguments、returnValue 分開。由單一入邊解出 guard。保留 loopSpec 舊標籤和獨立的 loopBounds，套用一般 constraint 後仍能單獨改上下限。混合測試用真正的 edge-text 交易保存限制，防止只改畫面造成誤判。模型的 guard 去除方括號，圖面再補上。

## 3B · 保護與例外

semanticEditing 的 unbind-interrupt 只退役綁定，原本兩條控制流及節點都留下。受保護範圍依成員重新計算，邊距有獨立保存欄位。原生 handler 投影可使用空的 options.regionConditions，允許沒有廣域觸發的事件與 catch。event 按既有邊 ID 覆寫，原生 accept、出口、範圍及外部處理節點重建時各一次。3E 加入同一保護範圍內的處理器重新配對，型別跟隨 catch，輸入 Pin 跟隨處理器。拒絕重複目標、錯誤範圍及未知引用。

## 3C · 入口、動作、決策

一般 structured 不必然是活動。具 entry 的子活動在 bindData 中產生穩定初始節點與控制流，已有入口沿用。semanticRoles 驗證每個範圍、決策的額外物件流及專用動作目標和 Pin。決策主控制入邊與額外輸入分開。畫面可透過 Inspector 改接、解除及復原角色。共享文法目前只向 SD 開放 seq。

## 3D · 目標與容器

直接保留原生 ref。context.definitions 若提供 AD 來源，可在選單改派並在對話框預覽目標流程。操作與行為使用不同的 invocation.kind，編輯 arguments 時輸入 JSON 字串陣列。節點的 interaction 維持定義身分。data 路徑修改單次標籤改用 updateNodeOnly，避免共享來源遭改寫後驗證回退。

Conditional 和 Loop 的成員查找包含子容器。排版以子容器外框移動所有成員，修正對不存在的一般節點取 extentBox 的錯誤。Expansion 支援巢狀集合間同方向的過界連線，集合名稱和 ID 可獨立編輯。外層使用 AD 對照。這些案例未擴張 PA 文法。

## 3E · 混合圖

在 partitionSeed 上套用資料區域與 Pin，重用 editPartitions 重建 membership 和 exclusions。以實際出口 ID 設中斷。修正重建邊距遺失、巢狀 Expansion 的附件定位及同側多 Pin 重疊。密集物件流將四個以上標籤另排並加引線。Chrome 以真實命中測試找可點擊的路徑段，保留原本的拖曳、歷史與幾何比較。

參閱 [逐列稽核](PHASE3-requirement-audit.md)、[回歸報告](PHASE3-regression-report.md)、[交換限制](PHASE3-cross-team-dependencies.md) 及 [交接](HANDOFF-phase3-final.md)。
