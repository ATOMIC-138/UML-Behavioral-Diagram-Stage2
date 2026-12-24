# 命名視圖整合示範

在儲存庫根目錄執行 `npm ci` 和 `npm run dev`，用 Chrome 開啟終端機顯示的網址。按 **Open File (Smart)** 選擇 [Final.project.json](Final.project.json)，按 **Save Project**，關閉分頁後在新的無痕視窗載入下載的專案。

## 叫回視圖

在各圖分頁按 **Views**。切換到不同版本時，選 **開啟可編輯副本**。目前修改會保留在暫存工作，可用 **返回暫存工作** 取回。

| 圖種 | 順序 | 核對項目 |
|---|---|---|
| 狀態機 | 03 → 01 → 02 → 03 | 01 有 Telemetry。02 聚焦 Recovery，Logging 收合。03 顯示 Send request 到 Exhausted 的四個折點與標籤。 |
| 循序 | 01 Overview → 02 Payment (second) | 第二次付款引用的 Processor 對應 Order，Gateway 對應 Ledger。 |
| 活動 | 01 泳道總覽 → 02 付款細節 → Parent Subactivity | 三條泳道切至手動排版的付款細節，再回訂單處理。 |

在狀態機圖的 **Views** 展開其他圖形，依序開啟 **01 • Equation** 和 **02 • Edited**，可比較方程式來源與圖形編輯後的過期標記。Recovery 沒有方程式。整份專案共 9 個視圖、7 個圖形版本。

調整視窗大小時，預設保留中心與倍率。選 **原始取景** 可按比例縮放並留白，重現原本的可見範圍。狀態機圖在上方工具列，循序圖和活動圖在右側資訊區。

## 新增與分享

1. 調整畫面，按 **Views → ＋ Save View As…** 設定名稱，再用 **Save Project** 下載含版本和視圖的專案。各編輯器的 **Save JSON** 只匯出單張圖。
2. 在視圖的管理選單按 **Export View → 下載視圖檔**。個別視圖需要配對專案。請以本目錄的 [SMD](SMD.view.json)、[SD](SD.view.json)、[AD](AD.view.json) 搭配 `Final.project.json`，專案 ID 為 `named-views-final`。
3. 在新的無痕視窗用 **Open File (Smart)** 開啟上述視圖檔，按 **尋找專案…** 選擇配對專案並確認。開啟已存在的視圖不會將清單重複加長。上層資料夾的 `Presentation.project.json` 有自己的配對檔。

## 自動驗證

在儲存庫根目錄執行下列指令。瀏覽器驗證使用 Playwright 和本機 Chrome，預設在暫存目錄保存結果。可用 `CHROME_PATH` 指定 Chrome 執行檔，或用 `CHECK_DIR` 指向每次測試各自的輸出目錄。

```sh
npm ci
npm run typecheck
npm test
npm run build
npm install --no-save --package-lock=false playwright@1.62.1
node scripts/check-final-demo.cjs
```

最後一項會用 Vite 預覽已建置的程式。它會在新的瀏覽器環境驗證專案下載與重開、三圖切換、跨版本還原、新增視圖、方程式狀態及三份樣本的匯入與匯出。

另可執行 `node scripts/check-baseline-replay.cjs`，使用 [原始案例](../../../tests/fixtures/named-views) 比對 64cf319 的六份單圖及專案舊檔。執行 `node scripts/check-storage-cost.cjs` 可重新量測 A、B、C 的未壓縮 UTF-8 檔案大小。十個僅調整取景與展開狀態的視圖共用一份活動圖，手動改變排版後才保存新的完整活動圖版本。
