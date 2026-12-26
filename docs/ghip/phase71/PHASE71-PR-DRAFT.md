# [Assignment 4][GHIP] 補強 AD 弱序相依、平行分支、處理器編輯與無座標重建驗證

僅供審閱。Base 為 ATOMIC-138/UML-Behavioral-Diagram-Stage2 的 main，預計 Head 為 zty0508 的 ghip/phase7-requirement-completion。以下按官方範本撰寫。

## 組別與對應 Issue

G、H、I、P，Assignment 4 Activity Diagrams。對應 TaskActivityDiagram--GHIP 第 5.6、5.9、8 與 10 節及 12/26 Finding 4、5。承接已合併的 #35、#48。沒有已確認可關閉的 Issue 編號。

## 比較過的實作、採用理由與移除的重複邏輯

- 官方版可解析 seq，但既有跨圖轉換表對 AD 拒絕。保留原規則，AD 兩入口共用逐次使用的資料確認、相依驗證與模型重建。缺資料時說明原因，避免無根據的全域同步。
- 修正 revisedChain 的 par 路徑，復用正式 projection。獨立補丁與本機修正相同，將額外斷言併入六個既有案例。
- 補足局部處理器結構編輯、例外 Pin、保護範圍身分延續及可拖曳 Guard。以既有歷史、專案與 SVG 路徑驗證。GUI 操作與無舊圖重建測試獨立比對。沒有調整其他圖種的語法。

## 測試證據

- [x] npm test 與 npm run build。另通過 npm ci、typecheck、diff --check。完整 184 檔 2,377 項，較 Phase 7 增加 18 項
- [x] 支援案例的來源、目標、預期與實際行為。七個指定 seq 式及重複使用在提供資料後通過。i1 seq (i2 par i3) 以 p,q／p／r 僅有 0→1
- [x] 不支援案例顯示原因且原圖未變。涵蓋缺 IUT siteId、participants、錯誤 Handler body 與未支援的組合
- [x] 儲存重開後行為一致。Chrome A–E、60 layout、264 Guard 測量、15 類編輯與 29 組無座標重建，詳見 docs/ghip/phase71

## 未測項目與跨組依賴

未支援只從裸 PA 猜出弱序、任意巢狀參照和迭代事件的次序，或任意外部綁定及重複來源的結構改寫。希望確認更細粒度事件契約。沒有證明為 R 或 C 組缺陷，沒有指定前置 PR。請以最新 main 再做差異及 CI 驗證。建議獨立審查這份 GHIP 補件。
