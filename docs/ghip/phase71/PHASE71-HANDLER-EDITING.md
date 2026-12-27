# Section 10 處理器結構編輯

先以程序代數生成 iWork . C，選擇右側處理器結構區。用 scope 選動作或子式，選 catch、interrupt 或 accept，輸入型別或事件及完整 body，套用。既有圖的出口、例外目標、型別、Pin 與事件用處理器屬性套用。測試用的 data-handler-* 是 Playwright 取用可見表單的選擇器。

操作 | 例子與判斷 | Chrome 證據子目錄
--- | --- | ---
新增 catch | Error、iFix . C，保留 iWork 節點與 usage | handler-create
編輯處理內容 | iFix 改 iRetry，原動作消失，生成新的動作身分 | 09-handler-body
重接目標 | One、Two 的兩個合法同 scope 目標交換，成對提交防止共用單一輸入 | 09-handler-target
例外輸入 | 同時改 fault、NewError，核對 targetPin、name 與 type | handler-pin
新增中斷事件 | iStop 觸發，iFix 為處理動作 | handler-event-create
改事件與 interrupting 屬性 | 改為 iPause、accept，只有普通 control | handler-toggle
刪除 | 移除 catch 及無主處理動作，回普通語意圖 | handler-delete
換保護動作 | iA 改 iB，三個作用中的動作仍有各自原 ID | handler-action
換所屬範圍 | 從單一 iB 移至完整序列，保護來源為區域 | handler-region
巢狀新增與刪除 | 在 accept 的保護範圍內新增 Fault，再刪除，保留外層普通處理 | nested-handler-create、nested-handler-delete
變更中斷邊 | 選第二出口，不動原有兩端，不增加邊 | fields 的 08-interrupt
跨使用位置重綁 | e2 從 S1 到 S2，保持 I1 與各自 usage | fields 的 10-usage-site
拒絕錯誤 | 不完整 body「i1 seq」未提交，除匯出時間外整份 JSON 相同 | handlers.log

## 如何保護身分與作用域

handlerAuthoring.ts 依 parser span 操作 wrapper 與 sibling，檢查變更後的處理器數量。processAlgebra.ts 也支援包住單一動作的 region。不是用關鍵字全文替換。新增或移動結構先生成候選，通過模型檢查與兩種 Fresh 後才提交一個可復原步驟。右側屬性編輯透過既有 handler options 保存，不要求所有編輯反向重寫 PA。

初版按新建構次序配 n2、n3，造成 iFix 與 iB 的 ID 對調，見 verified/handlers/finding5/handler-action 的 A、B。修正後 handlerIdentity.ts 對無外部綁定的唯一實體，依型別及 interaction、區域成員與既有端點留下 ID。新實體使用獨立本地 UUID。builder 僅於帶表的 AD 處理器使用指定身分，表須對應原式、唯一、完整且格式有效。semanticIntegration 重新檢查數量與歸屬。最後一個 wrapper 移除後，普通控制圖連同 PA baseline 及 usage 一起還原。候選檔案在 candidate/handlers/finding5/handler-action，回歸測試 phase71Handler.test.js 比對 iA、iB、iFix、Pin、保留的控制流及重複 ID 負例。處理器目標內容變更所替換的實體可以有新 ID。

## 仍有範圍限制

- 第 10 節「as applicable」包含新增、修改、重接和刪除，功能仍須有實際操作證據。此處只確認上述來源與情境。對舊 PA 已失效、外部 IUT、階層、註記、已覆寫 binding、regionConditions 或含權重等情形，整體結構改寫會拒絕。可用既有屬性表單改指定內容，或先在來源程序及相應記錄同步更改，再生成。未實作任意共用資料的自動遷移。
- 同一保護範圍的複數處理器可逐個刪除和換目標。只搬一個 sibling 或單獨改種類須先分離。相同記號的多個使用若無唯一對應，拒絕猜測。帶分支的原生重建不保證具有單純動作的跨來源 ID 延續。
- 例外輸入是由 handler 連結的 typed input，名稱和型別可改，並非任意方向的自由 Pin。普通 accept 不應存在 interrupting edge。區域條件的起點為區域本身。依第 8 節，不能捏造內部觸發動作。尚無動態 token 或條件執行需求。
