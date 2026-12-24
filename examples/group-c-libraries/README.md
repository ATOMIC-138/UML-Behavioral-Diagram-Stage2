# Group C shared libraries

## Run and demonstrate

1. Run npm ci and npm run dev. Open File (Smart) → LibraryExample.json. Expand Shared Libraries if needed, inspect the import preview, and commit.
2. In Process Algebra, select Main from Process Library. The expression is ref Acquire. Select Acquire to inspect its expression. Rename it to ReadSensors with Save to Process Library and review Main again. Its process reference retains the target ID P2.
3. In Shared Libraries choose Interaction Usage Table and open U1. Choose occurrence S3 and the Retry allowed condition, then click Edit this use. U1 retains S1 and the split usage retains S3. Acquire's last operand is now the new usage token.
4. Inspect the Station and Sensor definitions in Block Definition Diagram. Create or select an Internal Block Diagram context for Station and inspect the separate left and right parts.
5. Open a transition, message or action in Edit Interaction. Set local fields and choose Save to Shared Library. In another behavioral editor select the same shared interaction and choose or enter a different condition. Inspect the IUT to see the separate uses.
6. Export the selected condition with dependencies or export all. Reimport a bundle for its preview. Save Project and reopen the saved project to restore the shared records and existing diagram snapshots.

## Record dictionary and API

| Collection | Fields |
| --- | --- |
| Process | Stable id, name, optional scope, expression, references and optional editor context. Each reference has an ID, token, start/end offsets and targetProcessId. |
| Interaction | Stable id, optional name, operation/signature, behavior, diagram-specific fields and stable operationRefId where present. |
| Condition | Stable id, optional name, triggers, nullable guard and optional linked property/occurrence IDs. |
| Structure | Stable id and canonical BDD/IBD fields. recordFamily selects packages, definitions, features or relationships. |
| Usage | Stable id, interactionId, nullable conditionId, nullable wrapper with pre/post text, and sites carrying IDs, process/diagram locations and bindings. |

The model exports readLibrary for shape checks, libraryIssues for cross-reference checks, usesOf for record dependency navigation, exportRecords for partial exchange, previewImport and mergeLibrary for staged imports, and splitUsage for occurrence-level edits. saveProcessRecord uses the shared process parser to bind and rename references. React context distributes project library state to the existing interaction dialogs.

## Persistence and migration

The project keeps exchange records under sharedLibraries.exchange and preserves its existing canonical structure snapshot under sharedLibraries.structure. Older projects seed the Process Library from saved SMD reference definitions. Invalid legacy source is retained for editing. Existing interaction definitions can be published through the shared editor. Wrapper text is stored without execution.

## Open acceptance items

The project currently uses the shared dialog to publish and load interaction records. Existing diagram occurrences still keep their local snapshots. Opening the dialog again resolves a published site against its current library records. Immediate refresh of all diagram labels after a shared edit, automatic migration of legacy interactions, and stable occurrence links from archived/named views still need integration. Dedicated manager form controls for each record kind, complete typed trigger handling, import-time name resolution and source-library identity tracking, full GeneralOrdering and interruption round-trip coverage, and a scripted walkthrough across the behavioral and structural editors still need work. The StationLab JSON is a portable example rather than a saved project with all views already configured.
