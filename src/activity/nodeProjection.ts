// Node ESM entry. Load the same classic scripts as the workspace without a DOM,
// editor, filesystem loader or dynamic evaluation.
import './nodeProjectionHost';
import '../../public/activity-lib/pad/text.js';
import '../../public/activity-lib/pad/parser.js';
import '../../public/activity-lib/pad/symbols.js';
import '../../public/activity-lib/pad/model.js';
import '../../public/activity-lib/pad/geometry.js';
import '../../public/activity-lib/pad/builder.js';
import '../../public/activity-lib/pad/layout.js';
import '../../public/activity-lib/pad/renderer.js';
import '../../public/activity-lib/pad/api.js';
import '../../public/activity-lib/layout-engine.js';
import '../../public/activity-lib/uml-bridge.js';
export { projectionEngine } from './projectionEngine';
