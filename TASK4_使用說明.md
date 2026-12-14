# Q 組 Task 4 交付候選版

## 本次做了什麼

依 12/14 作業 Task 4，新增一套共用互動資料定義與編輯介面，接入原有 State Machine、Sequence、Activity 三種圖。不重寫解析器、轉換器、排版、IBD 或其他組的工作。L 組的確認與最新遠端整合仍待完成。

## 獨立執行

解壓縮完整 ZIP 到新的資料夾，開啟 VS Code 終端機：

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
node --test scripts/task4-smoke.mjs
npm.cmd run dev
```

瀏覽終端機顯示的網址。完整專案測試與建置須在具有 npm 套件的環境執行，勿將原始版本的 221 項測試結果當成新版結果。

## Demo

1. State Machine：點選轉移箭頭，右側展開 Shared interaction / 共用互動。輸入名稱 `authorize`、操作 `check`、其他欄位按需要填寫，按 Create & link。
2. Sequence：雙擊訊息，展開相同區塊，選剛才的定義，按 Link selected，再按 Update Message 儲存該訊息的連結。
3. Activity：選動作節點，右側展開相同區塊並 Link selected。
4. 在 Activity 共用欄位修改 Operation 為 `recheck`，按 Update shared definition。回到另外兩圖，按 Reload definition 或重新選取元件，檢查三個元素連到同一 ID、同一筆定義。
5. 用原有 Save JSON 儲存三張圖，另用 Export catalog JSON 儲存共同定義。重新開啟圖檔並確認引用與手動座標仍在。跨電腦需先 Import catalog JSON，不能只傳單張圖檔。
6. 原有標籤、觸發條件及訊息方向不會自動被共用資料覆蓋；Copy shared name to native label 是可選的明確操作。SD 的連結要按 Update Message / Add Message 才會寫入圖檔。共同定義本身的 Create/Update 是立即儲存，不受 SD Cancel 或圖形 undo 控制。

## 整合到共同 Repository（建議使用 patch）

先保存自己的 IBD 或其他未提交工作，確認 `git status` 乾淨，並與 L 組確認分支與提交權限。不要直接覆蓋 main，也不要強制合併。

```powershell
cd "$HOME\UML-Behavioral-Diagram-Stage2"
git status
git fetch origin
git switch -c feature/task4-lq origin/main
git apply --check "$HOME\Downloads\Task4-LQ.patch"
```

只有 check 成功，才執行：

```powershell
git apply "$HOME\Downloads\Task4-LQ.patch"
npm.cmd ci
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
node --test scripts/task4-smoke.mjs
git status
```

如果 patch 不適用，表示基底可能有差異；先保留檔案，與 L 組和相關任務組協調衝突。驗收後再依共同 GitHub 流程 commit、push、PR。作業說明未指定 ZIP 或 PR 的繳交格式，須遵照老師或共同專案管理者的最新規則。

詳細設計、真實測試紀錄及限制請看 `TASK4_REPORT.md`。
