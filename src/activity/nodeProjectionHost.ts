import * as UMLLayoutCore from '../shared/layout/core.js';
import { installActivityParser } from './processAlgebra';

Object.assign(globalThis, { UMLLayoutCore });
installActivityParser(globalThis as Parameters<typeof installActivityParser>[0]);
