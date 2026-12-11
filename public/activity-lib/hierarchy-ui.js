/*
 * Group I&P subactivity hierarchies: UI layer for the Q&T Activity editor.
 * Ported from julie0128ni/activity_diagram_IP (hierarchy-ui.js) and adapted to the
 * Stage 2 scoped editor: one instance per mounted editor, DOM work stays inside
 * rootEl, selection/props/undo/save are the editor's own (passed in as `api`).
 */
'use strict';
window.ActivityHierarchyUI = {
  create(api) {
    const H = window.ActivityHierarchy;
    const { rootEl, svg, state } = api;
    let draft = null;   // { id, ids: string[], entryNode }
    let menu = null;
    let locked = [];
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const r1 = v => Math.round(v * 10) / 10;

    function closeMenu() { if (menu) menu.remove(); menu = null; }
    function setDraft(value) {
      draft = value;
      for (const el of locked) el.inert = false;
      locked = [];
      if (value) {
        // Only the draft controls (canvas, context menu, props panel) stay usable.
        locked = [...rootEl.querySelectorAll('.toolbar, #sidebar > section:not(#props), dialog')].filter(el => !el.inert);
        for (const el of locked) el.inert = true;
        svg.focus({ preventScroll: true });
      }
    }
    function reset() { setDraft(null); closeMenu(); }

    /** Frames sorted outermost first so inner frames are drawn (and hit) on top. */
    function frames(doc) {
      if (!doc.hierarchies || !doc.hierarchies.length) return [];
      if (!draft) H.refresh(doc);
      return doc.hierarchies.filter(h => h.geometry)
        .sort((a, b) => b.geometry.width * b.geometry.height - a.geometry.width * a.geometry.height);
    }
    const rectAttrs = g => `x="${r1(g.x)}" y="${r1(g.y)}" width="${r1(g.width)}" height="${r1(g.height)}" rx="8"`;

    /** The dashed subactivity boundaries; `clean` is the export variant (no selection colours). */
    function frameMarkup(doc, clean) {
      return frames(doc).map(h => {
        let cls = 'hierarchy-frame';
        if (!clean && draft && draft.id === h.id) cls += ' draft';
        else if (!clean && api.selected('hierarchy', h.id)) cls += ' selected';
        const style = clean ? ' fill="none" stroke="#475569" stroke-width="2" stroke-dasharray="3 5"' : '';
        return `<rect class="${cls}" data-hierarchy="${esc(h.id)}" ${rectAttrs(h.geometry)}${style}/>`;
      }).join('');
    }
    /** Stroke-only hit targets, in the editor's own data-kind hit layer. */
    function hitMarkup(doc) {
      return frames(doc).map(h => `<rect class="hierarchy-hit" data-kind="hierarchy" data-id="${esc(h.id)}" ${rectAttrs(h.geometry)}><title>${esc(h.name || 'Subactivity')}（點選邊框，右鍵開啟選單）</title></rect>`).join('');
    }
    /** Member boxes for the selected subactivity, coloured candidates while modifying one. */
    function overlayMarkup(doc) {
      const box = (n, cls) => `<rect class="${cls}" x="${r1(n.x - 4)}" y="${r1(n.y - 4)}" width="${r1(n.width + 8)}" height="${r1(n.height + 8)}" rx="4"/>`;
      let s = '';
      if (draft) {
        const h = H.get(doc, draft.id);
        const colours = h ? H.candidates(doc, h, draft.ids) : {};
        for (const n of doc.nodes) if (colours[n.id]) s += box(n, 'hierarchy-' + colours[n.id]);
      } else if (state.sel && state.sel.kind === 'hierarchy') {
        const h = H.get(doc, state.sel.id);
        if (h) for (const id of h.memberNodes) { const n = doc.nodes.find(x => x.id === id); if (n) s += box(n, 'member-box'); }
      }
      return s;
    }

    // -------------------------------------------------------- commands --
    function create(root, mode, id) {
      const h = api.mutate(() => H.create(state.doc, root, mode, id), { hierarchyEdit: true });
      if (h) { api.select('hierarchy', h.id); api.render(); }
      api.toast('已建立子活動（Subactivity）；按 Save to Browser 或 Save JSON 保存。');
    }
    function remove(id) {
      api.mutate(() => H.remove(state.doc, id), { hierarchyEdit: true });
      api.select(null); api.render();
      api.toast('已移除子活動；節點與連線都保留。');
    }
    function modify(id) {
      if (state.drag) return;
      const h = H.get(state.doc, id);
      if (!h) return;
      api.select('hierarchy', id);
      setDraft({ id, ids: [...h.memberNodes], entryNode: h.entryNode });
      api.renderProps(); api.render();
      api.toast('橘色：可移除；綠色：可加入；藍色：必須保留。完成後右鍵外框或在右側面板 Accept／Reject。', 6000);
    }
    function reject() {
      closeMenu(); setDraft(null);
      api.renderProps(); api.render();
      api.toast('已捨棄修改（Reject Update）。');
    }
    function accept() {
      const d = state.doc, h = H.get(d, draft.id), ids = draft.ids;
      const v = H.proposal(d, h, ids);
      if (!v.ok) throw new Error(v.message);
      api.mutate(() => H.accept(d, h, ids), { hierarchyEdit: true, acceptHierarchyDraft: true });
      setDraft(null);
      api.renderProps(); api.render();
      api.save();
    }
    const COMMANDS = {
      'hierarchy-root': id => create(id, 'root'),
      'hierarchy-enclosing': id => create(null, 'enclosing', id),
      'hierarchy-nested': id => create(null, 'nested', id),
      'hierarchy-remove': id => remove(id),
      'hierarchy-modify': id => modify(id),
      'hierarchy-accept': () => accept(),
      'hierarchy-reject': () => reject(),
    };
    /** Runs a hierarchy command from the props panel or context menu; false if `cmd` is not one. */
    function run(cmd, id) {
      const fn = COMMANDS[cmd];
      if (!fn) return false;
      try { fn(id); } catch (err) { api.toast(err.message, 5000); }
      return true;
    }

    // ----------------------------------------------------- props panel --
    function propsMarkup(doc, id) {
      const h = H.get(doc, id);
      if (!h) return null;
      if (draft && draft.id === id) {
        return `<h2>修改子活動 ${esc(h.name || h.id)}</h2>
          <div class="row"><label>暫定入口</label><span>${esc(draft.entryNode || '—')}</span></div>
          <div class="row"><label>草稿成員</label><span>${draft.ids.length} 個節點</span></div>
          <p class="muted small">點擊節點增減成員：<span class="hier-key removable">橘</span>可移除、<span class="hier-key addable">綠</span>可加入、<span class="hier-key fixed">藍</span>必須保留。Esc 捨棄。</p>
          <div class="btn-row"><button data-cmd="hierarchy-accept" class="btn-accent">Accept Update</button><button data-cmd="hierarchy-reject">Reject Update</button></div>`;
      }
      const name = n => { const x = doc.nodes.find(y => y.id === n); return x ? (x.label || x.id) : n; };
      const parent = h.parentId ? H.get(doc, h.parentId) : null;
      const sync = doc.meta && doc.meta.processAlgebraSynchronized;
      return `<h2>子活動 ${esc(h.name || 'Subactivity')}</h2>
        <div class="row"><label>入口</label><span>${esc(name(h.entryNode))}</span></div>
        <div class="row"><label>成員</label><span>${h.memberNodes.map(n => esc(name(n))).join('、')}</span></div>
        <div class="row"><label>上層</label><span>${parent ? esc(parent.name || parent.id) : '（最上層）'}</span></div>
        <div class="row"><label>介面</label><span>輸入 ${(h.interface && h.interface.inputs || []).length}、輸出 ${(h.interface && h.interface.outputs || []).length} 條跨界連線</span></div>
        <p class="muted small" style="overflow-wrap:anywhere">${esc(h.id)}${sync === false ? ' · 程序代數需重新同步' : ''}</p>
        <div class="btn-row"><button data-cmd="hierarchy-enclosing">Create Enclosing Subactivity</button><button data-cmd="hierarchy-nested">Create Nested Subactivity</button></div>
        <div class="btn-row"><button data-cmd="hierarchy-modify">Modify Subactivity</button><button class="danger" data-cmd="hierarchy-remove">Remove Subactivity（保留節點）</button></div>`;
    }

    // ---------------------------------------------------- canvas input --
    /** Pointer down on the canvas while modifying: toggles membership. True when handled. */
    function pointerDown(t) {
      closeMenu();
      if (!draft) return false;
      if (t.kind !== 'node') return true;
      const h = H.get(state.doc, draft.id);
      const next = draft.ids.includes(t.id) ? draft.ids.filter(x => x !== t.id) : [...draft.ids, t.id];
      const v = H.proposal(state.doc, h, next);
      if (v.ok) { draft.ids = next; draft.entryNode = v.root; api.renderProps(); }
      else api.toast(v.message, 5000);
      api.render();
      return true;
    }
    function popup(e, items) {
      closeMenu();
      menu = document.createElement('div');
      menu.className = 'hierarchy-menu';
      menu.setAttribute('role', 'menu');
      for (const [label, cmd, id] of items) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.disabled = !cmd;
        b.setAttribute('role', 'menuitem');
        b.addEventListener('click', () => { closeMenu(); run(cmd, id); });
        menu.append(b);
      }
      rootEl.append(menu);
      menu.style.left = Math.max(0, Math.min(e.clientX, innerWidth - menu.offsetWidth - 6)) + 'px';
      menu.style.top = Math.max(0, Math.min(e.clientY, innerHeight - menu.offsetHeight - 6)) + 'px';
      const first = menu.querySelector('button:not(:disabled)');
      if (first) first.focus({ preventScroll: true });
    }
    const onContextMenu = e => {
      if (!state.doc || !api.isActive()) return;
      const t = api.infoAt(e);
      if (t.kind !== 'node' && t.kind !== 'hierarchy') return;
      e.preventDefault();
      if (draft) {
        if (t.kind === 'hierarchy' && t.id === draft.id) popup(e, [['Modify Subactivity', null], ['Accept Update', 'hierarchy-accept'], ['Reject Update', 'hierarchy-reject']]);
        else api.toast('請先 Accept 或 Reject 目前的子活動修改。');
        return;
      }
      if (t.kind === 'node') { popup(e, [['Create Subactivity Rooted Here', 'hierarchy-root', t.id]]); return; }
      api.select('hierarchy', t.id); api.render();
      popup(e, [
        ['Create Enclosing Subactivity', 'hierarchy-enclosing', t.id],
        ['Create Nested Subactivity', 'hierarchy-nested', t.id],
        ['Remove Subactivity', 'hierarchy-remove', t.id],
        ['Modify Subactivity', 'hierarchy-modify', t.id],
      ]);
    };
    const onDocPointerDown = e => { if (menu && !menu.contains(e.target)) closeMenu(); };
    svg.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('pointerdown', onDocPointerDown, true);

    /** Keyboard while modifying (called by the editor's active-tab key handler). True when handled. */
    function keyDown(e) {
      if (!draft) return false;
      if (e.key === 'Escape') { e.preventDefault(); reject(); return true; }
      if (e.key === 'Tab' || (menu && menu.contains(e.target) && (e.key === 'Enter' || e.key === ' '))) return true;
      if (rootEl.querySelector('#props').contains(e.target)) return true;
      e.preventDefault();
      return true;
    }

    return {
      frameMarkup, hitMarkup, overlayMarkup, propsMarkup, pointerDown, keyDown, run, reset,
      active: () => !!draft,
      destroy() {
        reset();
        svg.removeEventListener('contextmenu', onContextMenu);
        document.removeEventListener('pointerdown', onDocPointerDown, true);
      },
    };
  },
};
