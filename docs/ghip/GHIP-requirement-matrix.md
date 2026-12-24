# GHIP 作業需求矩陣

依 TaskActivityDiagram--GHIP.docx 第 4 至 9 節，逐列抽取第一欄與 Required result 原文。編號依章節與表格順序，合計 9 + 14 + 14 + 13 + 6 + 12 = 68。原表的 Native、Shared、Draw、Edit 是起點，未直接用作驗收結果。

| 整列狀態 | 筆數 |
| --- | ---: |
| VERIFIED | 50 |
| IMPLEMENTED BUT UNVERIFIED | 0 |
| PARTIAL | 16 |
| MISSING | 2 |
| BLOCKED | 0 |
| 合計 | 68 |

V 表示 VERIFIED，有執行證據。U 表示 IMPLEMENTED BUT UNVERIFIED，有實作但該面向尚無完整測試。P 表示 PARTIAL，僅有子集、一般符號或圖形相容路徑。M 表示 MISSING，缺所需的專用行為。B 代表 BLOCKED。整列依 Required result 判定。一般圖形替代不了專用語意，僅有替代文字或形狀時整列仍可為 MISSING。生成包括從模型投影，未代表所有 PA 語法都支援。儲存的 P 包括只有 layout JSON 能往返的項目。未將部分成功折算為完成率。

## 證據索引

- [整合驗收與 7.1 追加測試](final-integration.md)涵蓋 A、B、C 和 Julie 的成果。各分支交接文件保留當時的測試與限制。
- [第二輪整合驗收](integration-round2.md)涵蓋 9.6、9.7 與既有連線屬性和活動參數的回歸測試。

- A9 涵蓋 [11 項語意與持久化測試](../../tests/activity/structuralLinkActions.test.js)及 [Chrome 驗收](../../tests/browser/activity-structural-link-actions.cjs)。Chrome 透過 `node tests/browser/activity-semantic-integration.cjs --structural-link-actions` 驗證 GUI 建立與編輯、SVG 操作標籤、Undo／Redo、Save Project 重開、Smart／Structured Fresh Projection，以及既有物件流的 Pin ID。GUI 在本機圖或已同步的 Activity 資料圖中，以節點類型開啟操作設定。參照欄位接受本機特徵、關聯與關聯端識別值。
- BC 為 [B+C 整合驗收與交接](bc-integration.md)。9.9 詳見[驗收](streaming-parameters/README.md)。7.5 的本機測試通過，跨組契約未驗，保留 PARTIAL。
- E6 為[情境 E 驗證報告](scenario-e-verification.md)、[分區測試](../../tests/activity/semanticPartitions.test.js)、[Chrome 操作](../../tests/browser/activity-scenario-e.cjs)及 src/activity/semanticPartitions.ts。7.6–7.13 的 V 限本專案已實測的 Required result，含 Station V2 結構庫及本機配置對照。外組 IUT、配置交換、任意混合圖仍待驗收。7.5 的最新綁定範圍見 BC。
- O6 為[物件與資料存放區驗收](object-store-verification.md)。範例 L19、L20、L21 在 Smart 與 Structured 均使用 data 路徑，另以不含 Central Buffer 的圖驗證編輯及重建。


- D6 為[情境 D 驗證報告](scenario-d-verification.md)、[語意測試](../../tests/activity/semanticData.test.js)、[Chrome 操作](../../tests/browser/activity-scenario-d.cjs)及 src/activity/semanticData.ts。相較 A～C 的 12／40／16，6.6、6.10 已驗證，7.4 已驗證，7.5 部分完成。外部集合資料尚無正式綁定契約。

- C6 為[情境 C 驗證報告](scenario-c-verification.md)及 semanticBranches.ts。範圍限支援的控制流分支，複合圖仍需另外驗證。

- NB 為[情境 B 驗證報告](scenario-b-verification.md)。使用本機條件 ID 及型別名稱，尚待正式共用模型確認。

- A6 為[情境 A 驗證報告](scenario-a-verification.md)，涵蓋本機使用位置、GUI、跨工作階段及兩種語意投影。正式 IUT 與事件語法尚待串接。

