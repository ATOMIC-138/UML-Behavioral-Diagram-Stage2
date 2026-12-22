# Recovery 狀態機視圖

要在同一份專案中展示三種圖，請參考[整合示範指南](final/README.md)。以下步驟專門測試 Recovery。

在專案根目錄執行 `npm ci` 和 `npm run dev`，於瀏覽器開啟終端機列出的網址。透過 **Open File (Smart)** 載入 `Recovery.project.json`，切到狀態機圖，按 **Views**。

| 視圖 | 操作與檢查 |
|---|---|
| 03 • Last attempt | 觀察 Send request 到 Exhausted 的折線、四個轉折點及上方的手動標籤。 |
| 01 • Overview | 回到全圖，Telemetry 和 Logging 收合。拖動畫布向左即可查看右邊的 Shutdown。 |
| 02 • Recovery | Controller、Telemetry 與 Shutdown 隱藏。Retry 與 Attempt 展開，Logging 保持收合。 |
| 03 • Last attempt | 核對相同轉移的倍率及位置。將畫布往上拖動，直到下方出現 Logging。 |

在 Logging 圓形上按右鍵選 **Expand Region**。移動 Append log，再用 **Save View As…** 建立 `04 • Logging`，按 **Save Project** 下載含四個視圖的專案。切回舊視圖時選「開啟可編輯副本」，目前修改會留在暫存工作。也可以直接開啟 `Recovery-4.project.json` 查看結果。

## 取景與區域

- 在區域按右鍵選 **Focus Region** 或從工具列選擇聚焦區域。按 **↑ 上層** 返回父層，選「整張圖」回到頂層。
- 展開深度從目前可見的根節點往下算。手動展開或收合的分支優先。切換焦點不會刪除其他區域。
- 錄製範例時的畫布為 1400 × 809 CSS 像素。其他尺寸預設沿用倍率及圖形中心。若希望各螢幕看到完全相同的範圍，請按 **原始取景**。留白方向取決於畫布長寬比。
- `recovery.smd.json` 是供測試建立視圖前使用的原生圖形。要看到已命名的視圖，請開啟副檔名為 `.project.json` 的專案。

## 重跑驗證

`npm test` 包含區域、分支及取景測試。另在備有 Playwright 和 Chrome 的環境，從專案根目錄執行 `node scripts/check-smd-views.cjs`。可用環境變數 `CHROME_PATH` 指定執行檔，以 `CHECK_DIR` 指定輸出資料夾。預設使用新的暫存目錄。
