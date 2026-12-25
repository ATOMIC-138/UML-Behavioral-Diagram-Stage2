# Phase 4A 來源與契約
2026-12-24。工作樹 GHIP-Expansion，未找到適用 AGENTS.md。唯一 remote 為 [origin](https://github.com/zty0508/UML-Behavioral-Diagram-Stage2)，基準 ghip/phase3-final-integration-candidate 19f951e2cd743ff420f06e865d815252e5b76d96。origin/main c4dd535f3022973e0b1056a28a6bf4e908298204 是候選與 [ATOMIC-138 上游](https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2) main 6813f9f3bedee2b65034d8769270124ba0afefc4 的共同祖先。非同一 HEAD。列舉兩庫分支與 PR，查到 Implement Group C Shared Libraries and Project Integration。按上游 main 僅取 src/shared/libraries 三個模組及 examples/group-c-libraries。另查 feat/mns-bdd-integration 8e3e2c32b3f2f1c1f1b52a41d70321cc8388032c 的 operationRefId 與 task1/shared-process-algebra-parser bdff2c42e388e53d874ad92e73e2bd7ee5cea645，正式相容性以最新 main 為準。

|需求|分類及精確入口|決策|
|---|---|---|
|8.2、8.3、8.5|A/C interaction.ts linkedUsage、linkedDefinition，model.ts readLibrary，LibraryExample.json usages.sites|依 site、process 位置或 diagram/element 解出 usage，出口指定仍屬 AD|
|8.4|A/C LibrarySchema.json conditions.triggers、guard|驗證 conditionId。未規定觸發範圍|
|8.6|D/E model.ts structure、libraryIssues|接 classifier ID，無 catch 專用關係|
|4.2、9.3|C/D interaction.ts publishInteraction 和 shared/interaction/types.ts ad.kind|可取共享行為與目標，無完整 action 枚舉或 formal pin mapping|
|4.3|A process.ts bindProcess、saveProcessRecord|references.targetProcessId、token、span|
|4.8|A LibraryExample.json I1、OP1、B2、S1–S3|從 operationRefId 解 owner 與角色|
|7.3、7.5|D/E model.ts structure.typeId，main src 未找到 bodyOutput、decider、collectionId、elementTypeId|接已有 typeId，保留 AD 子句及集合|
|5.6|B/E main src/conversion/processCompatibility.ts 限 SD。origin ghip/c-weak-sequence b0d76ff5faf09f2d9d707b834b2534e9798adb4b 的 weakSequencePlan|僅採用顯式相依檢查，不開放文法。另查 ghip/c-decision-input-verification 97c05e2d67cd95967d3d22fe87a24f21a258ecb3，屬 9.8，未整支合併。|

A 正式資料，B 其他實作，C 需適配，D 本組可做，E 缺專用契約。無需以無權存取推論缺件。
