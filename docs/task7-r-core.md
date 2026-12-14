# Task 7 · R 組語意與轉換核心

## 共用轉換流程

| 模組 | 負責的規則 |
| --- | --- |
| `core/semantic` | 決定入口方程、解析具名引用與延續標記、檢查遞迴和完整性，再投影成 `ConversionDocument`。 |
| `core/converters` | 用同一份規則表決定結構能否保留或轉換。平行分支須符合已實作的同步條件，AD 的預設 fork/join 須成對處理。 |
| `behavior.ts` | 將已驗證的目標 AST 交給同一套語意分析器，產生建圖用的入口及具名定義。建圖只用 `canContinue` 判斷是否畫出後續邊。 |

`convertSource` 保留目標方程文字，並將驗證時產生的 AST 交給 `readBehavior`。既有 `convertDiagram(project, from, to)`、JSON 輸出和 builders 的呼叫參數照舊。轉換失敗會指出來源圖種、目標圖種與原因，診斷有方程名稱時也一併顯示。App 只有收到完整結果才會啟動預覽。

S 的 builder 負責 SMD 階層、轉移與 AD 控制邊。D 的 builder 負責 SD lifelines、訊息次序、片段與引用。原始互動識別碼（例如 `i1`）沿用為跨圖對照鍵，與各編輯器產生的節點或訊息 ID 分開。R 的測試用具名引用驗證這項約定，Task 4 的識別碼格式仍需在合併時確認。Task 1 的 parser 變更可接到既有解析入口，這次沿用目前 parser 的 AST 合約。

## 驗證範圍

`tests/integration/rCore.test.ts` 以訂單範例檢查具名引用、互動識別碼、無對應規則的 weak sequence、物件流、原始輸入保留，以及能力查詢與目標 AST。物件流與其他已知專用清單須由來源編輯器提供在 `context`，才能在共用入口拒絕。編輯器未提供的原生資料仍待 S、D 的接線驗證。

供 S、D 開發時使用的基礎版本先合入 `integration`。等兩組接上編輯器後，再驗證六個方向、編輯器儲存與重開，以及 Task 1、4 的實際合併結果。