- S 為 src/activity/ 下的 semanticDocument.ts、semanticIntegration.ts、semanticEditing.ts、semanticGuiEditing.ts、semanticPersistence.ts、semanticProjection.ts，以及 public/activity-lib/editor.js 和 src/ui/ActivityWorkspace.tsx。
- L 為 public/activity-lib/ 下的 pad/builder.js、pad/symbols.js、pad/renderer.js、pad/layout.js、uml-bridge.js、editor.js、model.js。H 為同目錄 hierarchy.js、hierarchy-ui.js 與 src/shared/hierarchy/adapters/activity/。
- P 為 [semanticPersistence.test.js](../../tests/activity/semanticPersistence.test.js)，G 為 [semanticGuiEditing.test.js](../../tests/activity/semanticGuiEditing.test.js)，E 為 [semanticEditing.test.js](../../tests/activity/semanticEditing.test.js)，H 為 [hierarchy.test.js](../../tests/activity/hierarchy.test.js)。
- B 為 [Chrome 整合](../../tests/browser/activity-semantic-integration.cjs) 與 [跨工作階段驗收](../../tests/browser/activity-semantic-persistence.cjs)。A、B2、C、D、F 對應 [ghipScenarios.test.js](../../tests/activity/ghipScenarios.test.js) 的 A、B、C、D、E。
- L 加數字代表 [semanticIntegration.test.js](../../tests/activity/semanticIntegration.test.js) 的 D 組與 Chrome 同順序之有效範例，詳見[實測清單](phase-2c-verification.md)。相關範例只證明所列子功能。— 表示未找到專用驗證，依來源欄核查資料型別與映射。

## 4　Actions, events and references

| ID | 原功能名 | Required result | 語意 | 生成 | 繪製 | GUI | 儲存 | Fresh | 整列 | 測試 | 來源 | 限制與範圍 | 下一步 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 4.1 | Ordinary action | Generate a rounded action node. Keep the interaction ID and occurrence distinct from its displayed text. | V | V | V | V | V | V | VERIFIED | P,B | S | 限普通互動，未涵蓋事件。 | 加入正式 IUT 對照回歸。 |
| 4.2 | Call Behavior Action | Reuse the rake symbol. Retain the invoked behavior and its parameter bindings. | P | V | V | P | P | P | PARTIAL | B,E,L23 | S,L | 有 ref、rake 與呼叫標籤，缺參數綁定。 | 加入參數與被呼叫行為的對照。 |
| 4.3 | Process reference | Native creates a call from ref A. Preserve the target through the editor bridge. Let users navigate and rebind it. | P | P | V | P | P | P | PARTIAL | E,L22 | S,L | 可保留 processId，未整合 GUI 導航與重綁。 | 接上 Process Library 選擇器。 |
| 4.4 | Send Signal Action | Reuse the send shape. Preserve the signal, payload, target and any pins. | V | V | V | V | V | V | VERIFIED | B2,L23,BC | S,L | Signal Reference、Payload、Target 及 Pin ID；改名保留 Object Flow 與速率。 | 交叉驗證外部訊號庫。 |
| 4.5 | Accept Event Action | Preserve the accepted event and its binding. Distinguish the action from a handler attached to a region. | V | V | V | V | V | V | VERIFIED | NB,B2,L23,BC | S,L | 按使用位置保存事件與輸出 Pin，區分區域 Handler。 | 舊圖缺少 Handler 資訊時需來源對照。 |
| 4.6 | Accept Time Event Action | Reuse the hourglass. Keep the time expression and distinguish relative and absolute triggers. | V | V | V | V | V | V | VERIFIED | B2,L23,BC | S,L | 沙漏保留獨立時間運算式與相對、絕對模式。 | 維持舊 after／at 標籤相容。 |
| 4.7 | Raise Exception Action | Project raise with its exception type and value pin. Let the user edit the type and binding together. | V | V | V | V | V | V | VERIFIED | B2,L26,BC | S,L | 型別與 Value Pin 同次改綁，保留 Handler。 | 持續回歸巢狀處理範圍。 |
| 4.8 | Operation call | Use the shared operation and signature fields. Preserve the target operation separately from a call to a behavior. | M | P | P | P | P | M | PARTIAL | L23（一般呼叫） | L | 共用操作資訊尚未成為 AD operation reference。 | 分離 operation 與 behavior 的 ID。 |
| 4.9 | Action labels and parameters | Connect names, guards, arguments, results and behavior information to the shared interaction editor. Keep usage-specific values local. | P | P | P | V | P | P | PARTIAL | B,P | S | 共用名稱與個別標籤可分開，缺 argument、result 綁定。 | 連接參數至共用 Inspector。 |

