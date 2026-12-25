# J/K Interaction Overview Diagram review response

The 25 December noon snapshot lacked IOD generation. This branch combines the J/K editor (0b998d9) with ATOMIC main (f748279). The latter already includes the native Inline SD editor. A fork branch alone does not establish delivery to shared main.

## Reproduce the two-reference check

1. Run npm ci and npm run dev. Select Interaction Overview Diagram and open the shared Process Algebra inspector.
2. Set Target to IOD. Enter `ref Verify >> ref Pay`. Expand Model records, definitions and IOD boundaries and paste this context.

```json
{
  "participants": [{"id":"A","label":"A"},{"id":"B","label":"B"}],
  "interactions": {
    "i1":{"from":"A","to":"B","type":"sync","label":"verify()"},
    "i2":{"from":"B","to":"A","type":"reply","label":"paid"}
  },
  "definitions": {
    "Verify":{"kind":"SD","source":"i1 . C"},
    "Pay":{"kind":"SD","source":"i2 . C"}
  }
}
```

3. Choose Generate preview. The shared checker validates the source and definition kinds. The IOD builder resolves references by ID and uses the SD adapter for messages. The activity layout engine positions four nodes and routes the flows.
4. Close the inspector. Double-click Verify and return with Cancel. Check that the same overview positions remain. Select a reference to edit its arguments or expand and collapse it. Undo and redo the preview. The preview replaces the editable canvas and keeps the previous drawing in undo history.
5. Change Pay to an AD definition or remove it. Generation must report an error and preserve the drawing. Use the IOD toolbar Process Algebra examples for guarded alternatives, parallel flows, nested references, inline messages and loops.

## Verification

Run `npm test` and `npm run build`. With Chrome and playwright-core installed and Vite running, use `node tests/browser/iod.mjs http://127.0.0.1:5173/` (substitute the actual Vite URL). The separate `node tests/afo/integration/inline.cjs` regression uses Edge by default or AFO_BROWSER_EXECUTABLE.

Arguments are stored on reference occurrences. The editor does not evaluate argument substitutions. SD message records need participants and endpoints. Imported SD copies do not live-sync with the standalone Sequence tab. Unsupported input should be corrected at its source.
