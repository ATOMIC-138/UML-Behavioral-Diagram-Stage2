# 循序圖展示指南

這份範例使用 Checkout 的兩個付款引用。兩個框共用 ProcessPayment 定義，父層生命線的綁定不同。

| 位置 | 引用 ID | Processor 對應 | Gateway 對應 |
|---|---|---|---|
| 左側第一次 | `payment-ref` | Payment | Bank |
| 右側第二次 | `payment-ref-2` | Order | Ledger |

## 開啟與切換

1. 在解壓後的程式根目錄執行 `npm ci`、`npm run dev`，用瀏覽器開啟終端機顯示的網址。如果使用 Step 1 安裝完成的原工作區，直接執行 `node node_modules/vite/bin/vite.js` 即可。
2. 按 **Open File (Smart)** 載入 [Checkout.project.json](Checkout.project.json)。程式會開啟 **02 • Payment (second)**，藍色框線標示第二次引用。右側可核對 Order、Ledger，以及子互動的兩條生命線座標。
3. 按 **Views → 01 • Overview**。總覽與細節記錄的是兩次不同的排版，跨版本時選 **開啟可編輯副本**。目前工作會保留在暫存工作中。總覽應顯示並排的兩個 ProcessPayment 引用。
4. 在工具列選 `payment-ref`，核對 Payment 與 Bank。按 **↑ 上層** 回到全圖，再從 Views 開啟 **02 • Payment (second)**。關閉清單，核對第二次引用綁定、右側生命線間距、左邊框的收合狀態和縮放倍率。
5. 拖曳生命線標題可改變主圖排版。右側的 **子互動生命線 X** 可調整子互動排版，同一版本的兩次引用共用該子互動排版。按 **Save View As…** 可另外保存新視圖，最後按 **Save Project** 下載專案。

## 深入子互動

- [Checkout-nested.project.json](Checkout-nested.project.json) 多一個 **03 • Authorization**。路徑為 `checkout → payment-ref-2 → authorize-ref`。右側應同時顯示兩層引用，Authorizer 對應 Gateway，Service 對應 Processor。按 **↑ 上層** 或在畫布按 Backspace，即可回到第二次付款引用的取景。
- [Child.project.json](Child.project.json) 是從第二個付款框的 **Open in New Window** 子視窗儲存的專案。重新開啟後按 **↑ 上層**，可回到來源圖的第二個付款框。若舊子視窗沒有可驗證的父圖路徑，請回來源圖選擇正確的引用。
- 在框線上按右鍵，選 **Locate in Hierarchy** 可以定位該框。其他顯示選項包含收合、展開、淡化與隱藏內容。先收合後可選 **Expand Compactly**。
- 工具列調整深度會保留單獨設定的框。畫布取得焦點時按 1、2、3 會把所有框重設為指定深度。勾選 **Show External Context** 可查看外部綁定。
- [checkout.sd.json](checkout.sd.json) 是最初的原生排版。已命名的視圖存在上述專案檔中。

## 重跑檢查

在專案根目錄執行 `npm test`。瀏覽器驗證另需 Playwright 和 Chrome，指令為 `node scripts/check-sequence-views.cjs`。可透過環境變數 `CHROME_PATH` 指定瀏覽器，或用 `CHECK_DIR` 指定輸出目錄。
