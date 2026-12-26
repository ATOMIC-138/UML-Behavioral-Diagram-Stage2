"""Run against Vite preview. Set CHROMIUM_PATH for a system Chromium."""
import json
import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[2]
url = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:5173'
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    page = browser.new_page(viewport={'width': 1680, 'height': 1050})
    page.set_default_timeout(8000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('dialog', lambda dialog: dialog.accept())

    def ready():
        page.goto(url)
        page.locator('#sample-select option').first.wait_for(state='attached')

    def button(name):
        page.get_by_role('button', name=name, exact=True).first.click()

    def save():
        with page.expect_download() as event:
            button('Save Project')
        return json.loads(event.value.path().read_text(encoding='utf-8'))

    def open_data(data, name='m2.project.json'):
        page.get_by_label('Open File (Smart)').set_input_files({
            'name': name, 'mimeType': 'application/json', 'buffer': json.dumps(data).encode()})
        if name.endswith('project.json'):
            page.locator('.global-banner').filter(has_text='Opened project').wait_for()

    def exchange():
        return save()['sharedLibraries']['exchange']

    def manager():
        panel = page.locator('details').filter(has=page.get_by_text('Shared Libraries', exact=True)).first
        if not panel.evaluate('el => el.open'):
            panel.locator('summary').first.click()
        return panel

    ready()
    panel = manager()
    button('Preview Station example')
    button('Commit import')
    panel.locator('select').first.select_option('usages')
    panel.get_by_role('button', name='i1', exact=True).click()
    # Draft of U1 must stay independent of U2's wrapper.
    row=panel.get_by_label('Record JSON')
    initial=row.input_value()
    row.fill(initial+' ')
    panel.get_by_label('Occurrence',exact=True).select_option('S3')
    expect(panel.get_by_role('button',name='Edit this use',exact=True)).to_be_disabled()
    panel.get_by_role('button',name='i2',exact=True).click()
    expect(panel.get_by_label('Pre-code')).to_have_value('logRetry()')
    panel.get_by_role('button',name='i1',exact=True).first.click()
    expect(row).to_have_value(initial+' ')
    panel.get_by_role('button',name='i2',exact=True).click()
    panel.get_by_label('Post-code').fill('U2 only')
    panel.get_by_label('Occurrence condition').select_option('C2')
    panel.get_by_role('button',name='U1',exact=False).filter(has_text='· U1').first.click()
    button('Discard draft')
    expect(panel.get_by_label('Occurrence', exact=True)).to_have_value('')
    expect(panel.get_by_label('Pre-code')).to_have_value('')
    expect(panel.get_by_label('Post-code')).to_have_value('')
    assert json.loads(initial)['conditionId']=='C1'
    expect(panel.get_by_label('Occurrence condition')).to_have_value(json.loads(initial)['conditionId'])
    button('Delete record')
    expect(panel.get_by_role('alert')).to_contain_text('S3')
    panel.get_by_label('Occurrence', exact=True).select_option('S3')
    panel.get_by_label('Occurrence condition').select_option('C2')
    code = '  logRetry();\n  '
    panel.get_by_label('Pre-code').fill(code)
    panel.get_by_label('Post-code').fill('audit();')
    button('Edit this use')
    saved = save()
    lib = saved['sharedLibraries']['exchange']
    by_site = {s['id']: u for u in lib['usages'] for s in u['sites']}
    assert by_site['S1']['id'] == 'U1' and by_site['S1']['wrapper'] is None
    assert by_site['S2']['id'] == 'U2' and by_site['S2']['wrapper'] == {'pre': 'logRetry()'}
    assert by_site['S3']['wrapper'] == {'pre': code,'post':'audit();'} and by_site['S3']['conditionId'] == 'C2'
    assert lib['processes'][1]['expression'] == 'i1 >> i2 >> ' + by_site['S3']['id']
    ready()
    open_data(saved)
    assert exchange()['usages'] == lib['usages']
    print('PASS protected deletion, split S3, sibling isolation and exact wrapper after reopening', flush=True)

    ready()
    sm = json.loads((root/'fixtures/rs-order-conversion.smd.json').read_text())
    edge = next(e for e in sm['edges'] if e['source'] == 'join')
    edge.update(id='m2-edge', guard='ready', effect='dispatch', sourceInteractionId='dispatch')
    open_data(sm, 'dispatch.smd.json')
    page.locator('[data-edge-label-id="m2-edge"]').first.click()
    page.get_by_role('region', name='Transition Label Controls').get_by_role('button', name='Edit Interaction').click()
    dialog = page.locator('.ie-card')
    dialog.get_by_label('Triggers, comma-separated').fill('call[read(a,b)], completion')
    dialog.get_by_label('Precode').fill(code)
    dialog.get_by_role('button', name='Save to Shared Library').click()
    expect(dialog).to_be_hidden()
    first = save()
    lib = first['sharedLibraries']['exchange']
    call, completion = lib['conditions'][0]['triggers']
    assert call['kind'] == 'call' and call['name'] == 'read' and call['arguments'] == ['a','b']
    assert completion == {'kind':'completion'}
    site = lib['usages'][0]['sites'][0]
    assert site['element'] == 'm2-edge' and site['diagram'] == 'SMD'
    assert lib['usages'][0]['wrapper']['pre'] == code
    print('PASS SMD publish from transition editor with nested arguments', flush=True)

    page.get_by_label('Open File (Smart)').set_input_files(root/'fixtures/afo/interaction/checkout.json')
    message = page.locator('.sequence-canvas-host .uml-message[data-id="occ2"] .dsd-message-label').first
    message.dblclick()
    dialog.get_by_label('Shared interaction').select_option(lib['interactions'][0]['id'])
    dialog.get_by_label('Guard（守衛條件）').fill('retry')
    dialog.get_by_role('button', name='Save to Shared Library').click()
    expect(dialog).to_be_hidden()
    second = save()
    lib = second['sharedLibraries']['exchange']
    assert len(lib['interactions']) == 1 and len(lib['usages']) == 2
    assert sorted(c['guard'] for c in lib['conditions']) == ['ready', 'retry']
    assert lib['usages'][0]['sites'][0] == site
    ready()
    open_data(second)
    message.dblclick()
    expect(dialog.get_by_label('Shared interaction')).to_have_value(lib['interactions'][0]['id'])
    expect(dialog.get_by_label('Guard（守衛條件）')).to_have_value('retry')
    expect(dialog.get_by_label('Update shared behavior')).not_to_be_checked()
    dialog.get_by_label('Name / Message label').fill('Read left sensor')
    dialog.get_by_label('Guard（守衛條件）').fill('retryAgain')
    dialog.get_by_role('button', name='Save interaction').click()
    expect(dialog).to_be_hidden()
    renamed = save()
    after = renamed['sharedLibraries']['exchange']
    assert after['interactions'] == lib['interactions']
    assert after['usages'][1]['sites'][0]['bindings']['name'] == 'Read left sensor'
    ready()
    open_data(renamed)
    message.dblclick()
    expect(dialog.get_by_label('Name / Message label')).to_have_value('Read left sensor')
    print('PASS local rename after reopening with shared behavior unchanged', flush=True)
    assert after['usages'][0] == lib['usages'][0]
    assert after['usages'][1]['sites'][0]['id'] == lib['usages'][1]['sites'][0]['id']
    assert after['conditions'][-1]['guard'] == 'retryAgain'
    print('PASS SMD to SD reuse, save/reopen, second local guard edit and stable sites', flush=True)

    ready()
    open_data(first)
    page.get_by_role('tab', name='Activity Diagram').click()
    activity = page.locator('.activity-workspace')
    activity.locator('[data-action=process-algebra]').click()
    activity.locator('#pa-source').fill('iWork . iWork . C')
    activity.locator('#pa-context').fill(json.dumps({'interactions': {'iWork': {'label':'Work','guard':'active'}}}))
    activity.locator('#pa-load').click()
    # Project v2 may store the drawing in a revision. Select the rendered action.
    actions = activity.locator('.node-hit').filter(has_text='Work')
    expect(actions).to_have_count(2)
    node_id = actions.last.get_attribute('data-id')
    actions.last.click()
    activity.locator('[data-cmd=edit-interaction]').click()
    dialog.get_by_label('Shared interaction').select_option(lib['interactions'][0]['id'])
    dialog.get_by_label('Guard（守衛條件）').fill('activityGuard')
    dialog.get_by_role('button', name='Save to Shared Library').click()
    expect(dialog).to_be_hidden()
    result = save()
    activity_lib = result['sharedLibraries']['exchange']
    assert len(activity_lib['interactions']) == 1 and len(activity_lib['usages']) == 2
    assert activity_lib['usages'][0]['sites'][0] == site
    assert activity_lib['usages'][1]['sites'][0]['element'] == node_id
    ready()
    open_data(result)
    activity.locator('.node-hit[data-id="' + node_id + '"]').click()
    activity.locator('[data-cmd=edit-interaction]').click()
    expect(dialog.get_by_label('Shared interaction')).to_have_value(lib['interactions'][0]['id'])
    expect(dialog.get_by_label('Guard（守衛條件）')).to_have_value('activityGuard')
    print('PASS SMD to AD shared interaction, local guard and project reopen', flush=True)
    ready()
    legacy = first
    del legacy['sharedLibraries']['exchange']
    open_data(legacy)
    migrated = save()
    data = migrated['sharedLibraries']['exchange']
    assert any(s['element'] == 'm2-edge' for u in data['usages'] for s in u['sites'])
    ready()
    open_data(migrated)
    assert exchange()['usages'] == data['usages']
    assert not errors, errors
    print('PASS legacy project migration, second open and no duplicate sites')
    browser.close()
