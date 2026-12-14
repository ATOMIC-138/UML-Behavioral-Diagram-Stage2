# RSD 協作工具 groupctl 0.3.3

本專案已初始化。請使用課程提供的 groupctl 0.3.3、Python 3.12、Git 和 Node 22（含 npm）。每人使用獨立 clone，先確認 GitHub 寫入權限。請勿再次 init。

```sh
git clone -b integration https://github.com/roy2007960825-lab/RSD-Task7.git
cd RSD-Task7
npm ci
groupctl --version
groupctl doctor
groupctl join --person YOUR_ID --topic r-core
groupctl context
groupctl inbox
```

YOUR_ID 換成個人唯一代號。R、S、D 分別使用 r-core、s-flow、d-sequence。join 會註冊成員並推送個人分支。Roy 已註冊，請勿共用此身分。

## 分支與驗證

- groupctl 使用 people/<ID>/<topic> 個人分支。team/* 保留給各組彙整 PR。三組工作詳見 [TASK7.md](TASK7.md)。
- 開工前執行 groupctl sync 和 groupctl status。提交前執行 python scripts/run_checks.py，依序進行型別檢查、測試、建置。用 groupctl pub --help 查看發布參數。
- 同一變更選用一條合併途徑。走 GitHub PR 時由個人分支合入組別分支，再依 R、S、D 順序合入 integration。若使用 groupctl integrate 直接整合到 integration，就跳過該變更的重複合併。PR 本身不會產生 groupctl 評審記錄。
- 整合分支通過測試與人工語意驗收後，再向 main 提 PR。不要提交 .group/local、個人憑證或 node_modules。
