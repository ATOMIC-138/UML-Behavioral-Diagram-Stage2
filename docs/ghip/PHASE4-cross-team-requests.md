# 協作請求（尚未發送）

以下訊息可直接貼群組。共同重現入口為 tests/activity/phase4.test.js 與 examples/group-c-libraries/LibraryExample.json。現有轉接見 src/activity/libraryBindings.ts，來源版本見 PHASE4-contract-discovery.md。

- Parser 組（5.6）請確認 AD 是否正式接受 i1 seq (i1 par i2)。目前 src/conversion/processCompatibility.ts 限 SD。若接受，請提供含 operand 範圍、跨 operand 來源與目標 occurrence ID 的正式輸出，以及明示無依賴、缺依賴、錯誤依賴各一例。GHIP 已能讀取區間，收到後只依指定關係連線並驗證不增加全域同步。若不適用，請確認題目的條件豁免。
- IUT／Event／Condition 組（8.2–8.5）能否提供一張兩出口、同互動出現兩次的圖？請標示 site、事件或條件 ID、protected region、handler、exit edge、觸發範圍和是否中斷。現有 S4 可重用 e1、C1 可掛區域，缺從來源判定這些關係的規則。收到後會接 semanticIntegration.ts、semanticData.ts 與 pad/builder.js 並驗證不複製出口。
- Structure／Exception 組（8.6）請提供兩個 catch 的合法 classifier、繼承或匹配規則及 handler 輸入 pin 對照。目前可按 B2 驗證存在。收到後會在 libraryBindings.ts 限制可捕捉型別並驗證換綁。
- Behavior／Operation 組（4.2、4.8、9.3）請給 OP1 的多載、parameter ID、方向、型別、每次使用的 argument/result 對照，以及建立、銷毀、值和變數動作的 kind 與 target 範例。GHIP 已能解析 owner、角色、rake、typed pins，收到後會接 semanticRoles.ts 與 semanticData.ts，驗證相容性及單次改綁。
- Structured／Structure 組（7.3、7.5）請給雙子句及雙集合的正式 JSON，標示 clause、test、decider、body、bodyOutput、result、collection、elementType 與邊界 ID。現有 conditionalSample.cjs 和 expansionCollections.cjs 可重現本機模型。收到後會在 semanticConditional.ts 和 semanticData.ts 進行雙向轉換及失效 ID 測試。

## 最小 Parser 整合提案

以 src/activity/weakSequenceInspection.ts 的實際 span 作診斷。Parser 先核准 AD 適用範圍，交付 AST 與每個 operand 內穩定 occurrence 的有向依賴，區別空集合與資訊缺漏。GHIP 驗證端點存在、所屬 operand、方向及重複關係。保留各 operand 內部結構，僅生成指定跨界流。補測重複 token、無依賴及 strict 對照，再同時開啟相容表和編輯器。ghip/c-weak-sequence 的位置索引只作比較，不作交換規格。

4.3 在單一 AD 名稱空間已通過，無阻塞請求。以上若已有生產端，提供 schema、規則和實際正反例即可開始接線。若生產端不輸出事件作用域、型別關係或相依邊，需由該組補產生功能，不能由名稱猜測。
