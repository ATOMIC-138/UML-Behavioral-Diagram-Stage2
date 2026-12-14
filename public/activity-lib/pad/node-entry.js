/*
 * Loads the PrettyAD library (UML symbols, process-algebra parser/builder,
 * structured layout and static renderer) in Node.js. The Node test loader
 * installs the shared syntax module before evaluating parser.js, as the
 * browser workspace loader does before loading the classic scripts.
 */
'use strict';
globalThis.UMLLayoutCore = require('../../../src/shared/layout/core.js');
const FILES = ['text', 'parser', 'symbols', 'model', 'geometry', 'builder', 'layout', 'renderer', 'api', 'examples'];
for (const f of FILES) require(`./${f}.js`);
module.exports = globalThis.PrettyAD;
module.exports.FILES = FILES;
