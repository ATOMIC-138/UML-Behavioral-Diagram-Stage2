import type { TransitionEdge } from '../types/graph';
import type { LabelLineBreak, LabelStyle } from '../types/transitionLabel';
import { DEFAULT_LABEL_STYLE } from '../model/interactionLabel';

interface LabelFormatPopoverProps {
  edge: TransitionEdge | null;
  onClose(): void;
  onChangeStyle(edgeId: string, style: LabelStyle): void;
  /** Stage 2: manual line breaks from Group L's standalone label page (optional). */
  onChangeLineBreaks?(edgeId: string, breaks: LabelLineBreak[] | undefined): void;
}

const LINE_BREAK_OPTIONS: { value: LabelLineBreak; label: string }[] = [
  { value: 'afterCondition', label: 'After condition: trigger [guard] / ↵（條件之後換行）' },
  { value: 'afterPre', label: 'After precode（Precode 之後換行）' },
  { value: 'afterBehavior', label: 'After behavior（Behavior 之後換行）' },
];

export function LabelFormatPopover({ edge, onClose, onChangeStyle, onChangeLineBreaks }: LabelFormatPopoverProps) {
  if (!edge) return null;
  const style = { ...DEFAULT_LABEL_STYLE, ...(edge.labelStyle ?? {}) };

  const update = (patch: Partial<LabelStyle>) => {
    onChangeStyle(edge.id, { ...style, ...patch });
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Format Transition Label">
      <div className="modal-card compact">
        <div className="modal-header">
          <h2>Label Format（標籤外觀格式）— {edge.id}</h2>
          <button type="button" onClick={onClose}>✕</button>
        </div>

        <div className="modal-body">
          <label>
            Font Family（字型）
            <select value={style.fontFamily} onChange={(e) => update({ fontFamily: e.target.value })}>
              <option value="system-ui, -apple-system, sans-serif">System Sans</option>
              <option value="ui-monospace, Consolas, monospace">Monospace</option>
              <option value="Georgia, 'Times New Roman', serif">Serif</option>
            </select>
          </label>

          <label>
            Font Size（字號）: {style.fontSize}px
            <input
              type="range"
              min={10}
              max={22}
              value={style.fontSize}
              onChange={(e) => update({ fontSize: Number(e.target.value) })}
            />
          </label>

          <label>
            Font Weight（粗細）
            <select
              value={style.fontWeight}
              onChange={(e) => update({ fontWeight: e.target.value as 'normal' | 'bold' })}
            >
              <option value="normal">Normal（一般）</option>
              <option value="bold">Bold（粗體）</option>
            </select>
          </label>

          <label>
            Alignment（對齊）
            <select
              value={style.textAlign}
              onChange={(e) => update({ textAlign: e.target.value as 'left' | 'center' | 'right' })}
            >
              <option value="left">Left（靠左）</option>
              <option value="center">Center（置中）</option>
              <option value="right">Right（靠右）</option>
            </select>
          </label>

          <label>
            Text-box Width, wraps automatically（文字框寬度，自動換行）: {style.boxWidth}px
            <input
              type="range"
              min={90}
              max={420}
              step={10}
              value={style.boxWidth}
              onChange={(e) => update({ boxWidth: Number(e.target.value) })}
            />
          </label>
          {onChangeLineBreaks && (
            <fieldset>
              <legend>Line Breaks（換行設定）</legend>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={edge.labelLineBreaks === undefined}
                  onChange={(e) => onChangeLineBreaks(edge.id, e.target.checked ? undefined : [])}
                />
                Automatic: one action per line（自動，每個動作各佔一行）
              </label>
              {LINE_BREAK_OPTIONS.map((option) => (
                <label key={option.value} className="checkbox-row">
                  <input
                    type="checkbox"
                    disabled={edge.labelLineBreaks === undefined}
                    checked={edge.labelLineBreaks?.includes(option.value) ?? false}
                    onChange={(e) => {
                      const current = new Set(edge.labelLineBreaks ?? []);
                      if (e.target.checked) current.add(option.value);
                      else current.delete(option.value);
                      onChangeLineBreaks(edge.id, LINE_BREAK_OPTIONS.map((o) => o.value).filter((v) => current.has(v)));
                    }}
                  />
                  {option.label}
                </label>
              ))}
            </fieldset>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" onClick={() => onChangeStyle(edge.id, { ...DEFAULT_LABEL_STYLE })}>
            Reset Format（重設格式）
          </button>
          <button type="button" className="primary" onClick={onClose}>Done（完成）</button>
        </div>
      </div>
    </div>
  );
}