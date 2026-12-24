# 7.1 Structured Activity Node

**原始需求**（TaskActivityDiagram--GHIP.docx）

> Generate a named container and its members. Preserve nesting, boundary pins and external links.

**完成**　在 AD 資料投影以 ID 保存具名結構節點、直接成員、巢狀父子及各層內外流。支援 Inspector 建立、外包、改名、父層、方向性邊界 Pin 與端點編輯。拒絕循環、多重父層、錯向、孤立引用與跨層物件流。Structured 排版先排成員，再從成員決定容器及外部連線位置。

**檔案**　修改 public/activity-lib/{editor,model}.js、src/activity/semanticData.ts。新增 src/activity/semanticStructured.ts、tests/activity/structuredActivity.test.js、tests/activity/structuredSample.cjs、tests/browser/activity-structured-activity.cjs 與本文件。

**驗收**　專用 9/9，含資料與擴展回歸共 42/42。py -3 scripts/run_checks.py 通過 1,385/1,385、型別及正式建置。專用 Chrome 1/1，實測建立及外包、改名、編輯 Pin、拒絕移除使用中的 Pin、Undo/Redo、JSON、Smart Open、專案隔離重開、兩種 Fresh 及 SVG。以無座標和路徑的模型重建，檢查外部動作不壓住區域。%TEMP%/ghip-activity-browser-ozYoK1 有代表截圖與匯出檔。共用 Chrome 整合通過，30 例雙排版 60/60。git diff --check 通過。

**限制與接手**　獨立分支建議 VERIFIED，未改共享矩陣。從共享 a18eff7 建立 ghip/structured-activity-nodes，以沿用物件流與擴展邊界。沿用本機 options.dataBindings，structured 為 AD 專用欄位，未新增共用 PA 語法。一般圖形模式不計語意驗收。接手在 GHIP-Structured-Activity 先看 git status -sbuall、git diff 和新增檔。參考 structuredSample.cjs 的 source 及 context，或於 data 投影選節點建立結構化節點。啟動 Vite、設定 CHROME_PATH 與 GHIP_ACTIVITY_URL 後執行 node tests/browser/activity-structured-activity.cjs。尚未提交或推送。
