# 5E 本機合併演練

工作樹 C:/Users/ichit/Desktop/GHIP-Phase5-Rehearsal。detached HEAD，未推送。origin/main c4dd535f3022973e0b1056a28a6bf4e908298204 是 GHIP 與 ATOMIC-138/UML-Behavioral-Diagram-Stage2 main 6813f9f3bedee2b65034d8769270124ba0afefc4 的 merge-base。兩個 main 與上次相同。範例、src/shared/libraries、package.json、package-lock.json 沒有引入第二套版本。依賴透過指向 GHIP-Expansion/node_modules 的本機 junction 使用，勿遞迴刪除連結內容。

在上游 detached HEAD 執行 git merge --no-commit --no-ff 03b9a98449777a2328155b3636103f1121f5aeac。兩個實際衝突檔案如下。

1. src/App.tsx 的 migrateProcessRegistry import 與 prepareProject 回呼。演練保留上游遷移，保留 GHIP importGeneratedPreview。自動合併額外插入兩個 ProjectLibraryManager，已消除重複掛載。避免既有 SMD 版面高度從 809 降到 767.21875，其他圖種的管理器收在 Inspector 內，僅使用者修改共享庫或原有 exchange 時才寫回。
2. src/ui/ProcessInspector.tsx 的 Library/saveProcessRecord 與 AD engine imports、generate 函式。合併必要 import，非 AD 保留上游 options，AD 使用已檢查的 projection。src/ui/InteractionEditor.tsx 自動合併，沒有文字衝突。

第一次合併 232fa180b40248e729551fda31ab7fafc36dc402 通過 1715 項、build、AD 60 版、Phase 5 GUI、Sequence 與 SMD 視圖。初次 GUI 導航逾時後獨立重跑通過。再合併候選 9ab0ae3 得 036fca0f2e641e99980c12422209cc0ad2fe57e5。額外 check-named-views.cjs:162 揭露舊專案相機及 exchange 差異。修正後本機 dcbc3e1f4b5d19da2712db68667b9f74cd919073 通過該腳本、Phase 5 GUI、137 檔 1716 項、typecheck、build、run_checks.py 和差異檢查。完整 60 版及 SD/SMD 專測在首次合併執行，未在末次調整後全部重跑。

建議先讓共享專案維護者審查遷移時機、管理器位置和 Inspector 合併方案，再以當時上游 HEAD 重演。GHIP 遠端分支不含上游演練提交。勿直接套用單邊版本或重複引入 Group C。未更改 main，未建立 PR。
