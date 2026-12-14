# 平行開發

個人分支和 `task3/integration` 已納入 Base 與 F1。新成員可以直接從自己的遠端分支開發。以下以 A1 為例。

```bash
git clone https://github.com/yyyunx/AFI-Hierarchy-Consolidation.git
cd AFI-Hierarchy-Consolidation
git switch --track origin/task3/a1
npm ci
npm run dev
```

將 `a1` 改為自己的代號。已經有本機分支時，先執行 `git fetch origin`，切到自己的分支，再執行 `git merge --ff-only origin/task3/a1`。如果本機與遠端各有新提交，執行一般 `git merge origin/task3/a1`，保留兩邊提交並處理衝突。Node 版本及操作見根目錄 README，Edge 測試環境見 [BASELINE-TESTS.md](BASELINE-TESTS.md)。

## 使用 F1 正式查詢

從 `src/shared/hierarchy/core/index.ts` 匯入 `hierarchyQuery`。把 adapter 或測試 fixture 提供的已標準化 `HierarchySnapshot` 傳給 `hierarchyQuery.build(snapshot)`。成功時從 `result.value` 查詢 `children`、`path`、`memberIds`、`memberships` 或 `commonAncestor`。失敗時依 `result.error` 處理診斷。階層結構改變後以新的 snapshot 重建索引。

```ts
import { expect, test } from 'vitest';
import { hierarchyQuery } from '../../src/shared/hierarchy/core/index';
import { hierarchyFixture } from '../shared/hierarchy/fixtures';

// 可放在 tests/integration/ 底下的 .test.ts 檔案。
test('查詢 AD 的階層路徑及遞迴成員', () => {
  const { snapshot, ids } = hierarchyFixture('activity');
  const result = hierarchyQuery.build(snapshot);
  if (!result.ok) throw new Error(result.error.message);
  expect(result.value.path(ids.inner)).toEqual({ ok: true, value: [ids.outer, ids.middle, ids.inner] });
  expect(result.value.memberIds(ids.outer, 'recursive')).toEqual({ ok: true, value: [ids.first, ids.leaf] });
});
```

三種圖都可用標準化 fixtures 執行正式查詢。SMD 可用 `indexSmdHierarchy(document)` 讀取原生文件。AD、SD 的原生串接由各自的 Adapter 負責。其餘模組的測試替身仍在 `tests/shared/hierarchy/mocks.ts`。完整簽名、回傳順序與錯誤規則見 [F1 實作](F1-IMPLEMENTATION.md) 和 [API 契約](API-CONTRACTS.md)。

## 開發與交付

1. 依 [責任表](WORK-ASSIGNMENTS.md) 在自己的檔案完成單元測試。`npm test -- tests/shared/hierarchy` 可快速跑共用測試。
2. 用既有圖種的編輯、儲存與匯入入口做整合測試，涵蓋成功、拒絕、取消和舊文件。
3. 將提交推到個人分支，再依 [整合指南](INTEGRATION-GUIDE.md) 合入 `task3/integration`。
