# Phase 6C　從語意再生

## 可重跑的驗收

執行 [Chrome 測試](../../tests/browser/activity-phase6.cjs) 的 `--edit`。選 AD，在原生對話框輸入 `i1 alt[g1,g2] i2 alt[g3] i3`，使用評審 fixture 的互動表。點選 i2，將該次動作改成 Pack amended order，再把它的入邊改為 [ready]。拖曳線段 32 CSS px，確認存在 manual 邊且 activityBranches 與拖曳前完全相同。Save Project 後重載整頁，透過 Open File (Smart) 匯入下載的專案。確認整組 edges、語意記錄和改名保留。

此時先在原生對話框及 Inspector 分別送出以下錯誤，保持手動路徑作為比對基準。

|輸入|畫面原因|
|---|---|
|`i1 seq (i2 par i3)`|seq 無 AD 轉換，建議 SD|
|`(opt[ok]: i1 . C)`、`(ignore[i1]: i2 . C)`|各自標出不支援的運算|
|`i1 alt i2 >> i3`|指出第 11 欄混用運算，須加括號|
|`ref Missing`|找不到 Missing，提示提供定義|
|`i1 . i2 . C` 搭配 `objectFlows: [{from:"i1",fromPin:"bad",to:"i2",toPin:"bad"}]`|i1 沒有名為 bad 的輸出 Pin|

每輪檢查原因、無新預覽視窗，以及 nodes、edges、regions、lanes、activityBranches、notes 和 meta.source 的深比較。最後另比較專案 sharedLibraries。沒有把 Inspector 文字欄或頁面當成整包檔案做位元比較。之後仍能執行 Fresh，手動折線消失，動作名稱、邊 ID、守衛與完整分支紀錄保留，sourceStale 仍為 true。見 [Chrome 畫布](phase6-evidence/guarded.png) 與 [實際 SVG](phase6-evidence/guarded.svg)。

## 記錄與防護

[semanticPersistence.ts](../../src/activity/semanticPersistence.ts) 的 restoreActivity 先驗證儲存資料。freshActivity 只接收 projection、layout 與 engine。測試讓 JSON 經序列化往返後，以兩種 layout 重建，檢查節點 ID、邊 ID、兩端、種類、守衛、語意一致性及 SVG 有限值。沒有把儲存的座標或路徑傳給 Fresh。

- semantic 用 document 與 usage 綁定。已無法同步的圖拒絕重建。branches 從 PA 重建骨架並按 ID 重播局部動作、guard 與 bounds。data、partitions 使用分離的 graph，保留 Pin、型別、參數、成員和各維度。handlers 重新生成受保護範圍，再驗證事件、出口與註記。
- 原始 PA 表示匯入時的來源，圖形編輯不會自行合成新文法。sourceStale 表示原始文字無法單獨重現修改，與「是否有可重建的語意記錄」分開處理。純版面改動不會修改行為。
- `--advanced` 將原始中斷邊改派到另一路徑。端點及所有邊 ID 保持，畫面上兩路額外折線段由 [4,0] 變成 [0,4]，Undo、Redo、儲存、整頁重開與 Fresh 再驗。見[畫布](phase6-evidence/interrupt.png) 與 [SVG](phase6-evidence/interrupt.svg)。官方 A 另從兩條普通出口開始建立、換邊、移除及復原。
- 同一測試在庫中建立 Prepare = i1 . C，輸入 `ref Prepare >> ref Prepare`，再改成 i2 . C。專案重開後 Fresh 比對兩處 targetProcessId，定義數仍為 1，兩處都能打開更新後的預覽。方程式與參數另見 [phase6.test.js](../../tests/activity/phase6.test.js)。改名沿用庫的 token 更新規則。若目前打開的呼叫端已改名或刪除，須重新載入權威記錄，避免蓋掉本機修改。
- `--special` 用既有 typed output 建立 createObject，改為 readVariable 並選另一 Pin，驗證物件流仍接原 Pin，另驗錯誤方向、刪除、復原與 SVG。`--expansion` 循環切換三模式，逐次重開與再生，另外建立一對集合並驗歷史紀錄。

Fresh 的保證限於模型已表達的修改。無語意記錄的 legacy 圖依舊可以重開版面，但不宣稱可獨立再生。詳見[限制與 68 項表](PHASE6-remaining-limitations.md)。
