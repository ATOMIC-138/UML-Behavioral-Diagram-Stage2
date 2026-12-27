# Assignment 4 · GHIP · Phase 7 交接

2026-12-26。G、H、I、P。僅限 Activity Diagram。工作分支 `ghip/phase7-requirement-completion` 只在本機。產品 `2e76dcd3fc1b7b8cad1d24e07a635b7b36eb8ad3`。本文件所在提交只新增文件。

## 決策

可進入補充 PR 的程式審查，尚不宜宣告所有 Assignment 4 要求完整結案。5.9、8.2、8.3 有可重現的修正和回歸。5.6 的明確表格路徑需以實驗範圍送審。補齊獨立 ZIP、確認 R 和 C 的相依語意，並逐項核對 §10 剩餘範圍後再決定正式發布。未建立、推送或修改 PR。

## 官方基線與歷史

開始時 [#48](https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2/pull/48) 尚未合併。官方 main 為 `2ac9c6d1d7dd888ba91a813e2bac41e21ab42944`，故由 GHIP 正式分支 `9fb30e67e99fe952f00531ab81c45c09faef238a` 建立獨立工作樹。[原 PR 檢查](https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2/actions/runs/51948302643) 成功。

工作期間官方於台北時間 21:29:46 合併。[最新審查紀錄](https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2/pull/48#issuecomment-8094256131) 與[合併後檢查](https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2/actions/runs/51954572499) 均已核對。直接以官方 URL 取回 main `1a634e3b02b42ac002055732013c1705fd2b07f5`。它與起點的程式樹均為 `8c1e1deac9c2f795dbf87b5ef09d1ed148f5c332`，納入歷史前後的候選樹均為 `d6f62f5250d64fad6c918afaf57067b0343089eb`。接著修正事件別名並重新驗收。官方其後合併 #50，最後受測的官方 main 是 `8d9ebb0f20420c80565fbcbbad04d09d2825449f`。本機納入該版本後再次建置與回歸，未變更 #50 的內容。

本機提交 | 內容
---|---
249473b8c0928467b9583ad6eda36a07fe913bd5 | 修正 par 的支援旗標及雙入口六項測試
82c8cfbbd961206cf5cace5fd1a97131d55914a7 | 具明確表格的弱序投影、驗證與平行變體
e667d09158e5b61395a099c5f036977b20044c3b | 現有中斷出口改綁、A／B／C、Chrome
ba9e9c35eb594b79e628f1af19377c3f3b86c091 | 納入官方 #48 歷史，產品樹未變
db5b7ce42ac9838fe6c848b17d65494fe0a05ffa | 依唯一使用位置解析本機事件名稱、衝突保護與追加回歸
2e76dcd3fc1b7b8cad1d24e07a635b7b36eb8ad3 | 納入官方 #50，最終受測產品

## 證據入口

- [68 列需求及測試](PHASE7-REQUIREMENT-AUDIT.md)
- [§10 操作與 30 組輸入](PHASE7-REGENERATION-MATRIX.md)
- [弱序操作範例](PHASE7-WEAK-SEQUENCE.md)
- [跨組責任及重現](PHASE7-CROSS-TEAM-EVIDENCE.md)
- [命令、結果及本機索引](PHASE7-REGRESSION.md)
- [限制與未完成項目](PHASE7-REMAINING-LIMITATIONS.md)
- [English technical response](PHASE7-TECHNICAL-RESPONSE.en.md)

## 可轉傳文字，未發送

**R 組**　Assignment 4 的 i1 seq (i2 par i3) 可取得 AST，但共用 AD 檢查仍回 PROCESS_UNSUPPORTED。GHIP 已用明確 occurrence 相依表做出可重建的 Activity 投影。請確認能否只在 Assignment 4 生成入口接受這類資料，同時維持 Assignment 2 的轉換規則。

**C 組**　已驗證 StationLab 的 OP1、U1／U2、S1–S3 與條件，另用衍生的 S4／S5 驗證同一事件別名可綁不同位置。請協助確認弱序相依的正式取用方式、參與者 ID 與事件粒度，特別是整次 interaction 和 send／receive 的對應。

**官方整合負責人及 GHIP**　#48 合併後的補充候選包含裸 par、既有中斷出口改綁和事件別名修正。弱序只在提供明確相依表時啟用。請分開審閱這條候選路徑，也請確認 §10 對自由標籤和來源管理的 handler 編輯範圍。這版本尚未推送。
