# AFO Phase 0 — Shared Foundation & Parallel Development Setup

## 0. Repository Information

AFO Shared Repository:
https://github.com/YiTongLin0721/UML-Behavioral-Diagram-Stage2.git

Official Upstream:
https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2.git

Local Workspace:
C:\Users\USER\Desktop\AFO-SD-Project

Current Member: O1

Current Role: AFO Foundation Architect

Platform: Windows / PowerShell / VS Code / Codex

使用 npm.cmd 避免 Windows PowerShell npm.ps1 execution policy 問題。

## 1. Objective

你是 AFO Sequence Diagram 作業的 Foundation Architect。

本階段負責建立 A、F、O 三組共同的 Repository 架構、資料契約、開發規範及平行開發環境。

目標是讓九位成員及各自的 AI Agent 在 Foundation 完成後，可以獨立完成所屬功能，不需要頻繁交換進度、等待其他組完成或反覆協調資料格式。

本階段不是完成所有 SD 功能，而是建立足以支援後續獨立開發的共同基礎。

優先考慮：

- Independent development
- Minimal communication overhead
- Shared contract consistency
- Minimal merge conflicts
- Reuse existing implementation
- Regression prevention
- Reproducible verification

除非遇到真正的重大 blocker，否則持續執行本階段所有工作，不需要每完成一個小步驟就等待使用者確認。

## 2. Assignment Source

讀取工作區中的：

TaskSequenceDiagram--AFO.docx

若檔案位於其他目錄，搜尋工作區內的相同文件。

若無法直接讀取 DOCX，可使用本機 Python ZIP/XML 或其他現有工具擷取完整內容。

以老師原始文件為最高依據。

完整涵蓋：

- 第 2–5 頁：Feature Inventory
- 第 6 頁：Model / Projection Requirements
- 第 7 頁：Acceptance Tests and Deliverables
- 第 8 頁：Existing Implementation and Source Locations

不得將前一次 Task 5 的 Graphical Editing Infrastructure 誤認為本次作業。

本次作業為：

Generate and Edit Complete Sequence Diagrams

Parser 組負責：

- Grammar recognition
- Compatibility diagnostics

AFO 負責：

- SD model
- Projection
- Layout
- Rendering
- Interactive editing
- Persistence
- Regeneration

需與 IOD 組共用 SD 實作，使 inline SD 可以使用相同功能。

本次不包含：

- Cross-diagram conversion
- Simulation
- Trace checking
- Timed verification
- Reimplementing parser grammar recognition

若老師原始文件不存在或無法完整讀取，停止正式 Foundation 設計並回報 blocker，不得自行猜測作業要求。

## 3. Repository Baseline

檢查：

- git status
- git remote -v
- git branch -avv
- git log
- git ls-remote

確認 origin 是：
https://github.com/YiTongLin0721/UML-Behavioral-Diagram-Stage2.git

確認 upstream 是：
https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2.git

若 upstream 尚未設定，可新增正確的 upstream remote。

Fetch 必要遠端。

確認：

- Official upstream main SHA
- Origin main SHA
- Current local HEAD
- Existing remote branches
- Origin / upstream divergence
- Working tree status

若 origin main 只是落後官方 main，且沒有獨有修改，可使用最新 upstream main 作為 Foundation 的基準。

不必為此直接修改或推送 origin main。

若 origin 有獨有的重要修改、分支分歧、不明變更或未提交的使用者工作，保留現有內容並說明。

不得自行 reset、force push、覆蓋或丟棄任何既有工作。

保留已整合的其他 Task 功能。

特別確認：

- AFI Task 3 hierarchy integration
- EOT Task 5 graphical editing infrastructure
- Existing AD / SD / SMD functionality
- Existing shared model and editor services

Repository 可能已存在：

- .group
- GROUPCTL.md
- AGENTS.md

若存在，先閱讀並保留有效規範。

不得擅自初始化 groupctl、沿用舊組別身分或覆蓋既有協作設定。

記錄正式 Baseline Commit SHA。

從安全且已確認的共同基準建立本機分支：

chore/afo-foundation

若已有同名分支，先檢查其內容，不得覆蓋。

## 4. Baseline Inventory Review

閱讀目前 SD 的：

