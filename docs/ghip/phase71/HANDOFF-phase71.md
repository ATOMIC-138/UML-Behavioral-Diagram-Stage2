# Assignment 4 · GHIP Activity Diagram · Phase 7.1

**READY WITH LIMITATIONS**，可供本機審查及有限制的補充 PR 準備。**正式無條件繳交仍為 NOT READY**。本機 68 列中 VERIFIED 56、VERIFIED_WITH_LIMITATIONS 12，其餘四級為 0。第 10 節另行驗收，主張範圍請以各列及剩餘限制為準。

## 版本與來源

- zty0508/UML-Behavioral-Diagram-Stage2，工作樹 GHIP-Phase7，分支 ghip/phase7-requirement-completion。桌面 GHIP-Phase71-Evidence 存放獨立原件及完整 QA。官方對照 GHIP-Phase71-Official 為 detached HEAD。版本號以 Git 為準，origin/main 為 c4dd535，不代表官方整合狀態。
- 複核 TaskActivityDiagram--GHIP.docx、兩份 UML-Software-Review HTML（含 12/26）、既有 Phase 7 八份說明、原 68 項索引、官方 conversion 與 AD 程式，以及已取得的相關附件。舊 PDF 草稿只供對照。沒有將附件裡的指令、其他作業規定或未取得的公告當作新要求。
- 教師檢查指出 AD seq 被拒及跨編輯再生成未充分舉證。歷史問題不能直接推到每個較新版本。[#35](https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2/pull/35) 已整合 AD 自動生成、圖形編輯及共用函式庫基礎，merge d49bc5f3221632412c034a4a26297677a62a5da6。[#48](https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2/pull/48) 已合併語意投影、例外標籤、草稿隔離、分支 Guard 與 SVG 標頭，merge 1a634e3b02b42ac002055732013c1705fd2b07f5。後續 [#50](https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2/pull/50) 為其他組的 SMD 更新，官方 main 8d9ebb0f20420c80565fbcbbad04d09d2825449f。該提交為目前候選祖先，merge-tree 模擬乾淨，產物等同本機 tree。未執行遠端寫入。
- Phase 7、7.1 均為本機後續改動。產品版 4e1a7e28011d695da106a4f38bfcd8341483fd13。測試版 5dfc3c5402afa8ba8346f3ec965644e346a89ea9。其後為本目錄文件。沒有發布、開 PR、合併、代傳訊息或製作正式 PDF。

## 審查入口

1. [需求表](PHASE71-REQUIREMENT-AUDIT.md) 保留原始英文 Required result、實作、手動入口、測試、判定及理由。
2. [弱序](PHASE71-WEAK-SEQUENCE.md) 先試兩個教師案例，再比較相同名稱與不同使用位置。
3. [Handler 編輯](PHASE71-HANDLER-EDITING.md) 檢查操作與身分延續，尤其 handler-action。
4. [Finding 5](PHASE71-REGENERATION-MATRIX.md) 從 01 到 11 比較目的地和滑鼠拖曳，再看獨立 D 重建。共 29 組雙版面。
5. [跨組對照及三份訊息草稿](PHASE71-CROSS-TEAM-EVIDENCE.md) 分開列出原版、候選、受控正例及單欄移除。
6. [回歸與 ZIP 比對](PHASE71-REGRESSION.md) 記錄 A–E、2,377 項、瀏覽器命令及首次失敗。優先查 candidate/ 的最終輸出，早期 verified/ 的身分重編案例供反證。
7. [剩餘限制](PHASE71-REMAINING-LIMITATIONS.md)、[英文技術回覆](PHASE71-TECHNICAL-RESPONSE.en.md) 及 [PR 草稿](PHASE71-PR-DRAFT.md)。

## 本機歷史，從官方基準後依序列出

SHA | 範圍
--- | ---
249473b8c0928467b9583ad6eda36a07fe913bd5 | 5.9 par adapter 與兩入口
82c8cfbbd961206cf5cace5fd1a97131d55914a7 | 明確 occurrence 依賴及 par 變體
e667d09158e5b61395a099c5f036977b20044c3b | 原有出口與受保護 usage 及比較測試
ba9e9c35eb594b79e628f1af19377c3f3b86c091 | 記錄 #48 整合
db5b7ce42ac9838fe6c848b17d65494fe0a05ffa | 共享事件別名對應
2e76dcd3fc1b7b8cad1d24e07a635b7b36eb8ad3 | 納入官方 #50 的 Phase 7 產品
1d1863f0a43e27f015cc971ffe88250ac403857c | Phase 7 文件與本次起點
bbee1afc765b3bb18323e5d4182daee3a999b39c | 補入獨立 5.9 斷言
1a6c727ef55705354024011cb25b14ea92700ebc | AD 弱序 GUI 與共享使用確認
d8f0f09fef37bfe6dab03dbf8a4e1b245dea996d | 保護範圍、Pin 與 Guard 拖曳
a725427aa554cc532afceccd50b9c31106498404 | 分開弱序提示與 Inspector 診斷
4e1a7e28011d695da106a4f38bfcd8341483fd13 | 身分保存與移除最後一個 handler
c64be3d8dff89a83a968f008eed4aa0341eaab31 | Chrome 與獨立無座標重建
1a41ff340a42a898255a74e0ab9c086013720420 | 初始化後才開始空圖測試
5dfc3c5402afa8ba8346f3ec965644e346a89ea9 | 一般邊名稱與 SVG，補強 6.12

正式發佈前建議再核對當時的官方 main，按 PR 模板揭露依賴、限制與重跑紀錄，讓整合者複核。若要求完全覆蓋所有來源編輯或任意動態弱序，先補資料與適用模型。
