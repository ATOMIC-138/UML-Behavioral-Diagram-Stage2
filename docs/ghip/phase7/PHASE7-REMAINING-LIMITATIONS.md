# 尚存限制與結案條件

1. **VERIFIED_WITH_LIMITATIONS · §5.6**　只有明確、完整的整次動作表格可生成。裸 seq 的共用 AD 規則依舊拒絕。支援資料、拒絕案例與尚待確認的事件粒度見[弱序](PHASE7-WEAK-SEQUENCE.md)。不能對外宣稱已全面解決 Finding 4。
2. **GHIP_IMPLEMENTATION_GAP**　目前只可由原始表格重新指定弱序相依。沒有逐一編輯事件級相依的畫布操作。handler 結構由 PA 管理，任意新增、刪除、重接 handler 邊會拒絕。已有切換事件、條件、出口、例外種類及部分處理目標的編輯。自由拓撲變更仍需先改來源。
3. **VERIFIED_WITH_LIMITATIONS · Finding 5**　舊 PA、現有語意模型與保存的視圖分開。已驗證指定的目標交換、依賴、改名、移動、使用位置與模型 Fresh。尚無任意編輯反寫原 PA 的保證。獨立拖移標籤的完整路徑仍為 INSUFFICIENT_EVIDENCE。
4. **資料涵蓋**　未提供 behavior.reference 時可退回 token，未提供 signature 時操作仍可保留 OP1。原始 P2 只有操作。4.2、9.3 的共享正向範例是可重建的擴充，並非官方樣本或其他團隊成果。只驗明確綁定到站點的本機事件，不能自動推斷任意事件或遍歷觸發。
5. **INSUFFICIENT_EVIDENCE**　未收到 GHIP-A4-review.zip，無法核對其中 README、CODEX-PROMPT、補丁、兩份測試、四組日誌與 try1–3。補件後需比對原檔差異及獨立環境額外的復現條件。現階段的重現僅依使用者直接提供的說明。
6. **發布**　建置有既存大型 bundle 提醒。僅跑本機 Chrome，未驗證其他瀏覽器或 Phase 7 的 GitHub Actions。未修改 #48，沒有推送、補充 PR 或 PDF。官方留言另提匯入確認、單檔就緒逾時與舊截圖體積，這些維護建議未併入本輪。
