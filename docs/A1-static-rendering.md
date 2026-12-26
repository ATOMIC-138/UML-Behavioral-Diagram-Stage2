# Assignment 1 | Static sequence rendering

## Integration boundary

The working tree is the supplied Group C Member 2 December 26 project, based on main `f7482794675e74b4a7e66f0075aa26c14a69910b` with PR 38. The incremental patch includes only this note, three renderer files and three test files. Member 2 and Member 3 sources remain intact. The full project already includes Member 2. The patch alone does not install Member 2.

Use the supplied project as-is or apply the patch from the root of an existing checkout. Check first with `git apply --check /path/to/A1-static.patch`, then run `git apply /path/to/A1-static.patch`. Do not apply the patch to the already corrected project. Run `npm ci`, then `npm run dev` to launch the application. No changes to the editor state, automatic layout algorithms, converters, storage, or library definitions are required.

## Corrections

### A1-FIX-01 · Canvas containment

In `src/sequence/renderer/sequenceSvgRenderer.js`, activation resolution now precedes viewport calculation. It uses the same explicit coordinates, event anchors, minimum bar height and self-call return offset as drawing. The canvas reserves 24 units after the last resolved execution. The default lifeline reaches that endpoint while explicit destruction still ends its own lifeline. The short reproduction has one call and a bar ending at 950. The old height was 540 and the new height is 974. The earlier investigation used a different multi-message example with an initial height of 656.

### A1-FIX-02 · Execution boundaries

The message layer retains its position in the SVG. Messages are populated after occurrence extensions draw their bars. `staticPresentation.js` indexes rectangles by lifeline and compares the message height against visible spans in matching coordinates. The exposed left or right edge includes the width and offset of nested activations. A self-call resolves the send and return independently. `umlPrimitives.js` accepts a separate return coordinate. Creation still targets the header, destruction targets the cross, and external circles retain their original positions. Overlapping bars that would reverse the arrow fall back to the original direction.

### A1-FIX-04 · Folded notes

The same note metrics now feed the legacy viewport and SVG outline. The supplied dimensions are minima, with a 48-unit minimum width. The renderer preserves explicit line breaks, wraps text and splits long tokens by code point. It reserves 15 units per line plus 12 units for padding. No coordinates are written back. In the 130 × 45 example the note starts at 205, the last text ends at 300, and the bottom moves from 250 to 307.

### A1-FIX-03 · Guard provenance

The legacy parser's `withEntryGuard` in `src/conversion/core/language/parser.ts` places a branch guard on the entry interaction. `src/conversion/sequenceDocument.ts` can then supply both an action condition and an operand guard. Removing equal strings globally would suppress legitimate conditions.

The renderer reads the existing source parser only for a candidate flat alternative. It verifies the source is current, every operand maps to its sole interaction in order, and source guards match the model. A projected guard is omitted from the temporary message label only. Explicit definition conditions and message condition references take precedence. Stale, nested, ambiguous and linked models keep their conditions. Tests cover a matching independent definition, a distinct message guard and ambiguous sources. Neither the generated model nor the source is rewritten.

### A1-FIX-05 · Publication colors

Noninteractive SVG normalizes three- and six-digit hexadecimal ink colors to black after rendering feature layers. White masks, unpainted paths, opacity and transparent hit areas are retained. Interactive colors and the direct primitive API remain unchanged. This covers both the browser SVG and the virtual serializer.

### A1-FIX-06 · Original Java demonstration

This is a documentation fix to the historical reproduction procedure. In a disposable extraction of the original renderer, run the following from its repository root with a JDK and Python installed.

```sh
cd src/parser
javac -encoding UTF-8 *.java
java JsonExporterTest
cd ../..
python -m http.server 8000
```

Open [demo-integration.html](http://localhost:8000/demo-integration.html). The exporter writes `src/parser/diagram-output.json` and the demo reads `layout-sample.json`. Expect two lifelines, three messages and two fragments. The other Java programs also write the same filename. Run them separately and pair IntegrationDemo with layout-activation-reference.json and MessageIntegrationDemo with layout-message-types.json. Regenerate the sample before reopening the default demo. The unified app does not need Java.

## Reproduction

From the corrected project root run the following commands. The additional Python browser dependency stays outside the npm lockfile. With a compatible system Chromium, set A1_CHROMIUM to the executable path instead of installing the bundled browser.

```sh
npm ci
npm test -- --maxWorkers=3
npm run build
for file in tests/*/*.test.mjs; do node "$file" || exit 1; done
python -m pip install playwright
python -m playwright install chromium
python tests/browser/a1_static.py ../fresh-check
```

The Python runner starts a temporary Vite server and uses Chromium to exercise the renderer directly and the common PA generation route. Use --port with an available port if 5195 is busy. To reproduce the baseline, copy only the two a1_static test files into tests/browser in an unmodified Member 2 extraction, install dependencies there and run the same command with a separate output directory and --baseline. That flag permits known failures for comparison. The normal run requires all 20 assertions. Both runs write standalone SVG files and geometry.json. The JavaScript regression suite also checks the headless serializer and model immutability.

## Limits

- These checks cover selected schemas and examples in Chromium. They do not certify every UML notation or every browser. Compact executions that cross coordinate spaces are outside the endpoint assertions.
- The renderer does not repair invalid event order, overlapping input positions or bars after an explicit destruction. Increased note height can overlap a later object if supplied positions leave insufficient room. Structured annotations retain their existing placement and connector logic. Text measurement uses deterministic estimates, so unusual fonts, complex scripts and extremely narrow boxes warrant inspection.
- Guard provenance is inferred from a narrow source/model match. Ambiguous cases may still show repeated text. A separately authored condition identical to the projected text and lacking any provenance cannot be distinguished reliably.
- Publication normalization covers the renderer's hexadecimal colors. Opacity and non-hexadecimal external styling are preserved. The build still emits a chunk-size advisory.
- The two extra browser workflows cover sequence editing, coregions, saving, reopening, navigation and export. Other unrelated UI workflows and live GitHub integration were not exercised.