- Native Pretty SD projection
- Shared SD builder
- Parser integration
- Model records
- Interaction Library
- Condition Library
- Structure Library
- Interaction Usage Table
- Editor
- Renderer
- Layout
- Persistence
- Shared interaction services
- Hierarchy navigation
- Existing graphical editing services
- Existing tests and fixtures

優先檢查老師文件所列區域：

- src/sequence/pretty/
- src/sequence/editor/
- src/sequence/renderer/
- src/sequence/layout/
- src/sequence/persistence/
- src/conversion/
- src/ui/SequenceWorkspace.tsx
- src/ui/InteractionEditor.tsx
- src/shared/interaction/

實際路徑以目前 Repository 為準。

依老師 Inventory 逐列記錄：

- Feature name
- Generation
- Structured model support
- Rendering
- Direct editing
- Persistence
- Regeneration
- Existing implementation
- Missing requirements
- Source locations
- Existing test evidence

區分老師文件描述的舊版本與目前實際版本。

已完成的功能只需要保留及驗證，不要重新開發。

不可僅根據函式名稱、檔案名稱或 README 宣稱功能完成。

## 5. Fixed Work Allocation

本次採用功能模組垂直分工，而非將 Model、Renderer、Editor 分給不同組。

每位成員負責所屬功能的完整生命週期：

Model → Projection → Layout → Rendering → Editing → Persistence → Regeneration → Tests

### Group A — Core SD & Combined Fragments

A1 — Lifelines and Messages

- Participant lifelines
- Actor / boundary / control / entity / database
- Object instance and type
- Synchronous call
- Asynchronous call
- Asynchronous signal
- Reply / return
- Self-message
- Create / destroy
- Found / lost

Branch:

feature/a1-lifelines-messages

A2 — Combined Fragment Operators

- alt
- opt
- par
- loop
- break
- critical
- neg
- assert
- ignore
- consider
- Operator attributes
- Operand guards

Branch:

feature/a2-fragment-operators

A3 — Sequencing and Coregion

- strict
- seq
- Loop bounds
- Operand ordering
- Dividers
- Nested fragments
- Empty operands
- Ref-only operands
- Coregion

Branch:

feature/a3-sequencing-coregion

### Group F — Interaction & Hierarchy

F1 — Interaction Definition

- sd name frame
- Formal parameters
- Message labels
- Message guards
- Signatures
- Arguments
- Results
- Shared interaction editor integration

Branch:

feature/f1-interaction-definition

F2 — Interaction Use and Hierarchy

- Interaction use / ref
- Ref inside operand
- Per-use lifeline mapping
- Formal-to-actual bindings
- Return destinations
- Expand
- Collapse
- Navigate

Branch:

feature/f2-reference-hierarchy

F3 — Occurrence and Execution Infrastructure

- Stable occurrence identity
- Independent send occurrences
- Independent receive occurrences
- Activation bars
- Nested executions
- Overlapping executions
- Execution start
- Execution finish

Branch:

feature/f3-occurrence-execution

### Group O — Advanced SD Notation

O1 — GeneralOrdering and Gates

- GeneralOrdering
- Formal gates
- Actual gates
- Gate matching
- Gate message connections
- Endpoint selection
- Endpoint reconnection

Branch:

feature/o1-ordering-gates

O2 — Time and Duration

- Time observation
- Time constraint
- Duration observation
- Duration constraint
- Time expressions
- Bounds and units
- Occurrence attachments

Branch:

feature/o2-time-duration

O3 — Invariants and Annotations

- StateInvariant
- Continuation
- General constraints
- Explanatory notes
- Annotation attachments
- Creation, editing and deletion

Branch:

feature/o3-invariants-constraints

### Shared Responsibilities

所有組別共同遵守：

- Stable identity
- Structured model
- Shared contract
- Correct scope
- Correct operand membership
- Layout / semantic separation
- Persistence
- Regeneration
- Automated tests
- Existing functionality preservation

若個別功能已由現有程式或其他模組完整實作，直接重用並驗證，不要求重複實作。

若發現分工重疊，Foundation 階段應明確定義共同入口與責任邊界，而不是讓後續成員反覆協調。

## 6. Shared Contract

根據現有資料結構建立最小且可執行的共用契約。

優先重用：

- Existing model
- Existing libraries
- Existing types
- Existing utilities
- Existing parser interfaces
- Existing graphical editing services
- Existing interaction editor
- Existing hierarchy services

