import { useLayoutEffect, useRef } from 'react';
import type { OutputAction } from '../editor/diagramOutput';
import type { ContextMenu, MenuAction } from '../editor/useDiagramInteraction';

interface StateMachineRegionMenuProps {
  menu: ContextMenu;
  isModifying: boolean;
  onHierarchyAction: (action: MenuAction) => void;
  onOutput: (action: OutputAction) => void;
  onDismiss: () => void;
  onOpenWindow: (regionId: string) => void;
  outputBusy: boolean;
}

export function StateMachineRegionMenu({
  menu, isModifying, onHierarchyAction, onOutput, onDismiss, onOpenWindow, outputBusy,
}: StateMachineRegionMenuProps) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const panel = ref.current;
    const canvas = panel?.parentElement;
    if (!panel || !canvas) return;
    panel.style.left = `${Math.max(0, Math.min(menu.x, canvas.clientWidth - panel.offsetWidth))}px`;
    panel.style.top = `${Math.max(0, Math.min(menu.y, canvas.clientHeight - panel.offsetHeight))}px`;
    panel.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  }, [menu]);

  if (menu.target === 'edge') return null;

  return (
    <div
      ref={ref}
      className="context-menu state-machine-region-menu"
      role="menu"
      aria-label="Submachine"
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onDismiss();
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
          const current = items.findIndex((item) => item === document.activeElement);
          const step = event.key === 'ArrowDown' ? 1 : -1;
          items[(current + step + items.length) % items.length]?.focus();
        }
      }}
    >
      {isModifying ? (
        <>
          <button type="button" role="menuitem" disabled>Modify Submachine</button>
          <button type="button" role="menuitem" onClick={() => onHierarchyAction('accept')}>Accept Update</button>
          <button type="button" role="menuitem" onClick={() => onHierarchyAction('reject')}>Reject Update</button>
        </>
      ) : menu.target === 'state' ? (
        <button type="button" role="menuitem" onClick={() => onHierarchyAction('rooted')}>
          Create Submachine Rooted Here
        </button>
      ) : (
        <>
          <button type="button" role="menuitem" onClick={() => onHierarchyAction('focus')}>Focus Region</button>
          <button type="button" role="menuitem" onClick={() => onHierarchyAction('enclosing')}>Create Enclosing Submachine</button>
          <button type="button" role="menuitem" onClick={() => onHierarchyAction('nested')}>Create Nested Submachine</button>
          <button type="button" role="menuitem" onClick={() => onHierarchyAction('modify')} disabled={!menu.collapse}>
            Modify Submachine
          </button>
          <div className="context-menu-divider" role="separator" />
          <button type="button" role="menuitem" onClick={() => onHierarchyAction(menu.collapse ? 'collapse' : 'expand')}>
            {menu.collapse ? 'Collapse Region' : 'Expand Region'}
          </button>
          {menu.displayMode === 'hidden' || menu.displayMode === 'faded' || menu.displayMode === 'compact' ? (
            <button type="button" role="menuitem" onClick={() => onHierarchyAction('expand')}>Show Submachine Normally</button>
          ) : null}
          {menu.collapse && menu.displayMode !== 'hidden' && (
            <>
              {menu.displayMode !== 'faded' && (
                <button type="button" role="menuitem" onClick={() => onHierarchyAction('fade')}>Fade Submachine</button>
              )}
              <button type="button" role="menuitem" onClick={() => onHierarchyAction('hide')}>Hide Submachine Contents</button>
            </>
          )}
          {menu.displayMode !== 'compact' && (
            <button type="button" role="menuitem" onClick={() => onHierarchyAction('compact')}>Expand Compactly</button>
          )}
          <button type="button" role="menuitem" onClick={() => onOpenWindow(menu.outputRegionId)}>Open in New Window</button>
          <button type="button" role="menuitem" onClick={() => onOutput('print')} disabled={outputBusy}>
            Print Submachine...
          </button>
          <button type="button" role="menuitem" onClick={() => onOutput('pdf')} disabled={outputBusy}>
            Export Submachine to PDF...
          </button>
        </>
      )}
    </div>
  );
}
