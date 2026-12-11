\# Process-Algebra Reference Registry



\## 用途 / Purpose



儲存及查詢具名流程代數定義，供 Behavior 選單與參照視窗使用。

Stores named process-algebra definitions for behavior inspection and reference windows.



\## 使用方式 / Usage



```typescript

import { ReferenceRegistry } from './referenceRegistry';



// All windows for the same model must use the same stable modelId.

const registry = new ReferenceRegistry('model-c');



// Create a named definition.

registry.create('ValidateOrder', 'i2 >> C');



// Illustrative expression; actual syntax must follow the existing parser.

registry.create('ProcessOrder', 'i1 >> ref ValidateOrder');



// Resolve by the reference identifier, not the interaction display name.

const process = registry.resolve('ProcessOrder');

console.log(process.processAlgebra);



// Save an updated definition.

registry.update('ValidateOrder', 'i2 >> i3 >> C');



// List all definitions.

console.log(registry.list());

```



\## 介面 / API



\- create(name, processAlgebra): Create a definition; reject duplicate names.

\- resolve(name): Retrieve a definition; throw an error if missing.

\- update(name, processAlgebra): Update an existing definition.

\- list(): Return all definitions.



Returned definitions contain:

\- name: Unique process reference name.

\- processAlgebra: Original process-algebra expression.



Names are case-sensitive. Leading and trailing whitespace is removed.

Empty names and empty expressions are rejected.



\## 儲存格式 / Storage Format



Browser localStorage key:

smd:reference-registry:<URL-encoded modelId>



Value:

```json

{

&#x20; "schemaVersion": "1.0",

&#x20; "definitions": \[

&#x20;   {

&#x20;     "name": "ValidateOrder",

&#x20;     "processAlgebra": "i2 >> C"

&#x20;   }

&#x20; ]

}

```



\## 整合注意事項 / Integration Notes



1\. Pass the same stable modelId to all windows for the same model.

&#x20;  Do not generate a new modelId when opening a reference.

2\. Windows must use the same browser profile and origin

&#x20;  (protocol, hostname and port) to share localStorage.

3\. Read operations reload stored data each time.

&#x20;  Saved updates are available on the next resolve/list call.

4\. Opening a reference should call resolve, not create.

5\. Use the behavior reference identifier for lookup,

&#x20;  not the human-readable interaction name.

6\. Catch errors and display their messages to the user.

7\. Pass the resolved expression to the existing diagram-generation

&#x20;  capability. This module does not parse expressions or generate diagrams.

8\. Diagram layout is managed separately by the existing editor.

9\. There is no automatic live UI refresh or concurrent-edit conflict handling.

10\. Data is local to the browser and origin; it is not shared across computers.

&#x20;   Clearing browser site data removes the saved registry.



\## 驗證 / Validation



The 16 unit tests passed using an in-memory storage implementation.

They cover lookup, updates, duplicate names, persistence across instances,

model isolation, invalid stored data, and storage failures.



Actual browser persistence and cross-window integration still need

to be verified in the integrated application.

