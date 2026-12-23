# GHIP 活動圖交接手冊 A–E

**交接結論**　五組教師示範均已通過本機驗收。第 7.6 至 7.13 項已用專案內的模型與編輯器驗證。跨組配置、集合及型別交換仍需正式資料。

## 1　目標、版本與歷程

讓使用者從 PA 與共用記錄產生活動圖，編輯後跨工作階段重開，再由語意重建圖形。驗收以教師 TaskActivityDiagram--GHIP.docx 的 Required result 為準。

使用 [GitHub 儲存庫](https://github.com/zty0508/UML-Behavioral-Diagram-Stage2) 的 `ghip/complete-activity-diagram`。E 開發分支為 `ghip/scenario-e-partitions`。從已整合的共享分支繼續開發。

- Phase 2C eaecaa3 打下語意基礎。A、B、C 分別整合於 55edc23、800481b、8f2e4c7。
- D 實作 53e01a6、adbb6cf，測試 a23f16b，文件 3cb8673，整合 3a55fa2。
- E 語意與保存 cfeda3d，編輯與結構庫 2d26d29，測試 93c26f4。

## 2　五組示範與驗收邊界

- [A 中斷出口](scenario-a-verification.md)　兩條出口中只有指定邊中斷，重開與重建後仍能區分。正式事件來源待核對。
- [B 巢狀區域](scenario-b-verification.md)　保護範圍、處理器與折疊可復原。條件及例外型別仍需共用 ID。
- [C 分支與匯合](scenario-c-verification.md)　守衛、決策出口、joinSpec 與終止節點可重建。完整流程交換仍待外組驗收。
- [D 資料與擴展](scenario-d-verification.md)　共用緩衝區、跨界集合與三種模式已驗證。7.5 仍缺各輸入輸出集合 ID、方向與 pin 的對應、元素型別 ID。
- [E 分區活動](scenario-e-verification.md)　兩維度、巢狀分區、排除與配置可編輯。重排與結構改名後，兩次投影均保留原 ID。

> 示範時先在 BDD 載入 Station，再選 Activity Diagram 的 Partitioned activity。移動 Finance，改名 Billing，將 R1 改名 orderSensor。重開後核對 «allocate»、兩軸成員及排除清單。詳細步驟見[五組驗收紀錄](GHIP-five-scenario-acceptance.md)。

## 3　分區模型、投影與編輯

PA 仍由原解析器處理。public/activity-lib/pad/builder.js 保留分區樹與指派，uml-bridge.js 在扁平化之前交給 src/activity/semanticPartitions.ts。原有 semantic、handlers、branches、data 與 legacy 路徑繼續使用。

**成員**　plan 保存維度、父子 ID 與順序。lanes 為解析後的成員，explicit 為明確指派，excluded 保留看不見的禁入條件。調寬及欄內移動不改成員，跨欄改派需通過排除檢查。拒絕循環與仍有依賴的刪除。同軸多重成員以主格定位，其餘見 Inspector。

**結構**　partitionExample.ts 提供本機 Company 群組及初始配置，Station V2 的零件帶有 ID、種類、擁有者和型別。Object partitions 用 receiverRoleId 導出泳道。配置以模型與零件 ID 解析。ActivityWorkspace.tsx 接到目前結構庫，改名會更新共用零件。未解析 ID 不依同名自動改派。

**保存**　semanticIntegration.ts、semanticPersistence.ts 將 activityPartitions v1 放進 v2 文件。JSON、Smart Open、瀏覽器、專案與 Named Views 均有測試。Fresh 由已編輯的 graph 重建，不依賴原 PA 或舊座標。完整跨庫編輯請開專案，單份 JSON 僅帶目標快照。

**顯示**　editor.js 管理 Inspector 與歷史，model.js 和 pad/renderer.js 排列橫列、直欄及父標題。一般圖支援一至兩軸。更多維度、迴圈與區域混合圖尚未完整驗收。

## 4　安裝、啟動與重跑

在儲存庫根目錄用 PowerShell 執行。最後兩行另開終端，依安裝位置調整 Chrome 路徑。

~~~
npm.cmd ci
py -3 scripts/run_checks.py
npm.cmd run dev -- --host 127.0.0.1 --port 5187 --strictPort
$env:CHROME_PATH='C:\Program Files\Google\Chrome\Application\chrome.exe'
node tests/browser/activity-semantic-integration.cjs
~~~

以 tests/activity/semanticPartitions.test.js 查語意案例，以 tests/browser/activity-scenario-e.cjs 查隔離工作階段操作。模型、畫面與 SVG 可從[驗證報告](scenario-e-verification.md)取得。

## 5　實測與作業缺口

基線 100 檔、1,301 項，E 版 101 檔、1,330 項，兩次皆零失敗。TypeScript 與正式建置通過，Vite 仍提示部分區塊大於 500 kB。Chrome 由 22 組增至 23 組，未觀察到未捕捉例外。兩版均完成 30 個 PA 範例各兩種版面。

每種版面目前有 semantic 3、branches 8、partitions 7、data 1、legacy 11。原有 18 個 legacy 中有 7 個改用分區語意。其餘相容圖只計入生成與下載。

[完整 68 項需求矩陣](GHIP-requirement-matrix.md)保留原編號、名稱及要求。VERIFIED 由 15 增至 23，PARTIAL 從 39 降至 32，MISSING 從 14 降至 13。IMPLEMENTED BUT UNVERIFIED 與 BLOCKED 均為 0。

**尚未實作的 13 項**　5.6 弱順序、6.8 活動參數節點、9.1 結構特徵動作、9.2 連結動作，以及 9.4–9.12 的邊權重、選擇與轉換行為、決策輸入行為與流程、串流參數和 pin、連續與離散速率、機率。

## 6　下一階段建議

- 優先取得正式 IUT 樣本。與 Structure、Process、Condition Library 負責人核對版本、ID、引用方向、改名與缺失處理。先打通 7.5 及 7.13 外部配置，再回測 A–E。
- 依矩陣補第 4 節動作和參數、第 5 節弱順序與控制流、第 6 節活動參數及物件流。從可單獨重建的例子開始。
- 補 7.1–7.3 結構節點、迴圈與條件子句，再驗第 8 節事件、中斷區與例外處理的混合圖。
- 第 9 節分批加入專用動作與 SysML flow properties，為每個屬性建立保存、編輯及重建證據。

**可直接交給下一位開發者的提示詞**

> 從最新遠端 ghip/complete-activity-diagram 建立獨立分支。先讀教師原稿、A–E 交接、矩陣與 SHARED_RECORD_SPEC，重跑基線。優先核對正式 IUT、集合與型別記錄，完成 7.5 雙向 pin 綁定並驗證結構配置。若契約未到，記錄缺欄並先做 6.8。保留既有語法和其他人的提交，以隔離 Chrome、兩種重新投影和 60 次版面測試驗收，再更新矩陣與交接。