不得建立不必要的平行 Model 或第二套 SD Editor。

共同契約必須涵蓋以下內容。

### 6.1 Identity

- Interaction definition identity
- Interaction usage identity
- Participant identity
- Lifeline identity
- Message usage identity
- Send occurrence identity
- Receive occurrence identity
- Frame identity
- Operand identity
- Ref usage identity
- Execution identity
- Gate identity
- Annotation identity

Stable identity 不得依賴：

- Mutable row index
- Display name
- Current array position
- Current graphical coordinates

同一 reusable interaction 出現多次時，必須保留獨立 usage identity。

Send 和 Receive 必須可以獨立識別。

插入、刪除或移動其他元素時，不得造成原有 attachment 指向錯誤的 occurrence。

### 6.2 Ordered Structure

統一表示 operand 中的：

- Messages
- Nested fragments
- Interaction references
- Annotations
- Other legal structured elements

保留：

- Ordered contents
- Parent identity
- Scope
- Operand membership
- Nested structure

不得僅以 message ID list 表示完整 operand。

同一 ref 出現多次時，必須可以保留不同的 participant bindings、arguments 和 return destinations。

### 6.3 Endpoint and Attachment

定義共用的 endpoint reference、attachment reference 及 resolver。

支援適用的：

- Send occurrence
- Receive occurrence
- Lifeline
- Frame
- Operand
- Gate
- Execution boundary
- Legal annotation target

Model references 與 graphical coordinates 必須分離。

所有使用 endpoint 的模組應重用共同 resolver，避免各自建立不相容的端點識別機制。

### 6.4 Projection

定義各 feature module 如何：

- Consume parsed equation
- Consume associated model records
- Resolve library definitions
- Resolve interaction usages
- Produce structured SD records
- Preserve identity and scope
- Register generated elements

不得要求使用者在生成後手動畫出缺少的必要元素。

不得將跨 Diagram Conversion 作為 Native SD Generation 的必要前提。

### 6.5 Layout

定義：

- Stable identity to geometry lookup
- Endpoint coordinate resolution
- Frame geometry
- Lifeline geometry
- Attachment recalculation
- Layout invalidation
- Label and annotation placement
- Hierarchy expansion / collapse behavior

移動圖形位置不得意外修改 model meaning。

移動 label 不得改變 attachment target。

### 6.6 Rendering and Hit Testing

定義：

- Feature renderer extension
- Selectable targets
- Hit testing
- Endpoint selection
- Rendering order
- SVG export integration

優先沿用既有 SVG primitives 和 renderer。

不得建立第二套獨立的 Sequence Diagram renderer。

### 6.7 Editing

定義：

- Feature creation
- Selection
- Property editing
- Endpoint reconnection
- Deletion
- Semantic / layout edit classification
- Shared model synchronization
- Dependency handling

區分：

- Editing a reusable definition
- Editing an individual usage
- Editing graphical placement

修改單一 usage 不得意外修改其他 usage。

修改 shared definition 時，應依現有模型規則影響其 usages。

### 6.8 Persistence and Regeneration

定義：

- New structured record storage
- Save
- Load
- Backward compatibility
- Regeneration
- Stable identity preservation
- Reference integrity

刪除 target 時，必須明確處理 dependent references。

不得僅將新功能存為畫面上的文字或座標。

不得將畫面 layout 當作唯一的 model source。

## 7. Executable Foundation

不能只建立 Markdown 文件或空資料夾。

必須提供後續功能可直接使用的最小可執行基礎。

視現有架構需要建立或重用：

- Shared types / schemas
- Stable identity utilities
- Endpoint / attachment resolver interfaces
- Feature registration or extension interfaces
- Persistence extension mechanisms
- Shared fixtures
- Test helpers
- Contract validation tests

實際設計應依現有架構決定。

如果現有程式已具備某項能力，直接重用。

不要為了追求模組化而重寫整個 SD Editor。

共用核心檔案應在本階段完成必要的 extension points，讓後續個別功能盡可能在自己的 module 中實作。

若需要修改集中式 registry，優先提供可分離的 registration modules，或事先保留明確的整合入口。

若無法在不進行大規模重構的情況下完全避免共用檔案修改，應記錄明確的 ownership 和 integration procedure。