## 5　Control flow and structured behavior

| ID | 原功能名 | Required result | 語意 | 生成 | 繪製 | GUI | 儲存 | Fresh | 整列 | 測試 | 來源 | 限制與範圍 | 下一步 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 5.1 | Initial node | Generate the correct entry automatically. Preserve the entry of a nested activity. | V | V | V | V | V | V | PARTIAL | E,B,H | S,H | 基本入口及子活動成員可保留，未驗證嵌套入口完整生成。 | 加入多層入口 fresh 驗收。 |
| 5.2 | Flow final | Draw the circle containing an X. A terminated branch must not acquire an outgoing edge to the merge. | V | V | V | V | V | V | VERIFIED | C6,E,P,C | S,L | 三路選擇與平行分支的局部終止皆無出邊。 | 補迴圈混合情境。 |
| 5.3 | Activity final | Use the bullseye where activityFinal governs termination. Keep other final nodes unaffected. | V | V | V | V | V | V | VERIFIED | E,P,C,L28 | S,L | 已驗證兩種 final 的差異和既有 activityFinal 屬性。 | 補上嵌套控制流生成。 |
| 5.4 | Continuation | Connect C or © to the enclosing continuation. Reuse the connector where it remains exposed. | V | V | V | V | V | V | VERIFIED | [驗收](HANDOFF-continuation-binding.md) | S,L | 保存 | 見整合驗收。 |
| 5.5 | Strict sequence | Connect exits to entries for ., strict and >>. Support bare actions and compound operands from the revised parser. | V | V | V | V | V | V | VERIFIED | [驗收](HANDOFF-strict-sequence.md) | S,L | C、© | 見整合驗收。 |
| 5.6 | Weak sequence | When accepted for AD, use the supplied dependencies. Retain seq and its operand boundaries. Do not impose an extra global barrier. | M | M | P | M | M | M | MISSING | — | L | 共用符號不足以表示弱序依賴。 | 與 parser 組確認 seq 的依賴輸入。 |
| 5.7 | Decision | Project alt as guarded choices. Include bypass branches and preserve each operand’s guard. | V | V | V | V | V | V | VERIFIED | [驗收](HANDOFF-decision-bypass.md) | S,L | 的外層延續關係。 | 見整合驗收。 |
| 5.8 | Merge | Reconnect continuing alternatives. A merge must remain distinct from a synchronizing join. | V | V | V | V | V | V | VERIFIED | C6,L6 | S,L | Decision 目標互換後，只有延續路徑進入 Merge，與 Join 分離。 | 補迴圈混合範例。 |
| 5.9 | Parallel branches | Generate the split and synchronization for par. Keep branch membership through edits. | V | V | V | V | V | V | VERIFIED | [驗收](HANDOFF-parallel-branches.md) | S,L | 嚴格順序保留重複動作及複合邊界。 | 見整合驗收。 |
| 5.10 | Explicit fork | Support explicit branch targets. Retain the difference between fork and a complete par structure. | V | V | V | V | V | V | VERIFIED | [驗收](HANDOFF-explicit-fork.md) | S,L | 交換決策分支與旁路目標時保留條件。 | 見整合驗收。 |
| 5.11 | Explicit join | Keep the specified incoming flows and shared join identity. Do not infer pairings just from drawing order. | V | V | V | V | V | V | VERIFIED | C6,L8,L9 | S,L | 兩條具名入邊及 Join ID 在重開、重排後一致。 | 補跨 PA 修訂對照。 |
| 5.12 | Join specification | Preserve join[cond] and display {joinSpec = …}. Keep named incoming edges identifiable after edits. | V | V | V | V | V | V | VERIFIED | C6,C,L9 | S,L | joinSpec 修改、復原、重做、具名入邊、SVG 及雙投影通過。 | 補更長條件的排版測試。 |
| 5.13 | Combined join / fork | Allow one bar to show a join followed by a fork. Preserve the two roles, join condition and outgoing flow identities. | V | V | V | V | V | V | VERIFIED | [驗收](HANDOFF-combined-join-fork.md) | L | 平行分支可交換成員並保持同步。 | 見整合驗收。 |
| 5.14 | Loop control flow | Retain the test, loop back, exit, guard and optional bounds. Edit the loop as a unit. See page 5 for a structured Loop Node. | V | V | V | V | V | V | VERIFIED | [驗收](HANDOFF-loop-control.md) | L | 顯式叉分可重設目標並保留分支識別。 | 見整合驗收。 |

