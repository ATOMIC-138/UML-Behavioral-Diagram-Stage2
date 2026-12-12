"""Run from project root with baseline on 5174 and candidate on 5173."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

OUT = Path('docs/kn-layout/evidence')
OUT.mkdir(exist_ok=True, parents=True)


def run(browser, diagram, sample, version):
    page = browser.new_page(viewport={'width': 1600, 'height': 1000})
    page.set_default_timeout(7000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' and not m.location.get('url','').endswith('/favicon.ico') else None)
    page.on('dialog', lambda d: d.accept())
    page.goto('http://127.0.0.1:' + ('5174' if version == 'before' else '5173'))
    tab = {'smd': 'State Machine', 'ad': 'Activity', 'sd': 'Sequence'}[diagram]
    page.get_by_role('tab', name=tab).click()
    w = page.locator('.workspace-slot:not([hidden])')

    def click(name):
        w.get_by_role('button', name=name, exact=True).click()
        page.wait_for_timeout(300)

    def save():
        with page.expect_download() as event:
            page.keyboard.press('Control+s')
        return json.loads(event.value.path().read_bytes())

    if diagram == 'ad':
        w.locator('#sample-select').select_option(sample)
        if version == 'after':
            assert page.evaluate("typeof window.UMLLayoutCore.rankDag === 'function'")
    else:
        w.locator('select').first.select_option(sample)
        if diagram == 'smd':
            click('Load Preset')
            if sample == '0':
                w.locator('select').nth(1).select_option('TB')
    page.wait_for_timeout(450)
    initial = save()
    click('Auto Layout')
    if sample.startswith('pa:'):
        w.locator('[data-action=structured-layout]').click()
        page.wait_for_timeout(350)
    click('Fit to View')
    stem = diagram if sample in ['6', 'order-fulfilment', '2'] else diagram + '-' + sample.replace(':', '')
    page.screenshot(path=OUT / f'{stem}-{version}.png')
    canvas = w.locator({'smd': '.canvas-area svg', 'ad': '#canvas',
                        'sd': '.sequence-canvas-host svg'}[diagram]).first
    labels = canvas.locator('text').evaluate_all("""elements => elements
        .filter(e => e.textContent.trim() && e.checkVisibility())
        .map(e => e.getBoundingClientRect())
        .filter(r => r.width && r.height)
        .map(r => [r.left, r.top, r.right, r.bottom])""")
    overlaps = sum(min(a[2], b[2]) > max(a[0], b[0]) and min(a[3], b[3]) > max(a[1], b[1])
                   for i, a in enumerate(labels) for b in labels[:i])
    print(stem, version, 'SVG texts / overlapping pairs', len(labels), overlaps, flush=True)
    result = save()
    def semantic(data):
        fields = ('id label type umlKind pseudostateKind regionId parentId lane from to '
                  'source target sender receiver interaction guard messageIds memberNodes '
                  'entryNode childIds role name').split()
        return {k: sorted([{f: v[f] for f in fields if f in v} for v in data[k]],
                          key=lambda obj: obj['id'])
                for k in ('nodes', 'edges', 'regions', 'hierarchies', 'lifelines',
                          'messages', 'fragments') if k in data}

    def chronology(data):
        return [m['id'] for m in sorted(data['messages'], key=lambda m: m['y'])]

    assert semantic(initial) == semantic(result), stem
    if diagram == 'sd':
        assert chronology(initial) == chronology(result)
        assert len({l['x'] for l in result['lifelines']}) == len(result['lifelines'])
        if sample == '1':
            assert any(m['sender'] == m['receiver'] for m in result['messages'])
        if sample == '0':
            pairs = [(a, b) for a in result['fragments'] for b in result['fragments']
                     if set(b['messageIds']) < set(a['messageIds'])]
            assert pairs
            for a, b in pairs:
                for axis, size in [('x', 'width'), ('y', 'height')]:
                    assert a[axis] <= b[axis] and a[axis]+a[size] >= b[axis]+b[size]
    if sample == 'subactivity-nested':
        assert len(result['hierarchies']) == 3
    if diagram == 'smd':
        assert w.locator('select').nth(1).input_value() == ('TB' if sample == '0' else 'LR')
    if version == 'after' and stem in ('ad', 'sd'):
        selector = '.dsd-lifeline-header' if diagram == 'sd' else '#canvas .node-hit[data-id="browse"]'
        box = w.locator(selector).first.bounding_box()
        x, y = box['x'] + box['width']/2, box['y'] + box['height']/2
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x+24, y, steps=8)
        page.mouse.up()
        moved = save()
        key = 'lifelines' if diagram == 'sd' else 'nodes'
        assert [n['x'] for n in moved[key]] != [n['x'] for n in result[key]], stem
        click('Auto Layout')
        saved = save()
        assert semantic(saved) == semantic(result)
        page.get_by_role('tab', name='State Machine').click()
        page.locator('input[aria-label="Open File (Smart)"]').set_input_files({
            'name': stem+'.json', 'mimeType': 'application/json', 'buffer': json.dumps(saved).encode()})
        page.get_by_role('tab', name=tab, selected=True).wait_for()
        reopened = save()
        assert semantic(reopened) == semantic(result)
        if diagram == 'sd':
            assert chronology(reopened) == chronology(result)
    geometry = {k: v for k, v in result.items() if k not in ('meta', 'metadata')}
    snapshot = (geometry, len(labels), overlaps)
    if version == 'after':
        snapshots[stem] = snapshot
    else:
        assert snapshots[stem] == snapshot, stem
    print(stem, version, errors, flush=True)
    assert not errors, errors
    page.close()


if __name__ == '__main__':
    snapshots = {}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path='/usr/bin/chromium')
        for version in ['after', 'before']:
            for diagram, sample in [('smd','6'), ('ad','order-fulfilment'), ('sd','2'),
                                    ('smd','0'), ('ad','loan-application'),
                                    ('ad','subactivity-nested'), ('ad','pa:7'), ('sd','1'), ('sd','0')]:
                run(browser, diagram, sample, version)
        browser.close()
