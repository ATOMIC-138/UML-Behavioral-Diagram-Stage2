# 跨組責任查核

## 已重現的共用規則限制 · SHARED_COMPATIBILITY_BLOCKER

1. 教師原文為 “When accepted for AD, use the supplied dependencies. Retain seq and its operand boundaries. Do not impose an extra global barrier.”
2. TaskActivityDiagram--GHIP §5.6、Division of work、Dec 26 Finding 4。原文的前提是已接受為 AD 的 PA。
3. 受測產品 `2e76dcd3fc1b7b8cad1d24e07a635b7b36eb8ad3`，內含官方 `8d9ebb0f20420c80565fbcbbad04d09d2825449f`。
4. [processCompatibility.ts](../../../src/conversion/processCompatibility.ts) 的支援表與替代圖種表、[processDocument.ts](../../../src/conversion/processDocument.ts)、[process-parser.ts](../../../src/conversion/core/language/process-parser.ts)。
5. parseProcess、checkProcessDocument(source, 'AD', {})、checkProcess(source, 'SD')。GHIP 另檢查 ProcessCheck 和 weakSequence。
6. 真實輸入為 `i1 seq i2` 與 `i1 seq (i2 par i3)`。共用 parser 可回傳 seq AST 與各子式位置。
7. seq 的目標清單只有 SD，AD 對應建議為 SD。此規則與有沒有 IUT 資料分開。
8. Inspector 選 AD，貼上上述 PA，context 使用 {}，檢查並嘗試生成。相同字串以 SD 查核。另參見 phase4.test.js 的 inspectWeakOperands。
9. PROCESS_UNSUPPORTED 的實際文字為 “seq is a seq construct. Conversion to a Activity Diagram is not implemented. Try displaying this expression as a Sequence Diagram.”
10. 裸 AD 拒絕，SD 允許。加入[完整表格](PHASE7-WEAK-SEQUENCE.md)後 GHIP Native 和 Inspector 可生成，刪除唯一必要配對報 Incomplete participant dependency，舊圖保留。共用矩陣本身仍維持原規則。
11. GHIP 已實作整次使用位置的 DAG、分支與區域性同步、雙版面、編輯、重開、重投影及 SVG。
12. GHIP_IMPLEMENTATION_GAP 仍包含未涵蓋的弱序複合語法、進階資料與事件層級語意。舊 adapter 不能直接消化一般 seq。只改支援表無法補齊這些行為。
13. 請 R 確認能否以「僅 Assignment 4 Activity generation」表達接受範圍。請 C 協助指出穩定 occurrence、參與者及既有依賴的取用方式，並確認事件粒度。此為詢問，不推定 C 欠缺 API。
14. 若共同接受條件確定，入口改用 R 提供的目標檢查。依 C 的 site／role ID 建一層明確轉接並核對 site、token、序號、範圍。若是 send／receive 細粒度，需要新事件模型，不能把動作對當成事件對。
15. 執行 `npm test -- tests/activity/phase4.test.js tests/activity/phase3Control.test.js tests/activity/phase7.test.js` 及 `node tests/browser/activity-phase6.cjs --phase7`。共同驗證時保留無表拒絕、錯誤配對和 SD 對照。

## 自身缺陷與未確認事項

5.9 的 supportedChain 與 8.2 的本機事件查找都屬 GHIP_IMPLEMENTATION_GAP，已修正。後者在 S4、S5 都存在且 I1 直接查找成功時，僅 iCancel 失敗。刪除所有資料再指責共享層不符合本組對照結果。

檢查 [StationLab](../../../examples/group-c-libraries/LibraryExample.json)、[共享模型](../../../src/shared/libraries/model.ts)、[互動型別](../../../src/shared/interaction/types.ts)、[程序操作](../../../src/shared/libraries/process.ts)、[Activity 綁定](../../../src/activity/libraryBindings.ts) 與 phase4.test.js。U1、U2 已提供 interactionId、conditionId、sites 和個別角色。P2 具 OP1 與 signature。衍生 behavior、ad、具型別集合和圖形使用位置均可直接驗證。對「C 缺少欄位」「跨組必須改 schema」「既有角色可直接代表消息事件相依」的判定均為 INSUFFICIENT_EVIDENCE。沒有證據將其列成 SHARED_DATA_CONTRACT_GAP 或 CROSS_TEAM_INTEGRATION_GAP。
