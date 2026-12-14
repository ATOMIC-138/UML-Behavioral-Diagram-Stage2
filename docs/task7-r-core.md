# Task 7 · R 組語意與轉換核心

## 共用轉換流程

| 模組 | 負責的規則 |
| --- | --- |
| `core/semantic` | 決定入口方程、解析具名引用與延續標記、檢查遞迴和完整性，再投影成 `ConversionDocument`。 |
| `core/converters` | 用同一份規則表決定結構能否保留或轉換。平行分支須符合已實作的同步條件，AD 的預設 fork/join 須成對處理。 |
| `behavior.ts` | 將已驗證的目標 AST 交給同一套語意分析器，產生建圖用的入口及具名定義。建圖只用 `canContinue` 判斷是否畫出後續邊。 |

`convertSource` 保留目標方程文字，並將驗證時產生的 AST 交給 `readBehavior`。對同一份訂單範例，舊流程解析輸入一次、解析目標文字兩次；新流程各解析一次，仍產生原本的 fork/join 與後續動作。既有 `convertDiagram(project, from, to)`、JSON 輸出和 builders 的呼叫參數照舊。轉換失敗會指出來源圖種、目標圖種與原因，診斷有方程名稱時也一併顯示。App 只有收到完整結果才會啟動預覽。

S 的 builder 負責 SMD 階層、轉移與 AD 控制邊。D 的 builder 負責 SD lifelines、訊息次序、片段與引用。原始互動識別碼（例如 `i1`）沿用為跨圖對照鍵，與各編輯器產生的節點或訊息 ID 分開。R 的測試用具名引用驗證這項約定，Task 4 的識別碼格式仍需在合併時確認。Task 1 的 parser 變更可接到既有解析入口，這次沿用目前 parser 的 AST 合約。

## 驗證範圍

`tests/integration/rCore.test.ts` 以訂單範例檢查實際解析次數、具名引用、互動識別碼、weak sequence、物件流、直接與間接遞迴，以及能力查詢與目標 AST。成功範例把 `Prepare` 保留為 SD 可開啟的具名定義，讓 `i3` 在主圖接續執行。拒絕範例 `A = ref B`、`B = ref A` 會回報引用循環、在建圖前終止，並保留原始輸入。物件流與其他已知專用清單須由來源編輯器提供在 `context`，才能在共用入口拒絕。

D 組提供的 `Wrap` 案例在一個 alt 分支引用 `Prepare`。舊版 SD builder 可能回傳引用 `Wrap` 卻缺少其定義的主圖；共用入口現在會拒絕這份結果。D 組的 builder 可進一步指出哪個 fragment 與 operand 無法保留引用。S 組可用既有物件流測試確認入口會拒絕，並另外驗證原生編輯器是否將物件流提供在 `context`。

三個 workspace 的 `getProcessAlgebra` 都由 App 的同一個轉換入口呼叫。D 組在 #13 的六方向報告涵蓋原生程式儲存與重開。S、D 合併後仍須核對報告與人工操作，包含瀏覽器中的儲存、重開和分支行為，及 Task 1、4 的實際合併結果。
