import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { DiagramWorkspaceHandle } from '../shared/diagramContract';
import type { Occurrence } from '../shared/libraries/occurrences';
import { ActivityWorkspace, type ActivityWorkspaceHandle } from './ActivityWorkspace';
import { InteractionOverviewWorkspace, type IodHandle } from './InteractionOverviewWorkspace';
import { SequenceWorkspace } from './SequenceWorkspace';
import { StateMachineWorkspace, type StateMachineWorkspaceHandle } from './StateMachineWorkspace';

const selectors = {
  'state-machine': ['g[data-edge-id]', 'data-edge-id'],
  sequence: ['g.dsd-message[data-id]', 'data-id'],
  activity: ['.node-hit[data-kind="node"]', 'data-id'],
  'interaction-overview': ['g[data-node]', 'data-node'],
};
const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));

// Isolated native workspace. Keep the editor inert and center its SVG on the
// exact occurrence without changing the stored camera, layout or selection.
export function OccurrenceDrawing({ entry }: { entry: Occurrence }) {
  const { kind, drawing } = entry.canvas!;
  const editor = useRef<DiagramWorkspaceHandle | null>(null);
  const [status, setStatus] = useState('Opening occurrence…');
  const [selected, setSelected] = useState(false);
  const display = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let disposed = false;
    async function open() {
      await frame();
      if (disposed) return;
      if (kind === 'activity') await (editor.current as ActivityWorkspaceHandle).whenReady();
      if (disposed) return;
      if (!editor.current?.prepareProjectSnapshot) throw Error('Workspace unavailable.');
      const restore = editor.current.prepareProjectSnapshot(structuredClone(drawing));
      flushSync(restore);
      await frame();
      await frame();
      if (disposed) return;
      const [selector, attribute] = entry.sequenceReference
        ? ['g.dsd-reference[data-id]', 'data-id'] : selectors[kind];
      const locate = () => [...document.querySelectorAll<SVGGraphicsElement>(selector)]
        .filter(el => el.getAttribute(attribute) === entry.element);
      const deadline = performance.now() + 2000;
      while (!disposed && !locate().length && performance.now() < deadline) await frame();
      if (disposed) return;
      const matches = locate();
      if (matches.length !== 1) throw Error('Occurrence hidden, missing or ambiguous in this drawing.');
      const target = matches[0];
      const svg = target.ownerSVGElement;
      if (!svg) throw Error('No diagram canvas.');
      // Freeze the native render before centering. An editor's pending fit or
      // viewport observer must not move the selected occurrence afterwards.
      const pane = display.current!;
      const drawingSvg = svg.cloneNode(true) as SVGSVGElement;
      drawingSvg.style.cssText = 'overflow:visible;display:block;width:100%;height:100%';
      pane.replaceChildren(drawingSvg);
      const focus = [...drawingSvg.querySelectorAll<SVGGraphicsElement>(selector)]
        .find(el => el.getAttribute(attribute) === entry.element)!;
      const box = focus.getBoundingClientRect();
      if (!box.width && !box.height) throw Error('The occurrence is hidden in this view.');
      const scale = Math.max(0.1, Math.min(2, (innerWidth - 80) / (box.width || 1), (innerHeight - 80) / (box.height || 1)));
      pane.style.transform = 'translate(' + (-scale*(box.x + box.width/2)) + 'px,' +
        (-scale*(box.y + box.height/2)) + 'px) scale(' + scale + ')';
      focus.setAttribute('aria-current', 'true');
      focus.setAttribute('data-selected-occurrence', entry.id);
      focus.setAttribute('tabindex', '0');
      focus.style.outline = '3px solid #db5800';
      focus.style.outlineOffset = '5px';
      flushSync(() => setSelected(true));
      focus.focus({ preventScroll: true });
    }
    open().catch(error => { if (!disposed) setStatus(String(error)); });
    return () => { disposed = true; };
  }, [entry, drawing, kind]);
  return <>
    {!selected && <p role="status" style={{ position: 'fixed' }}>{status}</p>}
    <div style={{ position: 'fixed', inset: 0, overflow: 'hidden', opacity: selected ? 1 : 0 }}>
      <div ref={display} className={kind === 'interaction-overview' ? 'iod' : kind + '-workspace'}
        style={{ position: 'absolute', width: '100%', height: '100%', transformOrigin: '0 0', left: selected ? '50%' : 0,
          top: selected ? '50%' : 0, pointerEvents: 'none' }} />
    </div>
    {!selected && <div className="app-shell" inert style={{ opacity: 0 }}>
      <div className="workspace-slot">
        {kind === 'state-machine' && <StateMachineWorkspace ref={editor as React.Ref<StateMachineWorkspaceHandle>} />}
        {kind === 'sequence' && <SequenceWorkspace ref={editor} />}
        {kind === 'activity' && <ActivityWorkspace ref={editor as React.Ref<ActivityWorkspaceHandle>} />}
        {kind === 'interaction-overview' && <InteractionOverviewWorkspace isActive ref={editor as React.Ref<IodHandle>} />}
      </div>
    </div>}
  </>;
}