## 6　Data, pins, edges and annotations

| ID | 原功能名 | Required result | 語意 | 生成 | 繪製 | GUI | 儲存 | Fresh | 整列 | 測試 | 來源 | 限制與範圍 | 下一步 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 6.1 | Input pins | Attach each input to its action and retain its identity when the name changes. | V | V | V | V | V | V | VERIFIED | B,P | S | 已驗證輸入 pin 改名及端點。批次改名視為替換。 | 補同名 pin 的 ID 選單。 |
| 6.2 | Output pins | Connect each result to the designated outgoing flow. Keep unused outputs visible. | V | V | V | V | V | V | VERIFIED | B,P | S | 已驗證指定輸出及未使用輸出。 | 補大量輸出時的標籤碰撞測試。 |
| 6.3 | Typed pins and labels | Preserve name, direction, type and side. Keep existing connections when editing a pin. | V | V | V | V | V | V | VERIFIED | B,P,G | S | 直接連線、型別、方向、side 與 ID 已測。 | 擴充多側 pin 的幾何測試。 |
| 6.4 | Object node | Show a typed object separately from an action. Keep shared objects identifiable across flows. | V | V | V | V | V | V | VERIFIED | O6,L19,L20 | S,L | 具型別物件 n2 同時連接 e4、e3，編輯重建後 ID 與 Pin 不變。 | 補混合控制流案例。 |
| 6.5 | Object state | Display [state] apart from the object name and type. Make all three fields editable. | V | V | V | V | V | V | VERIFIED | O6,L19,L20 | S,L | 逐欄編輯名稱、型別、狀態，兩種 SVG 均保留獨立狀態行。 | 外部型別相容性另驗。 |
| 6.6 | Central Buffer Node | Reuse «centralBuffer». Two producers sharing one buffer must not generate two copies. | V | V | V | V | V | V | VERIFIED | D6,L21 | S,L | 兩個具名輸出 ID 共用 queue，Chrome 也另建 Buffer 並實接兩條流。 | 擴充更多來源的佈線測試。 |
| 6.7 | Data Store Node | Preserve «datastore» and the identity of its attached flows. | V | V | V | V | V | V | VERIFIED | O6,D6,L21 | S,L | n4 改名、改型別及狀態後保留 «datastore»、e2、e1 及端點。 | 補混合區域案例。 |
| 6.8 | Activity Parameter Node | Place the typed node on the activity boundary. Bind it to an input, output or other declared parameter. | V | V | V | V | V | V | VERIFIED | [驗收](julie-handoff.md) | L | 同一橫條保留匯合與叉分、條件及出口。 | 見整合驗收。 |
| 6.9 | Control flow | Preserve direction, source and destination when rerouting. Keep control and data connections distinct. | V | V | V | V | V | V | VERIFIED | B,P,E | S | 已驗證控制流重接、方向與物件流分離。 | 延伸至區域端點。 |
| 6.10 | Object flow | Use objectFlows or equivalent bindings. Preserve direct pin links and paths via object nodes independently of control flow. | V | V | V | V | V | V | VERIFIED | D6,B,P | S,L | 支援直接 pin、物件中繼與邊界 ID，改接與刪除不改控制流。 | 擴充其他 legacy 複合圖。 |
| 6.11 | Edge guard | Bind conditions to the intended edge, including else. Keep the guard separate from the edge name. | V | V | V | V | V | V | VERIFIED | C6,B,P,C | S,L | 三路含 else 與名稱分開保存，拒絕重複 else。 | 補跨圖條件 ID 對照。 |
| 6.12 | Edge name | Project ordinary named edges too. The native path already uses edge labels for exceptions. | V | V | V | V | V | V | VERIFIED | B,P | S | 普通命名邊可編輯並重建，未擴充 parser。 | 接入上游命名邊資料。 |
| 6.13 | Edge constraint | Keep constraints separate from names and guards. Reuse existing loop-bound labels. | V | V | V | V | V | V | PARTIAL | D6,B,P,L5 | S,L | 保留名稱、條件、限制及迴圈界限。 | 補同一迴圈邊的混合標註驗收。 |
| 6.14 | Notes and comments | Keep the text and attachment. Shared conversion generates some wrapper notes. Preserve independent user notes too. | V | V | V | V | V | V | VERIFIED | [註解驗收](notes/README.md),L30 | S,L | 共用轉換的 pre、post 與手動附著、獨立註解可一起重開專案及重建。 | 延伸至含區域或 pseudostate 的轉換。 |

