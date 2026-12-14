# 上游與 Base 驗收

基準 `3c45ba556e0564ae628fec02bef7a5050369a1c5`。2026-12-12，Windows，Node 22.23.1、npm 10.9.8、Microsoft Edge。

| 檢查 | 上游 | Phase 1 |
|---|---|---|
| `npm ci` | 通過，131 個套件 | 通過，131 個套件 |
| `npm run typecheck` | 通過 | 通過 |
| `npm test` | 44 檔，520 項通過 | 46 檔，528 項通過 |
| `npm run build` | 通過，原有單一 chunk 大小提示 | 通過，原有單一 chunk 大小提示 |
| `o3-modification.mjs` | 通過 | 通過 |
| `stage2-regression.mjs` | SMD、AD、SD 通過 | SMD、AD、SD 通過 |
| `rs-conversion.mjs` | 2 種 popup 行為通過並檢查 BDD 無 Convert To | 2 種 popup 行為通過並檢查 BDD 無 Convert To |
| `scripts/e2e_activity_hierarchy.py` | 23/23 通過 | 23/23 通過 |
| `task3-base.mjs` | Base 新增 | dev、正式 preview 均通過 |

安裝鎖定版本時上游 npm 回報 3 筆依賴 audit finding（1 moderate、2 critical）。兩階段均沿用上游 lockfile。

## 重現指令

```bash
npm ci
npm run typecheck
npm test
npm run build
npm install --no-save --package-lock=false playwright-core@1.58.2
node tests/browser/o3-modification.mjs
node tests/browser/stage2-regression.mjs
node tests/browser/rs-conversion.mjs
node tests/browser/task3-base.mjs
```

預設用 Edge。可用 `O3_BROWSER_CHANNEL` 指定已安裝的 Chromium channel。Activity 的 Python 版需 Playwright 1.58.0，以 `npm run preview -- --port 4181` 啟動，另開終端執行 `python scripts/e2e_activity_hierarchy.py http://127.0.0.1:4181/ <output-dir>`。使用系統 Edge 時設定 `CHROME_PATH`。本次將兩個 Playwright 套件安裝在工作區外的暫存目錄。
