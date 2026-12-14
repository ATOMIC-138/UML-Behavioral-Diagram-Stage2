# PrettyAD library (static Activity Diagram renderer)

These files originate from the static renderer
[julie0128ni/pretty-activity-diagrams](https://github.com/julie0128ni/pretty-activity-diagrams)
(`final-app/src/*.js` and `final-app/examples/examples.js`, commit `570edd5`).

They provide:

| File | Used by the integrated editor for |
| --- | --- |
| `text.js` | Arial text metrics and wrapping (node sizes) |
| `symbols.js` | The UML symbol of every node kind (drawing, size, pins) |
| `model.js` | Validation of the drawing model |
| `geometry.js` | Outline attachment points, lightning position of interrupt / exception edges |
| `renderer.js` | Draws the canvas and the exported SVG |
| `parser.js`, `builder.js` | PrettyAD parser API and process-algebra AST → semantic model |
| `layout.js` | Structured layout for process-algebra input (optional placement) |
| `api.js`, `examples.js` | Public API and the 34 process-algebra examples |

The workspace loader registers the shared process-algebra syntax module from
`src/activity/processAlgebra.ts` before loading the classic `parser.js` script.
`../uml-bridge.js` passes the resulting PrettyAD AST to the builder.