## 7　Regions, partitions and SysML notation

| ID | 原功能名 | Required result | 語意 | 生成 | 繪製 | GUI | 儲存 | Fresh | 整列 | 測試 | 來源 | 限制與範圍 | 下一步 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 7.1 | Structured Activity Node | Generate a named container and its members. Preserve nesting, boundary pins and external links. | V | V | V | V | V | V | VERIFIED | [7.1 驗收](HANDOFF-structured-activity.md) | L | 本機資料綁定可保存巢狀成員、邊界 Pin 與內外連線，兩種排版重建通過。 | 跨組交換格式尚待確認。 |
| 7.2 | Structured Loop Node | Retain setup, test, body, test position and loop variables. A back edge alone loses these distinctions. | M | M | P | P | P | M | PARTIAL | L5（一般迴路） | L | 回邊未表示 setup、test、body 與 loop variables。 | 建立 Loop Node 子結構。 |
| 7.3 | Conditional Node | Keep clauses, tests, bodies and result bindings. Distinguish this node from an ordinary decision and merge. | M | M | P | P | P | M | PARTIAL | L4（一般選擇） | L | 無獨立 clause、body 和結果綁定。 | 新增條件子句及輸出。 |
| 7.4 | Expansion Region | Project expansion[mode] on the region. Display and edit iterative, parallel or stream mode. | V | V | V | V | V | V | VERIFIED | D6 | S,L | 已接受的頂層 expansion AST，三種模式及單一動作或 ref 本體。需具型別的 pin。 | 補巢狀與多集合區域。 |
| 7.5 | Expansion Nodes | Draw input and output collection nodes across the boundary. Preserve element and collection bindings. | P | V | V | V | V | V | PARTIAL | D6,BC | S,L | 本機跨界四格、方向、區內元素與區外集合端點可重建；限每區一進一出。 | 取得正式 Collection ID、Element Type ID 雙向映射。 |
| 7.6 | Ordinary lanes | Generate labeled partitions and preserve membership through resizing and reordering. | V | V | V | V | V | V | VERIFIED | E6 | S,L | 依 ID 重排及調寬，成員與流程不變。 | 補區域混合圖 |
| 7.7 | Named groups | Keep group identity distinct from its printed path. Show the parent header over its children. | V | V | V | V | V | V | VERIFIED | E6 | S,L | 同名群組以 ID 區別，父標題跨子欄。 | 補大量群組壓力測試 |
| 7.8 | inlane | Project explicit assignments. Support more than one specified membership where the model supplies it. | V | V | V | V | V | V | VERIFIED | E6 | S,L | 支援多重指定，主格顯示節點，其他同軸成員見 Inspector。 | 增加同軸多重標記 |
| 7.9 | notinlane | Retain exclusions even when they leave the drawing unchanged. Expose excluded lanes in the editor. | V | V | V | V | V | V | VERIFIED | E6 | S,L | 不可見排除仍保存，矛盾指派會回退。 | 串接正式限制來源 |
| 7.10 | Object-derived lanes | Resolve swimlanes[object] from structural bindings. Retain the derivation when objects are renamed. | V | V | V | V | V | V | VERIFIED | E6 | S,L | Station 的 receiverRoleId 與零件 ID 對應，純文字來源無結構保證。 | 驗證外部物件資料 |
| 7.11 | Multiple dimensions | Preserve each dimension and its assignments. A single generated lane per combination is insufficient for editing. | V | V | V | V | V | V | VERIFIED | E6 | S,L | 一或兩軸獨立調整，橫列與直欄交叉定位。 | 評估三軸投影 |
| 7.12 | Nested partitions | Retain parents, child order and membership at each level. The editor bridge currently flattens paths. | V | V | V | V | V | V | VERIFIED | E6 | S,L | 父鏈、同層順序與成員保留，拒絕循環。 | 補深層混合圖 |
| 7.13 | «allocate» partition | Bind the partition to its structural target. Display the stereotype and allow reassignment. | V | V | V | V | V | V | VERIFIED | E6 | S,L | Station 真實零件可更名、改派及移除，初始配置來自本機對照。 | 接正式配置關聯 |

