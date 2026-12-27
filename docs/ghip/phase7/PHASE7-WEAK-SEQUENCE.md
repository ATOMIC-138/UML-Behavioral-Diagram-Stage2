# 5.6 弱序的表示與界線

適用於 2e76dcd3fc1b7b8cad1d24e07a635b7b36eb8ad3。Dec 26 Finding 4 的原例在沒有指定相依資料時仍被共用 AD 規則拒絕。這個版本提供可審查的 Activity 專用候選。沒有調整 Assignment 2、共用相容性矩陣或舊轉換器。

## 重現

開啟 Activity Diagram。在 Process Algebra 或 Inspector 的 AD 選項輸入 `i1 seq (i2 par i3)`。將下列 JSON 填入 context。Native 載入或 Inspector 的 Generate preview 應顯示三個動作。

```json
{
  "weakSequence": {
    "source": "i1 seq (i2 par i3)",
    "sites": [
      {"token":"i1","participants":["p","q"]},
      {"token":"i2","participants":["p"]},
      {"token":"i3","participants":["r"]}
    ],
    "dependencies": [[0,1]]
  }
}
```

i1 必須先於 i2，i3 可獨立開始。e0 為入口，e1、e2 分往 a0、a2。e5 只由 a0 到 a1，a1 與 a2 各有自己的 Flow Final。沒有全域 Join。移除 [0,1] 應報 `Incomplete participant dependency` 並保留原圖。若第二個參與者改成獨立的 s，則可明確給空陣列。

## 模型與實作

- [weakSequence.ts](../../../src/activity/weakSequence.ts) 以 parseProcess 建立 AST，保留 seq、par、strict 及括號範圍。source 與依出現順序排列的 sites 一起存入 meta.source.context，原文和表格共同決定版本。還原時重新解析，偏移位置以 [start,end) 表示。a0、a1 等是本圖的 occurrence，沒有冒充 IUT site ID。即使 token 相同，也按出現位置分開。
- dependencies 為有向、從零起算的整次動作索引對。只接受位於有先後關係的不同 seq 運算元、且有共同參與者的配對。重複、越界、反向、跨 par、空白或重複 participant、過期 source 都會拒絕。反向遍歷驗證共同參與者所需的可達性，允許由傳遞關係滿足。strict 子式保留原本的先後關係。
- 只在多入邊處設局部 Join，多出邊處設局部 Fork。入口並行啟動各個根，獨立的末端自行終止。測試比較所有動作間的雙向可達集合，能檢出多加的順序。
- activityCheck 只在 AD 生成、有表且語法正確時，處理 seq 本身的 PROCESS_UNSUPPORTED。其餘錯誤保留。semanticIntegration 以資料圖投影，semanticData 與 verifyActivityPreview 核對節點、邊、方向及識別。使用者可以改標籤、復原、重做、存檔、開檔、重排及匯出。要改依賴需更新 PA 與表格再生成，直接改動拓撲會被拒絕。
- 來源原型為 `722f083d475a9eeeea0b3367313100ca276a55a2`。沿用其相依圖構想，加入正式資料投影、兩入口、持久化及驗證。沒有直接合併原型分支。

## 已測及未測

[phase7.test.js](../../../tests/activity/phase7.test.js) 檢查同參與者、完全獨立、部分共享、重複 token、跨中間動作、多對多、局部匯合、strict 混用及負例。Chrome --phase7 檢查同一資料的雙入口、錯誤保護、改名、歷史、專案與雙版面 Fresh、SVG。

**VERIFIED_WITH_LIMITATIONS**。支援完整動作層級的顯式依賴及簡單動作標籤。沒有將送出／接收事件自行合併，沒有從角色名稱猜測依賴。未支援一般方程、含參數 Pin、資料疊層、handler 或共享程序自動展開成弱序。尚未驗證跨團隊對事件粒度的共識。
