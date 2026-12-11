import { useEffect, useState } from 'react';
import type { TransitionEdge } from '../types/graph';
import type { AugmentedInteraction } from '../types/transitionLabel';

interface TransitionLabelModalProps {
  edge: TransitionEdge | null;
  onClose(): void;
  onSave(edgeId: string, updated: AugmentedInteraction): void;
  onOpenProcessAlgebra?(paRefOrExpr: string): void;
}

export function TransitionLabelModal({
  edge,
  onClose,
  onSave,
  onOpenProcessAlgebra,
}: TransitionLabelModalProps) {
  const [triggersText, setTriggersText] = useState('');
  const [localGuard, setLocalGuard] = useState('');
  const [inheritedGuards, setInheritedGuards] = useState<string[]>([]);
  const [inheritedSources, setInheritedSources] = useState<string[]>([]);
  const [precode, setPrecode] = useState('');
  const [postcode, setPostcode] = useState('');
  const [name, setName] = useState('');
  const [smdName, setSmdName] = useState('');
  const [signature, setSignature] = useState('');
  const [paRef, setPaRef] = useState('');
  const [paExpression, setPaExpression] = useState('');
  const [transitionKind, setTransitionKind] = useState('');

  useEffect(() => {
    if (!edge) return;
    const inter = edge.interaction;
    setTriggersText((inter?.condition?.triggers ?? []).join(', '));
    setLocalGuard(inter?.condition?.localGuard ?? '');
    setInheritedGuards(inter?.condition?.inheritedGuards ?? []);
    setInheritedSources(inter?.condition?.inheritedSources ?? []);
    setPrecode(inter?.wrapper?.precode ?? '');
    setPostcode(inter?.wrapper?.postcode ?? '');
    setName(inter?.behavior?.name ?? edge.label ?? '');
    setSmdName(inter?.behavior?.smdName ?? '');
    setSignature(inter?.behavior?.signature ?? '');
    setPaRef(inter?.behavior?.paRef ?? '');
    setPaExpression(inter?.behavior?.paExpression ?? '');
    const kindVal = inter?.behavior?.attributes?.transitionKind;
    setTransitionKind(typeof kindVal === 'string' ? kindVal : '');
  }, [edge]);

  if (!edge) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const attrs: Record<string, unknown> = {
      ...(edge.interaction?.behavior?.attributes ?? {}),
    };
    if (transitionKind.trim()) {
      attrs.transitionKind = transitionKind.trim();
    } else {
      delete attrs.transitionKind;
    }

    onSave(edge.id, {
      condition: {
        triggers: triggersText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        localGuard: localGuard.trim() || undefined,
        inheritedGuards: inheritedGuards.length > 0 ? [...inheritedGuards] : undefined,
        inheritedSources: inheritedSources.length > 0 ? [...inheritedSources] : undefined,
      },
      wrapper: {
        precode: precode.trim() || undefined,
        postcode: postcode.trim() || undefined,
      },
      behavior: {
        name: name.trim() || undefined,
        smdName: smdName.trim() || undefined,
        signature: signature.trim() || undefined,
        paRef: paRef.trim() || undefined,
        paExpression: paExpression.trim() || undefined,
        attributes: Object.keys(attrs).length > 0 ? attrs : undefined,
      },
    });
    onClose();
  };

  const paTarget = paRef.trim() || paExpression.trim();

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Edit Transition Interaction">
      <form className="modal-card" onSubmit={handleSubmit}>
        <div className="modal-header">
          <h2>編輯轉移互動（{edge.id}）</h2>
          <button type="button" onClick={onClose}>✕</button>
        </div>

        <div className="modal-body">
          <fieldset>
            <legend>Condition（觸發與守衛條件）</legend>
            <label>
              Triggers（多個以逗號分隔，如 signal[start], after[5s]）
              <input value={triggersText} onChange={(e) => setTriggersText(e.target.value)} />
            </label>
            <label>
              Local Guard（本地布林條件，如 ready && i &lt; 3）
              <input value={localGuard} onChange={(e) => setLocalGuard(e.target.value)} />
            </label>
            {inheritedGuards.length > 0 && (
              <div className="inherited-box">
                <strong>Inherited / Enclosing PA Guards（唯讀保留，不會被覆蓋）：</strong>
                <div>{inheritedGuards.join(' && ')}</div>
                {inheritedSources.length > 0 && (
                  <small>來源：{inheritedSources.join(', ')}</small>
                )}
              </div>
            )}
          </fieldset>

          <fieldset>
            <legend>Wrapper（前後置程式碼）</legend>
            <label>
              Precode（執行前，顯示時不加 pre:）
              <input value={precode} onChange={(e) => setPrecode(e.target.value)} placeholder="例如：i = 0" />
            </label>
            <label>
              Postcode（執行後，顯示時自動加 post:）
              <input value={postcode} onChange={(e) => setPostcode(e.target.value)} placeholder="例如：i++" />
            </label>
          </fieldset>

          <fieldset>
            <legend>Behavior（行為資訊）</legend>
            <label>
              Interaction Name（預設名稱）
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：ProcessOrder" />
            </label>
            <label>
              SMD-specific Name（SMD 優先顯示名稱）
              <input value={smdName} onChange={(e) => setSmdName(e.target.value)} />
            </label>
            <label>
              Operation Signature（操作簽章）
              <input
                value={signature}
                onChange={(e) => setSignature(e.target.value)}
                placeholder="例如：Order.process(In: order; Out: result)"
              />
            </label>
            <label>
              Process Algebra Reference（PA 參照）
              <div className="inline-row">
                <input value={paRef} onChange={(e) => setPaRef(e.target.value)} placeholder="例如：ref ProcessOrder" />
                {paTarget && onOpenProcessAlgebra && (
                  <button type="button" onClick={() => onOpenProcessAlgebra(paTarget)}>
                    開啟 PA
                  </button>
                )}
              </div>
            </label>
            <label>
              Process Algebra Expression（行內 PA 運算式）
              <textarea
                rows={2}
                value={paExpression}
                onChange={(e) => setPaExpression(e.target.value)}
              />
            </label>
            <label>
              Transition Kind / Attribute
              <input value={transitionKind} onChange={(e) => setTransitionKind(e.target.value)} placeholder="例如：external / local" />
            </label>
          </fieldset>
        </div>

        <div className="modal-footer">
          <button type="button" onClick={onClose}>取消</button>
          <button type="submit" className="primary">儲存互動</button>
        </div>
      </form>
    </div>
  );
}