## 8　Interruptible regions and exception handling

| ID | 原功能名 | Required result | 語意 | 生成 | 繪製 | GUI | 儲存 | Fresh | 整列 | 測試 | 來源 | 限制與範圍 | 下一步 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 8.1 | Interruptible region | Use the rounded dashed boundary. Enclose the protected nodes and keep the external handler outside. | P | P | V | P | V | V | PARTIAL | A6,L25 | S,L | 已保存區域 ID、節點集合與區外處理節點，測試涵蓋兩次使用。 | 核對正式輸入與複雜排版的區域範圍。 |
| 8.2 | Event-triggered interrupt | Reuse the accept node and interrupting exit. Bind the event, handler and protected region explicitly. | P | P | V | P | P | P | PARTIAL | A6,A,L25 | S,L | 已綁定本機使用位置、區域、出口及處理節點。PA 的 accept 仍由舊流程建立。 | 串接正式事件紀錄及重用 accept。 |
| 8.3 | Existing edge as interrupt | The editor can mark an edge interrupting. Map the actual triggering use and its region without adding a second edge. | P | V | V | V | V | V | PARTIAL | A6,A | S,L | GUI 重用既有控制流，兩條出口切換後 ID、端點與數量不變。觸發來源使用本機 usageId。 | 以正式 IUT 對照第二次使用及來源版本。 |
| 8.4 | Region-level indicator | When requested by the model or view, show a bolt at the region boundary for a region-wide trigger. Preserve its scope. | P | V | V | V | V | V | PARTIAL | NB | S,L | 指定本機條件後，閃電位於區域端點，無內部來源節點。 | 核對正式 Condition ID 及重複事件。 |
| 8.5 | Noninterrupting accept | Project accept with an ordinary handler flow. Leave the protected work and ordinary exits unmarked. | P | V | V | P | V | V | PARTIAL | NB,B2,L24 | S,L | 普通接收保留 scope、控制流及處理端點。 | 補 GUI 重綁及正式事件對照。 |
| 8.6 | Exception handler | Keep catch, protected action or region, exception type, handler input pin and handler body associated. | P | V | V | P | V | V | PARTIAL | NB,B2,L26,L27 | S,L | 已保存受保護區域、例外邊與具型別的輸入 Pin。 | 確認共用型別 ID 與作用範圍編輯。 |

## 9　Specialized actions and flow properties

