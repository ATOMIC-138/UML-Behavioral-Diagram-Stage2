# Phase 5A–C 專案共享與導航

從 ATOMIC-138 main 6813f9f3bedee2b65034d8769270124ba0afefc4 選取 SharedLibraryContext、ProjectLibraryManager、LibraryManager、prepareProject 回呼與 App 的 exchange 存取，保留 AD preview。原有 Group C 三模組未複製第二份。GHIP 版不自動將既有 SMD 登錄寫回 exchange，僅在 AD 或匯入預覽顯示面板。

React provider 更新時，ActivityWorkspace.tsx 透過 ref 和 refreshLibrary 通知既有 editor，無需重新掛載。讀取時 projectInput 複製資料。共享庫異動會顯示過期狀態及停用發布。重新載入須選擇流程再按建立，會重建圖面，請先 Save JSON。JSON 仍可用作獨立輸入。這是即時通知、手動拉取與明確發布，沒有背景覆蓋或自動合併。

proposeReferences 先比對基準快照，exportProcessBindings 更新流程副本，再以正式 Parser 和 libraryIssues 驗證，經確認後呼叫 onChange。拒絕過期、無變更、錯誤分類及循環。實參、Pin 與版面不寫回共享定義。AD Undo/Redo 限圖面，發布後復原需重新載入再改派。Save Project 持久化 sharedLibraries.exchange。Shared Libraries 的 Commit import 會按上游管理器同步結構，請在示範空專案操作。

process.scope 採原生欄位。流程選擇顯示 scope、name、ID，ref 依擁有者 scope 解析，跨 scope 同名誤綁拒絕。預覽使用 targetProcessId，多層唯讀導覽提供返回，循環由 Parser 拒絕。未引入新限定名稱語法。StationLab P1、P2 為真實資料，Ship、另一 scope 及壓力案例均為測試擴充。
