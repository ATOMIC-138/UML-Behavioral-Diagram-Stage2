# F3 共用展開收合與 SMD 串接

| 圖種 | 既有階層顯示 | 共用介面接點 |
| --- | --- | --- |
| SMD | Composite／Region 框、巢狀圖、收合代理節點與跨界邊重接。正交子區域的收合選單沿用所屬 Composite。 | Canvas、右鍵、Inspector、診斷定位和 Modify 共用一份展開狀態。 |
| AD | Classic renderer 繪製子活動虛線框，並用成員框提示選取及編輯候選。 | I3 可將 `hierarchyExpansion` 傳給 `VisibilityDependencies`，並保留原 renderer。 |
| SD | Combined Fragment 及 Operand 有巢狀包覆和分隔線。 | A3 仍用 `NavigationApi` 管理焦點，可另外傳入共用展開覆寫。 |

## A3／I3 介面

- `hierarchyExpansion` 實作原有 `ExpansionApi`。鍵是同文件的共用 `HierarchyId`。缺鍵採圖種預設，`false` 是收合，`true` 是展開。toggle 只改該 ID。reset 只清展開覆寫。reconcile 清除 F1 index 已不存在的 ID。焦點、選取和後代偏好各自保存。
- 收合的容器仍可見，其後代由投影隱藏。I3 可在投影時呼叫 `isExpanded`。A3 可以為 `currentId` 和 `selectedId` 使用自己的導航策略。SMD 清理函式在目前階層隱藏時移到最近可見祖先，刪除後找不到祖先時回到根視角，並清除隱藏或遺失的選取。
- Task 2 可從 `StateMachineWorkspaceHandle.getVisibleHierarchy()` 取得目前可見的階層與成員 ID，以及隱藏 ID。包含仍顯示為代理節點的階層。無掛載工作區時也可用 `smdViewAdapter.project` 與 `visibleHierarchy` 從文件和畫面狀態取得同樣的資訊。
- Task 5 可將焦點、選取與覆寫傳給 `StateMachineWorkspaceHandle.reconcileHierarchyView(state)`，清除已刪除的覆寫及不可見焦點／選取。Workspace 也會清除失效的原生選取、待接端點與右鍵選單。這些介面沿用共用契約，供 A3／I3 後續接入各自工作區。

## SMD 顯示與儲存

開檔以舊版 JSON 的 `collapsed` 為預設。Canvas 使用 `projectVisibleGraph` 投影目前覆寫，JSON／瀏覽器存檔時再寫出對應的 `collapsed`。展開與收合不替換正式文件或修改 PA。代理節點的拖曳仍走既有幾何編輯。Modify 暫時展開階層，讓候選在草稿變動時都可操作。Accept／Reject 後恢復使用者的展開覆寫，幾何與成員更新沿用現有正式提交路徑。

## 驗證

```sh
npm test
npm run build
CHROME_PATH=/usr/bin/chromium node tests/browser/f3-smd-expansion.mjs
```

瀏覽器測試依專案現有方式使用 `playwright-core@1.58.2`。未指定 `CHROME_PATH` 時，使用 `O3_BROWSER_CHANNEL` 或預設 Edge。