不得使用空函式、假資料或未接線的介面宣稱功能已完成。

Foundation 只負責共同基礎，不應提前完成其他成員全部功能。

## 8. Independent Development Support

建立能讓各成員獨立開發的 fixtures、test helpers 與必要的 contract implementations。

例如：

O1 可以使用符合共同契約的 occurrence fixture 測試 GeneralOrdering，而不需要等待 F3 完成全部 Activation 功能。

O2 可以使用相同 endpoint resolver 測試時間及持續時間功能。

O3 可以使用共同 attachment resolver 測試 annotations。

F2 可以使用符合共同契約的 operand fixtures 測試 ref。

A3 可以使用共同 occurrence 和 operand records 測試 Coregion。

所有 fixtures 必須符合正式 Model Contract。

測試替身不得成為正式產品的假實作。

### Parser Dependency

若新版 Parser 尚未完成：

- 不自行重寫 Parser。
- 使用符合已確認 parser contract 的 parsed-record fixtures。
- 將未確認的 Parser Integration 明確標記為 pending。
- 不得宣稱最終 PA Generation 已完成。

若 Parser Contract 尚未確定，明確記錄需要一次性確認的欄位。

不得自行猜測為正式介面。

### IOD Dependency

檢查現有 IOD integration interfaces。

提供可供 Inline SD 重用的 SD projection / editor integration boundary。

不建立另一套專用 Inline SD implementation。

若 IOD 尚未完成，記錄 integration contract 及待驗證項目。

### Contract Change Policy

Foundation 發布後，共用契約原則上凍結。

個別成員不得自行修改 shared contract 以符合自己的局部實作。

一般功能依賴可以留到 Integration 階段。

只有會使多個模組無法正確開發的重大契約問題，才需要提前協調。

## 9. File Ownership and Directory Structure

建立：

docs/afo/FILE_OWNERSHIP.md

明確列出：

- Foundation-owned files
- Group A-owned modules
- Group F-owned modules
- Group O-owned modules
- Individual feature-owned modules
- Shared files requiring final integration

目標是降低 merge conflicts。

建議目錄方向：

docs/afo/

src/sequence/contracts/

src/sequence/features/core/

src/sequence/features/fragments/

src/sequence/features/interaction/

src/sequence/features/hierarchy/

src/sequence/features/occurrences/

src/sequence/features/ordering/

src/sequence/features/gates/

src/sequence/features/timing/

src/sequence/features/annotations/

tests/afo/group-a/

tests/afo/group-f/

tests/afo/group-o/

tests/afo/integration/

fixtures/afo/

上述路徑為建議，不是強制要求。

若現有 Repository 已有適合的模組架構，應優先沿用。

不得建立大量沒有用途的空資料夾。

共用入口檔案的修改應儘可能在 Foundation 完成。

後續各成員原則上只修改自己負責的模組、測試、fixtures 及文件。

若功能必須修改共享檔案：

- 使用最小且可合併的變更。
- 不重寫其他功能。
- 記錄必要的 integration changes。
- 不自行改變已凍結的 shared contract。
- 不刪除其他組的有效實作。

特別處理可能產生衝突的：

- svgEditor.js
- editorState.js
- sequenceSvgRenderer.js
- adapter.js
- SequenceWorkspace.tsx
- Persistence entry points
- Central registries

## 10. Required Documentation

建立或更新：

AGENTS.md

docs/afo/ASSIGNMENT.md

docs/afo/WORK_ALLOCATION.md

docs/afo/BASELINE_INVENTORY.md

docs/afo/SHARED_CONTRACT.md

docs/afo/FILE_OWNERSHIP.md

docs/afo/INTEGRATION_GUIDE.md

docs/afo/ACCEPTANCE_MATRIX.md

docs/afo/FOUNDATION_SETUP.md

docs/afo/DEVELOPMENT_PROMPT.md

### ASSIGNMENT.md

記錄老師完整作業範圍、必要功能、驗收要求及排除項目。

### WORK_ALLOCATION.md

記錄 A、F、O 三組與九位成員的分工及指定分支。

### BASELINE_INVENTORY.md

記錄目前實際程式碼的功能完成程度、缺口、來源位置及測試證據。

### SHARED_CONTRACT.md

記錄正式共用資料契約、types、interfaces、identity、endpoint、scope、projection、layout、editing、persistence。

