import { detectDiagramKind } from '../shared/diagramContract';
import type { DiagramConversion } from './convertDiagram';

const param = 'converted';
const storagePrefix = 'uml-stage2:conversion-preview:';

export function openConversionPreview(conversion: DiagramConversion, browser: Window = window): string | null {
  const url = new URL(browser.location.href);
  const token = crypto.randomUUID();
  const key = storagePrefix + token;
  url.searchParams.delete('reference');
  url.searchParams.set(param, token);
  url.hash = '';
  // Same-origin handoff. Only a random key appears in the address, and the
  // result moves into the preview's own session once it has loaded.
  browser.localStorage.setItem(key, JSON.stringify(conversion));
  browser.setTimeout(() => browser.localStorage.removeItem(key), 60_000);
  try {
    // With noopener the browser may return null even when it opens the tab.
    return browser.open(url.href, '_blank', 'noopener,noreferrer') ? null : url.href;
  } catch {
    return url.href;
  }
}

export function readConversionPreview(browser: Window): DiagramConversion | null {
  const token = new URL(browser.location.href).searchParams.get(param);
  if (!token || !/^[0-9a-f-]{36}$/i.test(token)) return null;
  const key = storagePrefix + token;
  try {
    const transient = browser.localStorage.getItem(key);
    const value = JSON.parse(transient ?? browser.sessionStorage.getItem(key) ?? 'null') as Partial<DiagramConversion> | null;
    if (value && typeof value.file === 'string' && typeof value.name === 'string' &&
        value.kind && detectDiagramKind(JSON.parse(value.file)) === value.kind) {
      if (transient) {
        browser.sessionStorage.setItem(key, transient);
        browser.localStorage.removeItem(key);
      }
      return {
        kind: value.kind, name: value.name, file: value.file,
        ...(value.kind === 'activity' && value.activityProjection && { activityProjection: value.activityProjection }),
      };
    }
  } catch {
    // An unavailable or invalid preview has no document to import.
  }
  return null;
}
