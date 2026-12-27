# §10 模型編輯、重建及反例

產品 `2e76dcd3fc1b7b8cad1d24e07a635b7b36eb8ad3`。從 PA 和資料建立圖形。[30 組輸入](../../../tests/activity/phase7Cases.cjs)、[模型測試](../../../tests/activity/phase7Comparison.test.js)、[Chrome 操作](../../../tests/browser/activity-phase7.cjs) 均可重跑。安裝與指令見[驗收紀錄](PHASE7-REGRESSION.md)。

## 十列的 A／B／C 對照

A 是獨立合法資料。B 使用原始 StationLab，不改其記錄。除 P2 原生案例外，PA 或 AD 對照表另行指定。C 從表列 A 或 B 複製後只刪一個欄位。樣本內不存在的行為以額外衍生正例驗證，不冒充官方資料。

項目 | A 的生成與綁定 | B 的生成與綁定 | C 唯一移除欄位 | 首個差異或拒絕點
---|---|---|---|---
4.2 | iCall → Pack，order、box 與輸出 Pin | P2 實為 read，額外 behavior.reference=Acquire 正例有兩個 Pin | A interactions.iCall.reference | pad/builder.js 行為呼叫退回 iCall，未保留 Pack，仍可編輯
4.8 | send(Box)、op4、desk | P2 的 OP1、Sensor.read(channel)、left／right／left | B interactions[0].signature | 進入 libraryContext 時已無簽章，仍保留 OP1。簽章可補填
7.3 | Quote 兩組 test、body、decider、result | 額外條件 ID 為 C1／C2 | B clauses[0].decider | Conditional Node: Expected a condition and Boolean test output
7.5 | Sensor 的輸入及輸出集合 | left／right 對應 B2 | B collectionRefs.items.elementTypeId | AD bindData 拒絕 Invalid collection reference
8.2 | I1、accept、受保護動作與外部 iRecover | I1 指向 StationLab 定義 | B interactions[0].id | 共享 readLibrary 拒絕 Each record and occurrence requires an ID.
8.3 | n1 指定現有 e1 | P2 S1 指定 e1 | A interruptBindings[0].triggerUsageId | AD bindData 拒絕 Missing or duplicate interrupt exit
8.4 | iCancel 對應區域條件 C1 | 以 StationLab C1 解析 | B regionConditions.iCancel | 不再有區域條件，轉入事件查找，bindLibrary 拒絕 Invalid library handler e1
8.5 | I1 接收，普通控制邊接到 iHandle | I1 指向 StationLab 定義 | B interactions[0].id | 共享 readLibrary 拒絕 Each record and occurrence requires an ID.
8.6 | B2 例外、處理 Pin 及 iRefund | B2 為 Sensor 分類器 | B structure[1].id | 共享 readLibrary 拒絕 Each record and occurrence requires an ID.
9.3 | createObject、B2 及 Sensor 輸出 | P2 為 OP1，額外 ad.kind=createObject 正例綁 B2 | A interactions.iBuild.receiverTypeId | AD 特殊動作檢查拒絕 Invalid specialized action target, identity or typed pin

C 在 4.2、4.8 仍可生成，結果屬退回預設或可選值缺失。其餘 8 組驗證錯誤及原圖節點、流、區域語意未變，後續操作不適用。沒有把缺欄位案例當成共享模型原本有錯。

## 操作證據

**22 組可生成輸入** 全部實際經過 Chrome 編輯、Undo、Redo、Save Project、重新載入頁面、Open File、Smart 與 Structured Fresh、比對編輯值與圖形語意、下載 SVG。另以 Vitest 驗證儲存資料與無座標投影模型。表中「模型」指操作資料、呼叫正式編輯驗證器和重建，不代表有逐一點過 GUI 建立工具。「防護」表示只改畫面副本的增刪改接均被拒絕，未據此宣稱支援自由結構編輯。