包含實際可使用的程式碼範例及對應 source locations。

### FILE_OWNERSHIP.md

記錄各成員可修改的模組、共用入口及整合規則。

### INTEGRATION_GUIDE.md

記錄：

- Personal feature branch workflow
- Group integration workflow
- AFO final integration workflow
- Merge conflict handling
- Parser integration
- IOD integration
- Test execution
- Final delivery requirements

### ACCEPTANCE_MATRIX.md

涵蓋老師 Inventory 的所有列。

分別記錄：

- Generation
- Direct Editing
- Regeneration
- Test or Example
- Status
- Known Limitation

### FOUNDATION_SETUP.md

保存本次 Foundation Setup 的完整指令及正式架構決策。

讓後續 AI Agent 可以直接從 Repository 取得 Foundation 原文，不需要依賴先前 ChatGPT 對話。

### DEVELOPMENT_PROMPT.md

建立一份所有九位成員皆可使用的完整自主開發指令。

只需要指定：

- Member ID
- Repository URL
- Foundation SHA
- Assigned branch

指令必須包含：

1. Environment setup
2. Repository and branch verification
3. Assignment and contract review
4. Independent implementation
5. Automated verification
6. Feature acceptance report
7. Commit and push
8. Final delivery report

要求各成員 AI 持續執行完整流程，不需要每階段等待確認。

只在真正重大 blocker 時停止。

### AGENTS.md

保留原有 AGENTS.md 的有效規則，不得直接覆蓋。

必須讓後續 AI Agent 能自行取得：

- 作業目標
- 成員分工
- 共用契約
- 檔案責任範圍
- 開發流程
- 測試方式
- Commit 規範
- 完成條件
- 禁止操作

所有必要資訊集中於 Repository 文件。

不得要求每位成員頻繁傳送進度或等待其他組確認非必要細節。

## 11. Acceptance Tests

建立老師六項驗收案例的可重現測試計畫。

### Case 1 — Sequencing

i1 seq (i2 par i3)

驗證：

- Complete parallel fragment as right operand
- No unintended strict boundary
- Comparison with (i1 seq i2) strict i3
- Other legal strict spellings

### Case 2 — Operand Guards

i1 alt[g1,g2] i2 alt[g3] i3

驗證：

- Change only g3
- Preserve g1 and g2
- Preserve each message guard
- Test an unguarded operand

### Case 3 — Repeated Interaction Uses

ref Pay alt ref Pay

驗證：

- Different participant bindings per use
- Expand one reference
- Edit its bindings
- Collapse
- Save and reopen
- Preserve independent bindings

### Case 4 — GeneralOrdering and Stable Identity

i1 >> i2 >> i1

驗證：

- Attach GeneralOrdering from send of i2 to final receipt of i1
- Insert another message before them
- Preserve both original endpoints
- Edit endpoints
- Save, reopen and regenerate

### Case 5 — Asynchronous Call versus Signal

使用兩個外觀及 label 相同的 open-arrow messages。

驗證：

- Distinct structured message kinds
- Preserve operation identity
- Preserve signal identity and payload
- Recover correct kinds in property dialogs after regeneration

### Case 6 — Dense Interaction

包含：

- Gate
- Nested executions
- Timed interval
- StateInvariant
- Note
- Nested reference

驗證：

- Initial layout
- Lifeline reorder
- Ref expansion
- Attachment recalculation
- Editor display
- Exported SVG
- Save / reopen / regenerate

### Acceptance Procedure

每個正式驗收案例應：

1. Start from valid PA and associated model records.
2. Start without saved layout.
3. Generate structured SD records.
4. Generate readable diagram layout.
5. Inspect rendered result.
6. Edit generated elements.
7. Save.
8. Reopen.
9. Regenerate.
10. Create equivalent elements directly in the editor.
11. Compare identities, properties and relationships.

Foundation 階段可以先建立測試計畫、共用 fixtures、test helpers 及目前可執行的 contract tests。

尚未完成的功能標記 PENDING。

不得將 Foundation Tests 當成所有功能的完成證據。

## 12. Validation

先記錄未修改前的 baseline 測試結果。

執行現有專案適用的：

npm.cmd ci

npm.cmd run typecheck

npm.cmd test

npm.cmd run build

git diff --check

