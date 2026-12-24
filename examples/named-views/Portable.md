# 命名視圖檔使用指南

展示時請攜帶 [Presentation.project.json](Presentation.project.json) 和需要的視圖檔。專案包含 7 個圖形版本和 10 個命名視圖。個別視圖檔只記錄識別碼、顯示設定和取景，必須搭配相符的專案才能開啟。

## 在另一台電腦展示

1. 解壓原始碼，在含有 `package.json` 的資料夾執行 `npm ci`、`npm run dev`，開啟終端機顯示的網址。原工作區若已安裝套件，也可以直接執行 `node node_modules/vite/bin/vite.js`。
2. 按 **Open File (Smart)** 選擇 [AD.view.json](AD.view.json)。尚未開啟對應專案時，按 **尋找專案…** 選擇 `Presentation.project.json`。確認專案 ID 為 `presentation-08`，按 **開啟專案與視圖**。若手上已有其他專案，先儲存目前專案，避免未存修改被取代。
3. 按 **Views → Import View…** 或 **Open File (Smart)** 選擇其餘檔案。此範例已內含這三個視圖，按 **開啟視圖** 即可切換，清單不會增加重複項目。

| 視圖檔 | 對應的版本 | 畫面核對 |
|---|---|---|
| [SMD.view.json](SMD.view.json) · 674 bytes | `d-machine` / `s1` | 02 • Monitoring 聚焦 `monitor-region`，保留其他分支設定。 |
| [SD.view.json](SD.view.json) · 1,642 bytes | `d-orders` / `q1` | 02 • Payment (second) 定位第二次付款引用 `payment-ref-2`，Processor 對應 Order，Gateway 對應 Payment。 |
| [AD.view.json](AD.view.json) · 697 bytes | `d-workflow` / `a2` | 03 • Manual route 聚焦 Processing，收合 Processing detail。可從 **Views** 返回暫存的 `a3`，該版本已移除最內層分組。 |

## 建立自己的視圖檔

1. 在 SMD、SD 或 AD 調整畫面，用 **Views → ＋ Save View As…** 命名。黃色圓點代表尚有視圖或暫存工作未儲存至專案。
2. 按 **Save Project**，確認專案已下載。再從視圖右側的 **••• → Export View → 下載視圖檔** 匯出 `.view.json`。每個視圖可各自匯出，底圖只需隨專案攜帶。
3. 要示範新增視圖，可以先在清單中刪除「03 • Manual route」，保留同版本的「04 • Processing detail」。匯入 `AD.view.json`，選 **匯入並開啟**，再按 **Save Project** 保存結果。
4. 編輯器各自的 **Save JSON** 適合交換單張圖。專案中仍需要的命名視圖及歷史版本請用 **Save Project** 保存。未使用新功能的舊版專案仍可存為 v1，使用命名視圖後會寫成 v2。

## 遇到提示時

| 情況 | 可以採取的操作 |
|---|---|
| 專案不同或缺少版本 | 核對視窗列出的專案、圖形與版本 ID，尋找含該版本的專案副本。若目前已開啟同一專案，只會補回指定版本。找不到時按取消。 |
| 名稱或 ID 衝突 | **另存並開啟** 可改用新名稱與新 ID。若畫面提供 **取代並開啟**，只會取代列出的同圖視圖並沿用其 ID。 |
| JSON 損壞、倍率無效、路徑或綁定不存在 | 保留畫面，改用原始檔案或重新匯出。重新命名檔案無法補回缺少的版本。 |
| 歷史視圖與目前工作不同 | 原圖和編輯會保留在暫存工作。使用 **返回暫存工作** 回到原圖。若要跨工作階段保留，離開前請儲存專案。 |

## 驗證方式

在專案根目錄執行 `npm run typecheck`、`npm test`、`npm run build`。有 Playwright 與 Chrome 的環境可執行 `node scripts/check-portable-views.cjs`。測試會建立新的瀏覽器工作階段，並驗證匯出、尋找檔案、補回版本、衝突處理、未存編輯保護及三種單圖存讀檔。可用 `CHROME_PATH` 指定瀏覽器，用 `CHECK_DIR` 指定輸出資料夾。

範例沿用 Step 3 的設計資料，另加了非空白的 IOD、BDD、IBD、共用目錄及 SMD 參照定義。狀態機的「01 • Equation」保有可用來源，「02 • Edited」保留原方程式並標記過時，「01 • Operating」沒有方程式。從 **Views** 展開其他 SMD 圖形可切換這些範例。
