import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { readConversionPreview } from './conversion/preview';
import { clampEditorScale, classifyEdit, isEditableKeyboardTarget, isEditorSelection, pointerDelta, registerEditorKeyboard, sameEditorSelection, selectionIdentity, translateViewport, zoomViewportAt } from './editor/graphicalEditingServices';
import './index.css';

declare global {
  interface Window {
    umlGraphicalEditing: {
      clampEditorScale: typeof clampEditorScale;
      classifyEdit: typeof classifyEdit;
      isEditableKeyboardTarget: typeof isEditableKeyboardTarget;
      isEditorSelection: typeof isEditorSelection;
      pointerDelta: typeof pointerDelta;
      registerEditorKeyboard: typeof registerEditorKeyboard;
      sameEditorSelection: typeof sameEditorSelection;
      selectionIdentity: typeof selectionIdentity;
      translateViewport: typeof translateViewport;
      zoomViewportAt: typeof zoomViewportAt;
    };
  }
}

window.umlGraphicalEditing = { clampEditorScale, classifyEdit, isEditableKeyboardTarget, isEditorSelection, pointerDelta, registerEditorKeyboard, sameEditorSelection, selectionIdentity, translateViewport, zoomViewportAt };

const preview = readConversionPreview(window);
const expiredPreview = new URLSearchParams(window.location.search).has('converted') && !preview;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {expiredPreview
      ? <p role="alert">轉換結果已失效。請回原視窗重新轉換。</p>
      : <App preview={preview} />}
  </StrictMode>,
);