完成 Foundation 修改後，再執行完整驗證。

新增並執行 Shared Contract Tests。

至少驗證適用的：

- Stable identity preservation
- Repeated interaction usages
- Independent send / receive identity
- Ordered operand contents
- Endpoint resolution
- Attachment integrity
- Persistence compatibility
- Feature extension compatibility

記錄：

- Baseline test count
- Foundation test count
- Passed tests
- Failed tests
- Skipped tests
- Build results
- Existing warnings
- New warnings

若發現既有失敗，區分 baseline failure 與 Foundation regression。

不得忽略新造成的 regression。

不得擅自升級 dependencies、執行 npm audit fix 或修改 package-lock 來掩蓋問題。

若需要新增 dependency，先確認必要性及對現有系統的影響。

若有可用 Browser Automation 或 Edge CDP，可執行必要的 Foundation smoke tests。

不要將未執行的瀏覽器測試標記為 PASS。

## 13. Branch Preparation

正式分支架構如下。

### Final Delivery

main

用途：正式交付。

### AFO Integration

integration/afo-sd

用途：A、F、O 三組最終整合及驗收。

### Foundation

chore/afo-foundation

用途：共同架構、共用資料契約、開發規範。

### Group Integration Branches

group/a-sd

group/f-sd

group/o-sd

### Individual Feature Branches

feature/a1-lifelines-messages

feature/a2-fragment-operators

feature/a3-sequencing-coregion

feature/f1-interaction-definition

feature/f2-reference-hierarchy

feature/f3-occurrence-execution

feature/o1-ordering-gates

feature/o2-time-duration

feature/o3-invariants-constraints

所有新 group、integration 和 feature branches 必須以相同的 Foundation Commit 為基準。

若遠端已有同名分支，先檢查，不得覆蓋。

不得將不同 baseline 的分支混合使用。

本階段先完成 Foundation 實作及驗證，輸出變更摘要、測試結果及預計建立的分支。

等待使用者核准後才執行：

- Stage
- Commit
- Push
- Remote branch creation

預計 Foundation Commit Message：

chore(afo): establish shared sequence diagram development foundation

不得自行修改官方 upstream。

不得自行合併至 main。

## 14. Repository Access and Permissions

AFO origin 是公開 Repository。

目前尚未取得所有組員的 GitHub Username。

因此：

- 不需要等待所有組員取得寫入權限才建立 Foundation。
- 不需要在本階段收集所有 GitHub Username。
- 不需要自行邀請 Collaborators。
- 不需要自行變更 Repository visibility。
- 不需要自行建立 GitHub Organization。
- 不需要要求所有成員各自建立 Fork。

所有成員可先透過公開 Repository Clone 及進行本機開發。

尚未取得寫入權限的成員，必須保留本機 commits，等待權限開通後再 Push。

若共同 Repository 權限無法取得，可在後續由使用者決定是否改採 Fork / Pull Request。

不得因為其他組員的權限尚未確認，就停止 Foundation 建立。

## 15. Autonomous Collaboration Rules

本次協作原則為：

Minimal Communication, Shared Contract, Independent Development.

正常情況下：

- 不需要每個小階段都通知其他組。
- 不需要頻繁交換 AI 執行報告。
- 不需要等待其他組完成所有功能。
- 不需要每次局部設計決策都要求確認。
- 不需要追蹤每位成員的 Commit 數量。
- 不以個人貢獻判斷最終產品完整性。

各成員應依共同文件自行完成：

Review → Implementation → Testing → Documentation → Commit → Push

只有以下情況需要停止或額外協調：

- Missing essential permissions
- Destructive Git operation required
- Shared contract contradiction
- Missing essential parser interface
- Unresolvable cross-group dependency
- Existing user work would be overwritten
- Major regression that cannot be isolated

一般跨組依賴應先使用符合契約的 fixtures 完成可獨立驗證的工作，留到正式 Integration。

不得為了避免溝通而掩蓋真正的 integration blocker。

## 16. Final Integration Strategy

Foundation 完成後：

Individual feature branches

→ Corresponding group integration branch

→ integration/afo-sd

→ Final acceptance

→ main or teacher-designated delivery branch

各組完成後，只需要提交一次最終交付報告。

組內整合應根據實際功能及測試證據，不以每位成員是否具有獨立 Commit 作為必要條件。