| ID | 原功能名 | Required result | 語意 | 生成 | 繪製 | GUI | 儲存 | Fresh | 整列 | 測試 | 來源 | 限制與範圍 | 下一步 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 9.1 | Structural feature actions | Represent read, write, add, remove and clear operations with the selected structural feature, object and value pins. | V | V | V | V | V | V | VERIFIED | A9 | S、L | 保留結構特徵參照與 Pin ID。Read 綁定輸出 Pin，Write／Add／Remove 綁定值輸入 Pin，Clear 綁定物件輸入 Pin。 | — |
| 9.2 | Link actions | Retain create, destroy, read or clear link behavior, association and end bindings. | V | V | V | V | V | V | VERIFIED | A9 | S、L | 適用雙端關聯。Create／Destroy 綁定兩個輸入端，Read 綁定一個輸入端與一個結果端，Clear 綁定關聯與物件輸入 Pin。 | — |
| 9.3 | Other specialized actions | Map the action kinds supplied by the library, including object creation or destruction, value and variable actions. Retain kind, target and typed pins. | M | P | P | P | P | M | PARTIAL | L23（部分動作） | L | 現有 action 種類未涵蓋物件、變數與值。 | 與 library 組列舉 kind 和 typed pin。 |
| 9.4 | Edge weight | Store the weight expression and generate its annotation. A generic constraint field can supply the text placement. | V | V | V | V | V | V | VERIFIED | [權重驗收](edge-weight/README.md) | S,L | 控制流與物件流獨立保存 weight，產生標註並保留條件、限制與端點。 | 已驗證同一條邊的權重、機率與速率。 |
| 9.5 | Selection behavior | Bind the selection behavior to the correct object flow or node and display its reference. | V | V | V | V | V | V | VERIFIED | [驗收](selection-behavior.md) | L | 迴圈條件與界限可一併編輯。 | 見整合驗收。 |
| 9.6 | Transformation behavior | Preserve the transforming behavior and source and result types. Label the affected object flow. | V | V | V | V | V | V | VERIFIED | [第二輪](integration-round2.md) | S,L | 保留轉換參照與型別，驗證與 Selection、Weight、Probability、Rate 和 Streaming 共存。 | — |
| 9.7 | Decision input behavior | Keep the decision’s input computation separate from outgoing guards. Show it beside the decision. | V | V | V | V | V | V | VERIFIED | [第二輪](integration-round2.md) | S,L | 運算式或參照屬於 Decision 節點，Guard 由既有出邊管理。驗證平行成員重排後的重建。 | — |
| 9.8 | Decision input flow | Identify the additional input edge and preserve its decision input role through reconnection. | M | M | M | M | M | M | MISSING | — | L | 缺專用輸入流角色。 | 重接時保留 decision input edge ID。 |
| 9.9 | Streaming parameters and pins | Display and edit streaming on each applicable parameter or pin independently of direction. | V | V | V | V | V | V | VERIFIED | [驗收](streaming-parameters/README.md) | S,L | 活動邊界參數、Call 參數與 Pin 可分別編輯、顯示與重建。 | 跨組格式待確認。 |
| 9.10 | Continuous rate | Preserve «continuous» and any rate or units on the specified model element. | V | V | V | V | V | V | VERIFIED | BC | S,L | Action、Call Pin 與物件流保留 continuous、值及單位。 | 新增邊界參數後另驗適用範圍。 |
| 9.11 | Discrete rate | Preserve «discrete» and any rate or units. Keep this separate from streaming. | V | V | V | V | V | V | VERIFIED | BC | S,L | 同上適用範圍，discrete 與 Streaming 分開保存。 | 新增邊界參數後另驗適用範圍。 |
| 9.12 | Probability | Attach the probability to the designated branch or outcome. Keep its value distinct from a Boolean guard and an edge weight. | V | V | V | V | V | V | VERIFIED | [驗收](../../tests/activity/edgeProbability.test.js) | S | v1宣告支援建立、重綁、方向、型別及專案重開。正式跨組格式待確認。 | 見整合驗收。 |
