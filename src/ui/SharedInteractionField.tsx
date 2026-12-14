import { useEffect, useRef } from 'react';
import { mountInteractionEditor, type InteractionEditorOptions } from '../shared/interactionEditor.js';
import '../shared/interactionEditor.css';

export function SharedInteractionField(props: InteractionEditorOptions) {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  latest.current = props;
  // Keep the same panel during native property edits; rebuild only if selection/reference changes.
  useEffect(() => {
    if (!host.current) return;
    return mountInteractionEditor(host.current, {
      ...latest.current,
      onLink: (id) => latest.current.onLink(id),
      onApplyName: latest.current.onApplyName ? (name) => latest.current.onApplyName?.(name) : undefined,
    });
  }, [props.kind, props.element.sharedInteractionId]);
  return <div ref={host} />;
}
