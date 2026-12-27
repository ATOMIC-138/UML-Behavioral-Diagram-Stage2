# 12/26 Finding 5 重建與行為比對

教師檢查要先改 message operation 或 activity target，存檔、重開、去掉舊圖後重建，移動標籤後再做一次。這次對 AD 做了兩種編輯。01 先重接活動目標，11 在此結果上選取出邊後以真實滑鼠移動可見 Guard 框。02 改的是本地 Activity operationCall。沒有宣稱 SD 訊息編輯或外部 Operation 目錄也已改寫。

## 讀取證據

本機 GHIP-Phase71-Evidence/candidate，以下目錄均位於「組別/finding5/案例」。在瀏覽器以 Playwright 操作表單、滑鼠、專案序列化、重開、Fresh 與下載。A-original.json、B-edited.json、C-open.json 為實際下載。D-model-only.json 只帶 source 與一份版本化語意模型。各筆 D-rebuilt-smart.json 及 D-rebuilt-structured.json 為獨立重建輸出。E-smart.json、F-structured.json 是 Chrome 按 Fresh 的輸出。G-smart.svg、G-structured.svg 是匯出實檔。D 以 Vite 在 Node 載入正式模組獨立計算，未將舊 drawing 再交給生成器。這個步驟和瀏覽器內實際執行的兩次 Fresh 分開，可避免用「已重開」代替「已重建」。

編號 | 組別與案例 | 編輯與驗收重點 | A–G
--- | --- | --- | ---
01 | firm / 01-activity-target | 三臂 alt 的 i2 入邊改到 i1，依 edge ID 查 to | 通過
02 | firm / 02-operation | op4 send(Box) 改 op5 resend(Box)，保留 desk、參數、結果與相鄰 calls | 通過
03 | firm / 03-guard | 第一分支改 [ready]，保留目的地 | 通過
04 | firm / 04-join | 三路 joinSpec 改 allReady，入邊保持 | 通過
05 | firm / 05-typed-pin | 同一未接線輸出 Pin 改 request／Request。接線 Pin 另見 D 示範 | 通過
06 | firm / 06-weight | weight 改 batchSize + 1，不改 guard | 通過
07 | fields / 07-expansion | parallel 改 stream，成員不變 | 通過
08 | fields / 08-interrupt | 在既有兩出口中重新指定，保留觸發及端點 | 通過
09 | handlers / 09-handler-target、09-handler-body | 同 scope 兩個合法目標互換，另換整段 body | 通過
10 | fields / 10-usage-site | e2 由 S1 換 S2。相同 I1、不同 U1/U2，邊集合不動 | 通過
11 | firm / 11-drag-after-target | 以鼠標位移 18、−23 px，確認實際框位移、歷史、重開保位與雙 Fresh 移除舊 guardPosition | 通過
12 | firm / 12-long-label | 中英長文字改動保存，Fresh 比對全文。未逐字驗證所有字型像素 | 通過
13 | fields / 13-region、13-route | 滑鼠拖 expansion 邊界令成員位移，再移動線段，核對兩次語意與各自歷史 | 通過
14 | fields / 14-lane-order | Station 兩維，d1-p2 左移，plan 更新而 R1 不換 | 通過
15 | fields / 15-allocation | 分區 Billing、結構目標 orderSensor，保留 R1、ownerId、typeId 及排除 | 通過

ID 取自各正式模型。operationId 對應 invocation.operationRefId，participants 在 source.context 與接收角色，occurrenceId 對應 occurrence.usageId 或圖上的使用 ID，外部 usageId／siteId 見 libraryBinding。sourceId／targetId 取 from、to 或端點 nodeId。比對完整的 activitySemantic、activityHandlers、activityBranches、activityData 或 activityPartitions，並比較圖的節點、邊、Pin 身分、區域成員、handler、例外型別、guard、joinSpec 與指定出口。沒有某欄位的模型不合成虛構 ID。D 的輸入拒絕 x、y、width、height、waypoints、guardPosition、sourcePort、targetPort。比較適用的行為欄位，不要求新舊座標一致。G 另檢查可解析的 SVG 起始標籤及非有限值，特定標記與碰撞由專門測試補強。

合計 15 類對應 17 組案例，另 9 組 handler 結構及 2 組 seq 控制，加上 ordinary/finding5/ordinary-edge-name 的一般邊名稱 approvalRoute 共 29 組、58 份獨立 D 重建與 58 份 Chrome SVG。另驗一般名稱與 guard、端點分離，SVG 含新名。詳見 replay.log、edge-replay.log 及 model-replay-all.log。01–15 均有 Undo／Redo，連續改多個欄位時 Undo 檢查最後一筆，Redo 回到完整最終模型。11 與 13 額外比較復原前後的 geometry。建立、刪除處理器和修改目標不要求 A 與 B 每個實體相同。要求未替換實體保留該有的鍵，且 B 到重建不漂移。

第 10 節要求可由正式模型反覆生成。sourceStale 只能保護原文。即使無完整 PA 反寫，保存的模型獨立產生與 GUI 一致的結果，可支持本表範圍。沒有推論所有任意編輯皆可反編譯。
