# 11 項限制與交付需求

A 本端缺陷，B 缺生產端資料，C 缺正式格式，D 缺可寫介面，E Parser 限制，F 條件式要求，G 尚未聯測。

|需求|Phase 4|Phase 5|分類與協作需求|
|---|---|---|---|
|4.2|行為參照和 typed pins|選取 argumentPins、resultPin，驗證方向與型別存在，依 Pin ID 保留|B/C 需要參數 ID、型別及方向。行為專用 producer 尚未聯測|
|4.8|共享操作與角色|依 operation ID 選擇同名操作，改 owner 時清除舊角色與過期簽章，驗證結果 Pin|B/C 需要多載簽章及正式參數規則，沒有推測匹配|
|5.6|只支援 SD|上游 HEAD 未變，正式表仍為 seq: [SD]，拒絕 AD，保留 strict 對照|E/F 題目 When accepted for AD, use the supplied dependencies. 先確認適用性再交付有向 occurrence 關係|
|7.3|已驗證 clause.conditionId|GUI 保留及選擇條件 ID，沿用 decider、前置子句及結果檢查|C 缺跨組 test/body/decider/bodyOutput/result 對照。條件文字仍是本機欄位|
|7.5|feature.typeId 對照|GUI 選 feature 時成對更新 type ID 與型別，拒絕錯配|B/C 缺 collection、multiplicity、元素與集合綁定。名稱僅用於型別一致性檢查|
|8.2|互動 ID 指定事件|選單顯示名稱和 ID，同名 I1/I2 按 ID 改綁|B/C 缺正式 event→保護範圍及 handler 對應|
|8.3|依 site 重用 e1|重驗使用位置、既有 exit 與另一普通出口。未改寫已有演算法|B 缺 producer 的 site→region→exit 權威資料|
|8.4|C1 廣域條件|區域選單依 condition ID 綁定，不混用單邊觸發|B/C 缺觸發範圍和條件關聯規則|
|8.5|普通控制流|共用事件選單，accept 保留原控制流與保護對象|B/C 需要正式 Event 類型、作用域與中斷旗標|
|8.6|結構型別存在檢查|從 definitions 選擇分類器，保留多 catch 目標和 pin|B/C 需要 exception 可拋出類別與繼承規則|
|9.3|ad.kind 與 typed output|檢查共享 target 存在，限制建立及銷毀目標為 definition|B/C 需要正式 kind 列舉、變數目錄及型別約束|

## 判定依據

參照 src/shared/libraries/{model,process,interaction}.ts、src/shared/interaction/types.ts、src/activity/{libraryBindings,semanticConditional,semanticData,semanticRoles}.ts、src/conversion/processCompatibility.ts。Group C 提供寫入介面，沒有全面 D 類阻塞。AD 不自行更改其他團隊的 action 或 classifier 定義。B/C 項若有既有生產端，請先提供 schema、ID 規則、正反例，再以真實匯出重跑 tests/activity/phase5.test.js。若目前無法輸出相應關聯，需負責組補產生功能。可沿用 [協作訊息](PHASE4-cross-team-requests.md)。

G 包括任意混合組合、跨圖種同時修改、不同 scope 的正式文字參照、所有新選單的獨立瀏覽器路徑。現有程式使用完整快照比對，無關記錄異動也會要求重新載入。沒有跨編輯器共用的 Undo 歷史。未證明完全消除本端缺陷。
