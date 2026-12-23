// Shared expansion AST, native action pins and a local overlay for external collections.
export const dataExample = {
  name: 'Data and expansion (local AD bindings)',
  pa: '([expansion[parallel,"orders"]]: iWork . C)',
  context: {
    interactions: {
      iWork: { label: 'Process Order', inputs: ['item : Order'], outputs: ['result : Receipt'] },
    },
    options: { dataBindings: {
      nodes: [
        { id: 'queue', type: 'centralBuffer', label: 'Pending', objectType: 'Order', state: 'ready' },
        { id: 'web', type: 'action', label: 'Web order', pins: [
          { id: 'webOrder', dir: 'out', name: 'web', type: 'Order', side: 'right' },
        ] },
        { id: 'desk', type: 'action', label: 'Desk order', pins: [
          { id: 'deskOrder', dir: 'out', name: 'desk', type: 'Order', side: 'left' },
        ] },
        { id: 'store', type: 'dataStore', label: 'Archive', objectType: 'Receipt' },
      ],
      edges: [
        { id: 'webFlow', from: 'web', to: 'queue' },
        { id: 'deskFlow', from: 'desk', to: 'queue' },
        { id: 'collect', from: 'queue', to: 'items' },
        { id: 'archive', from: 'results', to: 'store' },
      ],
    } },
  },
};
