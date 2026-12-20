# 檔案所有權

Foundation 維護 AGENTS.md、docs/afo 共用規範、src/sequence/contracts、src/sequence/types.ts、fixtures/afo/uses.js 與 tests/afo/integration。共用契約發布後凍結，重大阻塞才由 O1 協調相容升級。

以下為按需建立的專屬子目錄，依序相對於 src/sequence/features、tests/afo 及 fixtures/afo。個人報告寫在 docs/afo/reports/成員編號.md。

|成員|模組|測試|資料|
|---|---|---|---|
|A1|core/|group-a/core/|core/|
|A2|operators/|group-a/operators/|operators/|
|A3|sequencing/|group-a/sequencing/|sequencing/|
|F1|interaction/|group-f/interaction/|interaction/|
|F2|hierarchy/|group-f/hierarchy/|hierarchy/|
|F3|occurrences/|group-f/occurrences/|occurrences/|
|O1|ordering/|group-o/ordering/|ordering/|
|O2|timing/|group-o/timing/|timing/|
|O3|annotations/|group-o/annotations/|annotations/|

集中檔案由整合者套用最小差異。A 組彙整 pretty/adapter.js、layout/layoutEngine.js 和 renderer/sequenceSvgRenderer.js 的共同入口。F 組彙整 editor/editorState.js、editor/svgEditor.js、src/ui/SequenceWorkspace.tsx、InteractionEditor.tsx、src/shared/interaction。O 組彙整 persistence/storage.js、註冊順序與跨組測試。各組先在自己的入口匯出 install 函式，測試獨立註冊，在 integration/afo-sd 由 O1 依 A、F、O 一次掛載並核對清理函式。個人若必須碰共同檔，先把邏輯抽回專屬模組，報告記錄檔名、函式、理由及整合順序，保留其他路徑。