項目 | Chrome 實際修改 | 建立、重接、刪除的實測範圍 | 匯出或獨立核對
---|---|---|---
4.2 | A／C 改 Ship，B 改操作簽章 | 模型刪除、用原 ID 重建及改接出邊。B 僅作操作對照 | A／C 有 data-rake 及 Pin，B 無 rake
4.8 | 改 sample(int) | 模型刪除、重建、改接出邊。--phase3 另改 operationRefId | OP1 與角色按模型核對，SVG 無行為 rake
7.3 | low 改為 low amended | 模型移除及重建 conditional、交換兩個結果綁定 | 兩個 data-clause
7.5 | 集合改名 NewSensors | 模型建立第二輸入、交換兩條流的目標 Pin、刪除新增節點 | 輸入及輸出 data-dir
8.2 | A 改 iStop，B 改出口權重 | handler 防護。--advanced 重新指派現有出口。另驗兩個相同互動 | 一條 interrupt。S5 與 C2 經雙 Fresh 保留
8.3 | 原 e1 清除及重建中斷、改權重 | 真實控制項移除、重建、重新綁定。額外雙位置案例 e2 從 S1 換到 S2，全部邊端點和 ID 不變 | 只有指定出口帶中斷
8.4 | C1 改 C2 | handler 防護。區域改綁，不產生內部假觸發動作 | 區域出發，只有一條 interrupt
8.5 | A 改 iStop，B 改權重 | handler 防護。事件可重綁，沒有一般任意改接證據 | 有 accept 且無 interrupt
8.6 | B2 改 B1 | handler 防護。另測重綁雙 catch 及拒絕錯誤目標 | 有 exception 與 Pin。型別以模型及 typed 補驗
9.3 | A 改 B1，B 改操作簽章 | 模型刪除、重建及改接。--special 另以 GUI 建立、改綁、刪除、歷史及錯誤方向 | A 有 Pin，模型另核對 kind 與 target

## 8.2 追加定位

在原始 StationLab 的複本附加 AD S4 → n1、S5 → n2，兩筆 localId 相同。PA 使用 `([interrupt[iCancel: iRecover . C]]: iCancel . C)`。U1、U2 都使用 I1，但 C1 和 C2 分開。直接使用 I1 的對照先通過，iCancel 先前在 bindLibrary 拋出 Invalid library handler e1。現在依 triggerNodeId、siteId、localId、interactionId 對應，保留 PA 別名與共享目標，拒絕有歧義的別名、錯誤目標或錯置 localId。沒有用第一筆相同事件代替第二次使用。

## Finding 5 與五組示範

操作 | 重開與 Fresh 的分別 | 重跑入口
---|---|---
移動 i2，交換三分支 e1／e2 | 儲存重開保留移動後座標。Fresh 捨棄位移。改接前為 n1、n2，改接後兩版面均為 n2、n1，guard 仍依邊 ID。原 context、參與者與節點身份核對 | --regeneration
平行動作對換及重新命名 | 檢查入口與出口、join、名稱和 SVG。局部終止路徑沒有續接 | --phase7
弱序改名 | Smart 與 Structured 保留 PhaseSeven、表格和有向邊，錯誤輸入不取代原圖 | --phase7
A 兩個出口 | 指定第二使用位置，移動、路由及切換出口，核對閃電幾何 | production、--phase3-a、--advanced
B 巢狀區域 | 摺疊再展開，區域條件、普通接收、具型別例外作用域分開 | production、--phase4
C 分支與 join | 三條 guard、joinSpec、兩類 final 與繼續路徑 | production、--regeneration
D 資料與展開 | 共用 buffer、Pin、模式、流屬性、邊界節點 | production、--expansion
E 分區 | 兩個維度、排除項目、結構 ID、重排與改名 | production、headers

Fresh 讀取編輯後的模型。再次輸入舊 PA 可能得到原來的目標，sourceStale 也不構成重生成證明。現有實測有移動節點、路由、改名及自動定位 guard。單獨拖移自由標籤後的完整比較仍為 INSUFFICIENT_EVIDENCE。