若其他成員已提供等效實作，直接驗證並重用。

AFO 最終整合需驗證：

- All teacher-required inventory rows
- Real parser integration
- Native SD generation
- Direct editing
- Save / reopen / regeneration
- Stable occurrence identities
- Shared model synchronization
- IOD compatibility
- Existing AD / SMD functionality
- Existing Task 3 and Task 5 functionality
- Six teacher acceptance cases
- Exported SVG
- Live demonstration readiness

本階段只建立整合規範，不執行最終功能整合。

## 17. Required Final Foundation Report

以繁體中文輸出完整報告：

1. Repository Information
2. Official Upstream SHA
3. Origin Main SHA
4. Selected Baseline SHA
5. Assignment Requirements Summary
6. Existing Feature Inventory
7. Missing Feature Inventory
8. Shared Architecture
9. Shared Contract
10. Stable Identity Design
11. Endpoint and Attachment Design
12. Feature Extension Mechanism
13. Persistence Design
14. File Ownership
15. Independent Development Readiness
16. Parser Integration Status
17. IOD Integration Status
18. Baseline Test Results
19. Foundation Test Results
20. Changed Files
21. Created Documentation
22. Branch Creation Plan
23. Repository Permission Status
24. Remaining Blocking Dependencies
25. Known Limitations
26. Commit and Push Readiness

明確回答：

- 九位成員是否能立即平行開發？
- 是否仍有必須先確認的共用介面？
- 哪些功能可以使用 contract fixtures 獨立開發？
- 哪些工作必須留到最終整合？
- 是否存在尚未解決的 Parser 或 IOD blocker？
- Foundation 是否已達到可交付給三組的程度？
- 是否已準備好 Commit、Push 及建立所有遠端分支？

Final Status 必須使用：

READY FOR FOUNDATION COMMIT

或：

PARTIAL — FOUNDATION BLOCKERS REMAIN

或：

BLOCKED

## 18. Stop Condition

完成 Foundation 實作、文件建立及測試後停止。

等待使用者核准 Foundation Commit & Push。

本階段不得：

- 自行開始 O1 正式功能開發
- 自行完成其他八位成員的全部功能
- Push 未核准的 Foundation
- 建立未核准的遠端分支
- Merge 至 main
- 修改官方 upstream
- Force push
- Reset existing work
- Rebase other members' work
- 覆蓋既有 groupctl 設定
- 宣稱尚未實際驗證的功能已完成

請現在開始執行 AFO Phase 0。

---

## 本次架構決策與驗證紀錄

共同基準 09f9088a4bbf97078607e71944ff4233f2a8615b。兩端 main 與本機一致，差異 0 / 0。Foundation SHA 待核准提交後取得。現有 RSD 設定保持不變。老師原始 DOCX 僅供本機核對，禁止提交或推送。組員與 AI Agent 請依 [作業要求整理](ASSIGNMENT.md) 開發及驗收。

依 [契約](SHARED_CONTRACT.md) 使用 SD meta.afo v1 及既有陣列，明確區隔語意參照與即時計算的座標。每次使用保存獨立身分。投影、畫面及 SVG 共用模組。維持既有 Storage 與 Editor，透過 editFeature 驗證新交易。採 [分工](WORK_ALLOCATION.md) 及 [所有權](FILE_OWNERSHIP.md)，外部依賴依 [整合規範](INTEGRATION_GUIDE.md) 處理。

|執行|通過|失敗|略過|說明|
|---|---|---|---|---|
|基準|875|1|0|metrics 174.42 ms 超過 150 ms|
|Foundation 預設並行初測|884|1|0|同一 metrics 207.15 ms|
|調整後完整驗證，最多兩個 worker|885|0|0|82 個測試檔，含 9 項新增測試|
|最終預設 npm.cmd test 重跑|885|0|0|82 個測試檔全數通過，保留先前效能波動紀錄|

npm.cmd ci 安裝 131 套件，core-js、esbuild 安裝腳本有 allowScripts 提示。基準與修改後型別、建置、git diff --check 通過。Vite 均提示部分壓縮後區塊超過 500 kB。未觀察新增建置警告。Windows 的 Python 啟動器無法執行 scripts/run_checks.py，改逐一執行 npm.cmd 命令。瀏覽器和正式六例待驗。
