# AFO 作業與工作方式

從 [完整作業](docs/afo/ASSIGNMENT.md) 及 [設定](docs/afo/FOUNDATION_SETUP.md) 開始。完成可從 PA 生成、直接編輯、重開與再生的 SD，Inline SD 使用相同實作。先核對 [成員與分支](docs/afo/WORK_ALLOCATION.md)、[基準](docs/afo/BASELINE_INVENTORY.md)、[契約](docs/afo/SHARED_CONTRACT.md)、[所有權](docs/afo/FILE_OWNERSHIP.md)。執行 [開發指令](docs/afo/DEVELOPMENT_PROMPT.md)，依 [驗收表](docs/afo/ACCEPTANCE_MATRIX.md) 留下可重現證據，依 [整合流程](docs/afo/INTEGRATION_GUIDE.md) 交付。

僅修改負責模組。使用 npm.cmd ci、npm.cmd run typecheck、npm.cmd test、npm.cmd run build、git diff --check。測試生成、直接編輯、儲存、再生和舊功能。未執行標 PENDING。個人提交用 feat(sd-成員編號) 或 test(sd-成員編號) 加具體摘要。Foundation 的 stage、commit、push 與遠端分支建立均需另獲核准。禁止 force push、reset、重寫他人歷史、改官方或舊作業、直接合入 main、提交憑證或 node_modules。現存 GROUPCTL.md 和 .group 屬 RSD，保留原檔，不 init、join、冒用身分或自動發布。
