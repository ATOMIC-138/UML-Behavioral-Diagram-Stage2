# 整合指南

`main`、`task3/integration` 和九人分支都已包含共同 Base 與 F1。各分支可以直接使用 `hierarchyQuery.build(snapshot)`，並以新的 snapshot 重建修改後的索引。呼叫範例見 [開發指南](DEVELOPMENT-GUIDE.md) 和 [F1 實作](F1-IMPLEMENTATION.md)。

## 同步最新 main

先 fetch，查看分支相對於 `main` 的提交數。以下以 A1 為例，將 `a1` 換成自己的代號。

```bash
git fetch origin
git switch task3/a1
git merge origin/task3/a1
git rev-list --left-right --count origin/main...HEAD
```

第一欄是只有 `main` 擁有的提交數，第二欄是只有目前分支擁有的提交數。

- 第一欄為 0 時，目前分支已包含 `main`。
- 第一欄大於 0 且第二欄為 0 時，執行 `git merge --ff-only origin/main`。
- 兩欄都大於 0 時，執行 `git merge origin/main`，保留組員提交。處理衝突後完成合併，再跑檢查並正常推送。

同步 `task3/integration` 時用同樣流程，將範例中的個人分支換成 `task3/integration`。

## 合入共同整合分支

組員可直接推送個人分支與 `task3/integration`。以下指令從已完成工作的個人分支開始。若尚未在本機建立整合分支，使用 `git switch --track origin/task3/integration`。

```bash
npm run typecheck && npm test && npm run build && git push origin task3/a1
```

個人分支推送成功後，在整合分支執行。

```bash
git fetch origin
git switch task3/integration && git merge origin/task3/integration && git merge origin/task3/a1
npm run typecheck && npm test && npm run build && git push origin task3/integration
```

推送遇遠端有新提交時，先 fetch、merge、處理衝突並重跑檢查。接續整合 A1 標準化、I1/I2 結構、A2/F2 語意交易，以及 A3/F3/I3 顯示與橋接。合併前確認受影響的三圖與 BDD、Smart Open、JSON、Auto Layout、Undo/Redo、PA 或轉換功能，並保留瀏覽器驗收結果。
