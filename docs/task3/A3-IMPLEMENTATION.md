# A3 — shared focus/navigation and native Sequence view

| Compared implementation | Adoption |
|---|---|
| SMD F1 index and F3 collapse/proxy | Use the common F1 parent/ancestor queries and F3 expansion semantics. Keep native SMD boundary proxies and orthogonal region rendering. |
| AD subactivity selection/frame/UI | Preserve its native view; expose A3 navigation API for I3's pending visibility/bridge work. Do not simulate a native AD collapse stack that does not exist. |
| Group A SD navigation | Preserve expanded/collapsed/faded/hidden/compact modes, independent viewport/depth, recursive reference occurrences, child windows and context. Replace duplicate containment traversal with F1 and A1. |

`navigation.locate/back/path/select/reconcile` implement the AFI `NavigationApi`. The root path is empty; ancestor paths are root-to-current; invalid locate/select returns a diagnostic; deleted focus recovers to root and stale overrides are removed. Locating opens the enclosing path without discarding unrelated overrides. Multiply-owned members retain current focus rather than picking a false unique owner.

`createSequenceViewAdapter(onProjection)` implements `SequenceViewAdapter`; SVG render consumes reconciled selection state, marks selected frame borders, and exposes Locate in Hierarchy and Back to Parent (also Backspace when canvas focused). Returning to root restores the viewport before locating. Per-editor focus is transient; saved `navigation.frames/depth/viewport/localLayouts` remain independent. The focus path applies to native local frames; referenced definitions are traversed with the existing recursive occurrence renderer or opened in their own editor window. F3 expansion API determines the collapsed/expanded component of display mode, with SD-specific faded/hidden/compact state preserved.

`layout/nesting.js` and `layout/layoutEngine.js` use the shared normalized index for enclosure and geometry parent input; existing top clearance, spacing, lifeline ordering and operand divider geometry remain in J&K. Renderer `fragmentHierarchy` delegates ancestry, membership and reference containment to F1. Invalid legacy containment produces flat fallback and a diagnostic; it is not silently rewritten. All seven original preset geometries were compared against the baseline. `tests/shared/hierarchy/a3.navigation.test.ts` tests shared focus for all three kinds and the actual SD view adapter. Browser script tests selection, focus recovery, display modes and viewport behavior.

I3's shared visibility service and typed Activity bridge have been integrated into this branch (see `I3-IMPLEMENTATION.md`).
