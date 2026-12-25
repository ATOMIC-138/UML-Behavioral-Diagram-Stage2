# 垂直分工

每人負責表列功能的模型、投影、配置、繪製、直接編輯、保存、再生及測試。優先驗證和沿用既有實作。共同維護穩定 ID、scope、operand membership 與語意／位置分離。以驗收結果判定完成。

|成員|分支|整合分支|責任|
|---|---|---|---|
|A1|feature/a1-lifelines-messages|group/a-sd|參與者、角色、物件與型別、全部訊息種類及端點。F1 提供簽章，F3 提供事件。|
|A2|feature/a2-fragment-operators|group/a-sd|alt opt par loop break critical neg assert ignore consider、屬性與分支 guard|
|A3|feature/a3-sequencing-coregion|group/a-sd|strict seq、迴圈界限、順序、分隔、巢狀、空與純 ref 分支、coregion|
|F1|feature/f1-interaction-definition|group/f-sd|sd 名稱、形式參數、訊息標籤與 guard、簽章、引數與結果、共用編輯器|
|F2|feature/f2-reference-hierarchy|group/f-sd|ref 目標、分支內 ref、每次映射與回傳、展開收合導覽|
|F3|feature/f3-occurrence-execution|group/f-sd|獨立收發事件、執行區間與起訖、巢狀與重疊 activation|
|O1|feature/o1-ordering-gates|group/o-sd|GeneralOrdering、正式與實際 gate、配對、訊息連接、選取與重接|
|O2|feature/o2-time-duration|group/o-sd|時間與期間觀察、約束、運算式、界限、單位與端點|
|O3|feature/o3-invariants-constraints|group/o-sd|StateInvariant、Continuation、約束、註解與附著 CRUD|

A2 管理運算子與 guard，A3 管理結構與界限。F1 寫定義，A1 指向定義，F2 寫個別 ref，F3 定義事件與執行語意。O1、O2、O3 共用事件鍵與幾何查詢。O1 在 Phase 0 僅負責共同基礎。
