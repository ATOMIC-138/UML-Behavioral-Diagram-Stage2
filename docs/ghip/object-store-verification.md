# 6.4、6.5、6.7 物件與資料存放區驗收

以整合版 `dc5a978` 為基準。在沒有 Central Buffer 的活動圖中，兩條物件流可共用同一個具型別節點。六次欄位修改各自只改變預期欄位。JSON 重開與兩種 Fresh Projection 後，四條物件流的 ID、方向、Pin 和節點 ID 均與原圖一致。

## 操作與驗收

1. 在 Activity Diagram 的 PA 對話框分別貼入[測試輸入](object-store/input.json)的 source 及 context，選 Smart。核對 [Write → 物件 → Review → 資料存放區 → Read](object-store/objects-before.json)。
2. 先選 n2，再選 n4。依下表順序逐欄改值，每次移開焦點後確認其餘欄位和原始 PA 的 context 不變。

| 節點 | 名稱 | 型別 | 狀態 | 共用同一節點的入邊與出邊 |
| --- | --- | --- | --- | --- |
| n2 一般物件 | Report copy → Copy | Report → Memo | draft → ready | e4 從 n1.out.draft 接入，e3 接至 n3.in.copy |
| n4 資料存放區 | Archive → Vault | Record → File | open → closed | e2 從 n3.out.result 接入，e1 接至 n5.in.saved |

3. 復原最後一步應顯示 open，重做後應顯示 closed。匯出[編輯後 JSON](object-store/objects-edited.json)，換圖後重新匯入。比較[重開結果](object-store/objects-reopened.json)的 activityData。
4. 依次執行 Smart 和 Structured 重新投影。核對 Copy : Memo、[ready]、«datastore»、Vault : File、[closed]，以及下方兩份 JSON 的 activityData。

| 排版 | 資料 | 圖面 |
| --- | --- | --- |
| Smart | [JSON](object-store/objects-smart.json) | [SVG](object-store/objects-smart.svg) |
| Structured | [JSON](object-store/objects-structured.json) | [SVG](object-store/objects-structured.svg) |

## 實作範圍

一般物件與資料存放區可直接進入 data 路徑。編輯器使用節點本身的欄位更新圖形，不再把修改寫回共用互動定義。物件與控制節點直接相連的簡寫仍使用相容路徑。測試驗證物件型別文字可獨立更改，沒有驗證外部型別庫中的相容關係，也沒有更改相鄰 Pin 的型別。

## 重跑方式

[單元測試](../../tests/activity/objectStore.test.js)包含 6 項，涵蓋三個內建範例、起始節點簡寫、獨立物件和資料存放區。後兩者另測移除 PA、清除狀態及重新指定狀態。[Chrome 測試](../../tests/browser/activity-object-store.cjs)由整合腳本呼叫。從專案根目錄執行前兩行，開發站啟動後在另一個 PowerShell 終端執行最後三行。

```powershell
py -3 scripts/run_checks.py
npm.cmd run dev -- --host 127.0.0.1 --port 5189 --strictPort
$env:GHIP_ACTIVITY_URL = 'http://127.0.0.1:5189/'
$env:CHROME_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
node tests/browser/activity-semantic-integration.cjs
```

型別檢查、102 個測試檔共 1,336 項及建置通過。Chrome 完成 A～E、上述操作及 30 個範例各兩種排版。每種排版有 semantic 3、branches 8、data 3、partitions 7、legacy 9。第 19、20 個範例從 legacy 轉入 data。
