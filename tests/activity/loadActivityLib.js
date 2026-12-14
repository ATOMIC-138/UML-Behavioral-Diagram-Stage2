import * as layoutCore from '../../src/shared/layout/core.js';
/**
 * Loads the classic UMD scripts in public/activity-lib as CommonJS inside Node.
 * The package is "type": "module", so Node would otherwise treat them as ES modules.
 */
import { activityHierarchyBridge } from '../../src/shared/hierarchy/adapters/activity/bridge';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installActivityParser } from '../../src/activity/processAlgebra';

const LIB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public/activity-lib');
const cache = new Map();

export function loadActivityLib(rel) {
  const file = path.resolve(LIB, rel);
  if (cache.has(file)) return cache.get(file).exports;
  const module = { exports: {}, activityHierarchyBridge };
  cache.set(file, module);
  const code = fs.readFileSync(file, 'utf8');
  const localRequire = id => {
    if (id.endsWith('/src/shared/layout/core.js')) return layoutCore;
    const target = path.resolve(path.dirname(file), id.endsWith('.js') ? id : id + '.js');
    return loadActivityLib(path.relative(LIB, target));
  };
  if (file === path.join(LIB, 'pad/parser.js')) installActivityParser(globalThis);
  if (file === path.join(LIB, 'pad/layout.js')) globalThis.UMLLayoutCore = layoutCore;
  new Function('module', 'exports', 'require', code).call(module.exports, module, module.exports, localRequire);
  return module.exports;
}
