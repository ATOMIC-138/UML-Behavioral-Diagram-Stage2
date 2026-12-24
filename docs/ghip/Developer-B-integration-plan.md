# Developer B 整合計畫

2026-12-24，唯讀核對 zty0508/UML-Behavioral-Diagram-Stage2。共享 ghip/complete-activity-diagram 的遠端為 a18eff7，矩陣逐列計數 29 VERIFIED、29 PARTIAL、10 MISSING。此頁不更新共享文件。以 git fetch origin、git worktree list、git log、git branch -r --merged、git merge-base、git diff --name-only 與 git merge-tree --write-tree --name-only 比對已發布提交。模擬未移動分支、索引或工作樹。

## 已發布分支與重複整合

以下名稱皆在 origin/ghip 下。

| 分支 | 提交 | 祖先關係與處置 |
|---|---|---|
| streaming-and-flow-rates | 770e54b | 9.9–9.11 已是共享祖先 |
| expansion-node-integration | d543636 | 7.5 已是共享祖先，與上一列從 7b93cb1 分出，彼此不包含 |
| explicit-fork-targets | 469ba80 | 5.10 是下列三支祖先 |
| parallel-branches | b5c622f | 5.9 包含 5.10 |
| combined-join-fork | 3e114bc | 5.13 包含前兩項 |
| decision-retargeting | 6c9a4a6 | 5.4、5.7 包含上述三支，五項均未進共享，只需取最新一支 |
| complete-activity-diagram | a18eff7 | 已有 B 第一批及 C 的 4.4–4.7，含 4.5 Accept Event |

本機 strict-sequence 以 6c9a4a6 為基底，5.5、5.14 仍未提交。發布後重新檢查祖先關係，再決定是否以其取代 decision-retargeting。不能拿這次模擬預測未提交差異的精確衝突。

C 的 c-selection-behavior（f27afe3，9.5）直接基於共享。c-complete-julie-work（8f0a8a6）已包含 object-store-verification（a71a156），交接列 6.4、6.5、6.7、6.8、6.14、9.4、9.12 分支驗收通過。6.8 的 v1 宣告仍待外部確認。兩組新交付未在共享，勿重複整合 a71a156。

## 實測衝突

下表以固定提交獨立兩兩模擬，除共享對 9.5 外共同祖先均為 7b93cb1。返回碼 1 為文字衝突，0 為未報文字衝突。

| 比對 | 結果 |
|---|---|
| a18eff7 × f27afe3 | 0，共同祖先 a18eff7 |
| 770e54b × d543636 | 0，已整合 |
| a18eff7 或 f27afe3 × 6c9a4a6 | 1，public/activity-lib/editor.js、model.js |
| 6c9a4a6 × 8f0a8a6 | 1，editor.js、src/activity/semanticBranches.ts |
| 770e54b × 8f0a8a6 | 1，pad/renderer.js、uml-bridge.js、semanticData.ts、semanticDocument.ts、semanticEditing.ts、semanticIntegration.ts、semanticPersistence.ts |
| a18eff7 或 f27afe3 × 8f0a8a6 | 1，上列七檔另加 editor.js、loadActivityEngine.ts、ActivityWorkspace.tsx、GHIP-requirement-matrix.md、remaining-work-plan.md |

## 建議順序與驗收

1. 由整合負責人在獨立整合工作樹固定共享版本，先驗 C 的 9.5。檢查 4.4–4.7 的動作 Pin、選擇行為參照、物件流與 7.5 邊界綁定。尤其要保留同名物件與動作的 ID。不要重複套用第一批 B 或 C。
2. 再處理 8f0a8a6。逐欄保留 Rate、Weight、Probability、Guard、Constraint、選擇行為與註解。驗證清除單一欄位、0/1 機率、短邊避讓、重開與 Smart/Structured。6.8 宣告 ID 與串流方向需由契約擁有人確認，9.9 及缺集合、元素型別 ID 的 7.5 維持 PARTIAL。共享文件由整合人員統一管理。
3. 最後取 B 最新已核准的控制流程分支。保留 Julie 機率範圍驗證，測試 Decision、空分支及 Fork 目標交換時所有標註跟隨 Flow ID；Join/Fork 合併前檢查隱藏橋接線上的權重、機率和註解。即使自動整合成功也要測試 Inspector 的事件順序、模型序列化白名單及 Fresh 中的欄位保存。5.5、5.14 發布後另驗來源操作數、迴圈界限與舊檔。
4. 每步重新做 merge-tree 預演。最終跑 scripts/run_checks.py、A–E、30×2 Chrome、B 專用案例、C 的選擇行為及 Julie 七項專用驗收。測試非法交易後的歷史、Named Views、JSON、跨工作階段重開、無座標重建和 SVG，再由整合人更新共享統計。
