# Phase 5 最終回歸

候選程式 9ab0ae3d22cefe8994c3070f852290bc1ab89498，基準 2715dba2116c07eafd2705243060524323ef329f。Windows、Chrome 159、Vite 6.4.6。未減少基準測試。scripts/run_checks.py 退出 0，tsc --noEmit、134 檔 1657/1657（原 1646，新增 11）、正式建置通過。仍有大型 chunk 提示。

同一候選共用 Chrome 60 版、官方 A–E 5/5、兩種命名視圖腳本、Inspector、JSON、Smart Open、Undo/Redo、Fresh 及 SVG 通過。原 24 組與新取得 24 組分別用 verify-phase4-evidence.cjs 與 verify-phase5-evidence.cjs 通過，並非 48 個不同案例。檢查 ID 唯一、SVG 邊集合、有限值、兩種語意圖相等及截圖存在。前五組來自最終共用套件，其餘來自 5D 的 Phase 3/4 專測，最後加的循環發布防護另以 5F 測試。原 13 種混合組合依 PHASE4-regression-report.md 口徑全數保留。合成壓力圖和共享操作不計入配對數。

## 重跑

在工作樹根目錄執行 python scripts/run_checks.py。另開命令列執行 node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5193 --strictPort。設定 CHROME_PATH 指向 Chrome，PLAYWRIGHT_PATH 指向 Playwright 套件，GHIP_ACTIVITY_URL 設為 http://127.0.0.1:5193/，GHIP_CAPTURE 設為 1。

- node tests/browser/activity-semantic-integration.cjs，並分別加 --phase3、--phase3-extra、--phase4、--lanes、--collections、--partition-demo、--edge-constraint。
- node tests/browser/activity-structured-activity.cjs，另跑 --loop 和 --conditional。
- node tests/browser/activity-phase5.cjs
- node scripts/check-named-views.cjs 及 node scripts/check-activity-views.cjs
- node tests/browser/verify-phase5-evidence.cjs

## 曾出現的失敗

共享面板搶先匹配 process-inspector，改回既有預覽在前。舊專案被自動加入 exchange 且 SMD 高度下降，候選限制面板顯示及取消自動遷移。測試初次點到繪圖層，改點實際 node-hit。重載時等候引擎就緒。平行啟動 Chrome 時曾發生導航逾時，重新執行通過。未調低斷言。
