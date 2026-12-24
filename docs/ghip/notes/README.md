# 6.14 自動與手動註解驗收

## 共用轉換

在 Activity Diagram 的 Process Algebra Inspector 輸入以下內容並選 Generate preview。

```text
System = (guard[i < 3], pre["i = 0"] post["i++"], name[Calculate]) . C
```

1. [轉換後的圖](wrapper-before.json) 在 Calculate 上有一則自動註解。第一行為 `pre: i = 0`，第二行為 `post: i++`。進入動作的連線保留條件 `i < 3`。
2. 選取 Calculate，按「＋註解」輸入 Manual。保持註解選取，再按「＋註解」輸入 Independent。核對[編輯後的圖](wrapper-edited.json)，前兩則的 attachTo 都是 n2，第三則沒有附著對象。
3. 按 Save Project，另開瀏覽器工作階段載入整份專案。依序執行 [Smart](wrapper-smart.svg) 與 [Structured](wrapper-structured.svg) Fresh Projection。兩次重建的 activityData 都與編輯後相同，附著於同一動作的兩則註解垂直相隔 12 像素。

[轉換測試](../../../tests/activity/wrapperNotes.test.js) 同時涵蓋 SMD 轉 AD 與共用預覽，並測試附著對象不存在時拒絕還原。這次驗證的是無巢狀區域、無 pseudostate 的共用轉換。含這兩種結構的圖維持原有相容路徑。

## 手動註解與重複動作

1. 在 Activity Diagram 輸入 `iCancel . iCancel . iCheck . C`，選第二個 iCancel，附加文字 Second occurrence。核對[附著後的 JSON](notes-attached.json) 中 activitySemantic.notes 的 attachTo 指向第二個節點 ID。
2. 匯入該 JSON，取消選取後新增 Independent note。將它附加到第一個 iCancel，依序復原、重做、復原。核對[復原後的 JSON](notes-free.json)，第二則註解應沒有 attachTo。
3. 儲存整份專案，在全新瀏覽器工作階段開啟。分別執行 [Smart](notes-smart.svg) 與 [Structured](notes-structured.svg) 重建，兩則文字都應保留，只有第一則連到第二個 iCancel。

[Chrome 測試](../../../tests/browser/activity-semantic-integration.cjs) 驗證上述操作與新增泳道的過期保護。[單元測試](../../../tests/activity/semanticPersistence.test.js) 驗證移除座標仍可重建，並拒絕重複 ID、無效文字、未知附著對象及圖面與語意記錄不一致的檔案。

