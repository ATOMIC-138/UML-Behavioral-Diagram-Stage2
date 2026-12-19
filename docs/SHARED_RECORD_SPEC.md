# 共用資料契約（整合版）

來源：作業 p.2–3、8–10。欄位為邏輯契約，非既有 TypeScript schema；確認現有 Library 介面後才定案。M 負責共同契約，N/S 負責自己領域欄位及操作；與 Library、IBD 組對接。

| Record | 必須保留的資訊 |
|---|---|
| Definition | Stable ID、owner/namespace、name、classifier kind、visibility、abstract、stereotypes、tagged values、source、qualified name |
| Property | ID、owner、name、kind、type ID、lower/upper、default、visibility、ordering、uniqueness、modifiers、redefined/subsetted property refs、適用 path/binding |
| Operation/Reception | owner、ID、name、ordered formal parameter IDs（direction、type、multiplicity、default）、result、signal/behavior link、distinct overloads |
| Port/Interface | ID、owner、type、kind、multiplicity、conjugation/base contract、nested features、provided/required contracts、directed features、typed flow properties |
| Relationship | ID、kind、name、participants、direction、stereotype；association ends 分開記錄（ID、role、type、bounds、ownership、aggregation、navigability、linked property）；sets/flow/participant links |
| Specialized Type | ordered enum literal IDs、signal payload、value type/unit/quantity refs、constraint params/expressions、association-block participants、instance slots |
| Requirement/Use | source interaction/condition/behavior refs、proposed owner、declared/inherited/proposed state、origin、call-site role/receiver type/operation binding |
| Diagram View | view ID、subject、selected elements、visibility/order、position、size、label offsets、bends、zoom、per-occurrence port geometry |

## 不變量與介面

- Structure Library 單獨足以生成 BDD；其他 libraries 只提供明確連結及需求證據。IUT 是獨立於四個 libraries 的表。
- 每個 declaration 只有一份權威資料。View 按 ID 引用；名稱只是呈現，不可用 name 當 identity。
- Station 的 R1、R2 都引用 B2；composition end、parts row、IBD role 共用同一個 property ID。不同關係有獨立 relationship ID。
- Port P1 為 type-level declaration，IBD occurrence 以 role/path + port ID 引用；位置是 view-only 資料。
- 建議操作（名稱暫定）：readScope、resolveDefinition、resolveInheritedFeatures、create/update/deleteDeclaration、updateRelationshipEnd、generateBDD、save/loadProject、previewDeleteImpact、undo。正式 API/型別須與實際程式核對，避免重複設計。
- Type/role/port rename 不改 ID；更新相關 records 一起完成。隱藏 compartment/element 不刪資料；移除 role 和刪 shared definition 為獨立操作。
- Interaction call-site arguments/return bindings 不可覆寫 formal parameters。沒有 use 的正式 operation 仍保留；未宣告 operation 的 proposed requirement 要有來源、可由設計者解決歧義。
- Condition guard 中的變數不構成 attribute 宣告；Process behavior link 不必解析 equation；不從每則 message 或 IBD wiring 推定 dependency/type association。
- 遷移保留 V1 原文及位置，未確認文字不得丟失；reader/writer 同步版本化，保留 Smart Open 與 standalone BDD。

## 介面交接

M：共用 schema、generator、persistence；N：property/operation/port declarations 與 controls；S：relationship ends、view layout/render/export。共用 workspace 建議拆元件，以單一整合者處理最終 wiring。上述是建議責任邊界，不是已完成的介面。

## M-side executable fallback API (2026-12-15)

Implementation: `src/bdd/structureModel.mjs`. The pinned upstream app has legacy BDD/IBD and project documents; this API is now the canonical in-memory structure library for the integrated workspace, not an approved external library contract. The canonical V2 JSON uses format `block-definition-diagram`, version 2, arrays `packages, definitions, features, relationships, views`. All declaration IDs are stable. Definitions use `ownerId, kind, name` and optional specialized refs; features use `ownerId, kind, name, typeId`; relationships use `sourceId, targetId, ends[].propertyId`; views use `scope, geometry, hiddenIds`. The model retains additional JSON fields without dropping them.

- `validate(p)`, `transact(p, edits)`: validated atomic create/update/delete with immutable return; edit uses collection, op, id, record or patch.
- `scopeIds(p, scope)`: all/package/block/definitions; `qualifiedName(p,id)`, `inheritedFeatures(p,id)`.
- `generateBDD(p,viewId)`: frame, nodes (definitionId, kind, abstract, stereotypes, tags, classifier, features, geometry), explicit links (source/target and original IDs/ends).
- `readLibrary(text)`, `writeLibrary(p)`: V1 migration and V2 persistence; retain unparsed original legacy document/text. `projectLegacyDrawing` is a **read-only, lossy** bridge for old renderer, never the save source.
- `newHistory, apply, undo, redo`: caller-managed history; `mountClassifierInspector(root,{getLibrary,onChange,definitionId,onSelect,viewId})`: controlled inspector, no duplicate store. Host owns state and rerenders after valid transactions.

N/S must extend domain-specific semantics and agree on endpoint IDs, cross-library references, relationship types and view metadata; these are not yet validated against external implementations. Integration requires mapping V2 import/save and Smart Open to the actual unified workspace; do not route V2 through V1 readBlockDefinition.

## Integrated application contract

`src/bdd/integration.mjs` is the validated adapter boundary. `projectN`, `projectS`, `projectIBD` are derived, never persisted as alternative authorities. `editFeature`, `editRelationship`, `transact`, `editPortSide`, `createIBDContext`, `editIBDContext` return validated V2 documents. `uses`, `generalizationSets`, `ibdContexts` are persisted extension arrays. Port occurrence ID is `port:` + JSON of `[roleId, portPath]`; connector endpoints hold `roleId` and optional `portPath`. `StructureProvider` owns history; V2 BDD snapshot carries shared IBD data inside the upstream project file. Explicit external live Interaction/Condition/Process adapters remain unverified; do not infer structure from behavioral text.

## Explicit source and migration extensions

`legacyBindings[]` contains ownerId, original line index and text, and the confirmed value featureId. The original V1 string is never overwritten; only confirmed rows disappear from unresolved display. Unbinding restores the original line. `uses[].source` records the workspace, interactionId, process name, signature/actual arguments, guard and behavior metadata read through the existing shared Interaction Library. The binding is explicit, not inferred from names, and preserves formal parameter IDs. Proposals retain source evidence and are not callable until confirmed. `connectorPropertyIds` refer to association-block connector-property declarations; optional ibdContextId/connectorId explicitly refer to an existing connector occurrence. Deleting a referenced connector is rejected. Standalone external Structure/Condition/Process Library contracts are unavailable in the pinned upstream; the assignment-permitted in-memory Structure Library and existing context adapter are used.
