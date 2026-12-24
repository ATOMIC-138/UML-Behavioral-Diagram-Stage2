# GHIP 整合後的 22 項待辦清單

依[需求矩陣](GHIP-requirement-matrix.md)逐列核對。68 項中，46 項已驗證、18 項部分完成、4 項尚未實作。詳見[整合驗收](final-integration.md)。

## 建議順序

1. 另行評估 7.1 的遠端分支 `ghip/structured-activity-nodes`（`9390caf`），尚未納入本輪。
2. 沿用 6.8 宣告驗證 9.9 的活動參數 Streaming，並確認跨組參數格式及 7.5 的集合與元素型別 ID。
3. 補 5.6、9.6～9.8。同步確認事件、條件、操作與例外型別的跨組識別。

## 第 4 節（4 項）

| 編號 | 需求 | 狀態 | 現況 | 下一步 |
| --- | --- | --- | --- | --- |
| 4.2 | Call Behavior Action | 部分完成 | 有 ref、rake 與呼叫標籤，缺參數綁定。 | 加入參數與被呼叫行為的對照。 |
| 4.3 | Process reference | 部分完成 | 可保留 processId，未整合 GUI 導航與重綁。 | 接上 Process Library 選擇器。 |
| 4.8 | Operation call | 部分完成 | 共用操作資訊尚未成為 AD operation reference。 | 分離 operation 與 behavior 的 ID。 |
| 4.9 | Action labels and parameters | 部分完成 | 共用名稱與個別標籤可分開，缺 argument、result 綁定。 | 連接參數至共用 Inspector。 |

## 第 5 節（2 項）

| 編號 | 需求 | 狀態 | 現況 | 下一步 |
| --- | --- | --- | --- | --- |
| 5.1 | Initial node | 部分完成 | 基本入口及子活動成員可保留，未驗證嵌套入口完整生成。 | 加入多層入口 fresh 驗收。 |
| 5.6 | Weak sequence | 尚未實作 | 共用符號不足以表示弱序依賴。 | 與 parser 組確認 seq 的依賴輸入。 |

## 第 6 節（1 項）

| 編號 | 需求 | 狀態 | 現況 | 下一步 |
| --- | --- | --- | --- | --- |
| 6.13 | Edge constraint | 部分完成 | 保留名稱、條件、限制及迴圈界限。 | 補同一迴圈邊的混合標註驗收。 |

## 第 7 節（4 項）

| 編號 | 需求 | 狀態 | 現況 | 下一步 |
| --- | --- | --- | --- | --- |
| 7.1 | Structured Activity Node | 部分完成 | 有區域框及階層，缺結構節點完整邊界語意。 | 保存巢狀區域、邊界 pin 和外部連結。 |
| 7.2 | Structured Loop Node | 部分完成 | 回邊未表示 setup、test、body 與 loop variables。 | 建立 Loop Node 子結構。 |
| 7.3 | Conditional Node | 部分完成 | 無獨立 clause、body 和結果綁定。 | 新增條件子句及輸出。 |
| 7.5 | Expansion Nodes | 部分完成 | 本機跨界四格、方向、區內元素與區外集合端點可重建；限每區一進一出。 | 取得正式 Collection ID、Element Type ID 雙向映射。 |

## 第 8 節（6 項）

| 編號 | 需求 | 狀態 | 現況 | 下一步 |
| --- | --- | --- | --- | --- |
| 8.1 | Interruptible region | 部分完成 | 已保存區域 ID、節點集合與區外處理節點，測試涵蓋兩次使用。 | 核對正式輸入與複雜排版的區域範圍。 |
| 8.2 | Event-triggered interrupt | 部分完成 | 已綁定本機使用位置、區域、出口及處理節點。PA 的 accept 仍由舊流程建立。 | 串接正式事件紀錄及重用 accept。 |
| 8.3 | Existing edge as interrupt | 部分完成 | GUI 重用既有控制流，兩條出口切換後 ID、端點與數量不變。觸發來源使用本機 usageId。 | 以正式 IUT 對照第二次使用及來源版本。 |
| 8.4 | Region-level indicator | 部分完成 | 指定本機條件後，閃電位於區域端點，無內部來源節點。 | 核對正式 Condition ID 及重複事件。 |
| 8.5 | Noninterrupting accept | 部分完成 | 普通接收保留 scope、控制流及處理端點。 | 補 GUI 重綁及正式事件對照。 |
| 8.6 | Exception handler | 部分完成 | 已保存受保護區域、例外邊與具型別的輸入 Pin。 | 確認共用型別 ID 與作用範圍編輯。 |

## 第 9 節（5 項）

| 編號 | 需求 | 狀態 | 現況 | 下一步 |
| --- | --- | --- | --- | --- |
| 9.3 | Other specialized actions | 部分完成 | 現有 action 種類未涵蓋物件、變數與值。 | 與 library 組列舉 kind 和 typed pin。 |
| 9.6 | Transformation behavior | 尚未實作 | 無轉換與前後型別。 | 保存 transformation ID 和型別。 |
| 9.7 | Decision input behavior | 尚未實作 | decision 計算與 guard 未區分。 | 定義 decision input behavior。 |
| 9.8 | Decision input flow | 尚未實作 | 缺專用輸入流角色。 | 重接時保留 decision input edge ID。 |
| 9.9 | Streaming parameters and pins | 部分完成 | Pin 與 Call 參數可獨立切換 Streaming。 | 補 6.8 的活動邊界參數 Streaming 編輯與重開。 |
