"""Verify F1 with Playwright against a running Vite server."""
import argparse
import json
from pathlib import Path
from xml.etree import ElementTree

from playwright.sync_api import expect, sync_playwright


def open_file(page, path):
    with page.expect_file_chooser() as chooser:
        page.get_by_role("button", name="Open File (Smart)").click()
    chooser.value.set_files(path)


def download(page, name, path):
    with page.expect_download() as event:
        page.get_by_role("button", name=name, exact=True).click()
    event.value.save_as(path)


def run(page, url, output):
    page.set_default_timeout(8_000)
    repo = Path(__file__).resolve().parents[4]
    fixture = repo / "fixtures/afo/interaction/checkout.json"
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(url)
    open_file(page, fixture)
    workspace = page.get_by_role("navigation", name="循序圖工具列")
    expect(workspace).to_be_visible()
    title = page.locator(".sequence-canvas-host .sd-frame > text")
    expect(title).to_have_text("sd Checkout(in order: Order, inout total: Money, return result: Receipt)")
    guards = page.locator(".sequence-canvas-host .uml-fragment-guard")
    expect(guards).to_have_text(["[approved]", "[manualReview]"])

    title.dblclick()
    frame = page.get_by_role("dialog", name="Edit SD frame")
    frame.get_by_label("Interaction name").fill("Checkout reviewed")
    frame.get_by_role("group", name="Parameter 2").get_by_label("Direction").select_option("out")
    frame.get_by_role("group", name="Parameter 2").get_by_label("Type").fill("Amount")
    frame.get_by_role("group", name="Parameter 3").get_by_role("button", name="Remove parameter").click()
    frame.get_by_role("button", name="Add parameter").click()
    parameter = frame.get_by_role("group", name="Parameter 3")
    parameter.get_by_label("Name", exact=True).fill("audit")
    parameter.get_by_label("Direction").select_option("return")
    parameter.get_by_label("Type").fill("Receipt")
    frame.get_by_role("button", name="Save SD frame").click()
    expect(title).to_have_text("sd Checkout reviewed(in order: Order, out total: Amount, return audit: Receipt)")

    def message(message_id):
        return page.locator(f'.sequence-canvas-host .uml-message[data-id="{message_id}"]')

    dialog = page.get_by_role("dialog", name="Edit Interaction")
    message("occ2").locator(".dsd-message-label").first.dblclick()
    dialog.get_by_label("Name / Message label").fill("Manual charge")
    dialog.get_by_label("Guard（守衛條件）").fill("manualPermit")
    dialog.get_by_label("Callee / Receiver").select_option("c")
    dialog.get_by_label("Actual arguments").fill("review(total, 2)")
    dialog.get_by_label("Result destination").fill("manualReceipt")
    dialog.get_by_role("button", name="Save interaction").click()
    expect(dialog).to_be_hidden()
    expect(message("occ1")).to_contain_text("accountActive")
    expect(message("occ2")).to_contain_text("manualPermit")

    message("occ1").locator(".dsd-message-label").first.dblclick()
    dialog.get_by_label("Edit scope").select_option("definition")
    dialog.get_by_label("Name / Message label").fill("Automatic charge")
    dialog.get_by_label("Guard（守衛條件）").fill("autoPermit")
    dialog.get_by_label("Actual arguments").fill("price")
    dialog.get_by_label("Result destination").fill("autoReceipt")
    expect(dialog.get_by_label("Operation Signature")).to_have_value("Ledger.capture(amount: Money): Receipt")
    dialog.get_by_role("button", name="Save interaction").click()
    expect(dialog).to_be_hidden()

    workspace.get_by_role("button", name="Save to Browser").click()
    page.reload()
    page.get_by_role("tab", name="Sequence Diagram 循序圖").click()
    workspace.get_by_role("button", name="開啟瀏覽器存檔").click()
    saved_row = page.get_by_role("dialog", name="開啟已儲存的循序圖").get_by_role("listitem").filter(has_text="f1-checkout")
    saved_row.get_by_role("button", name="開啟", exact=True).click()
    expect(title).to_contain_text("Checkout reviewed")
    workspace.get_by_role("button", name="Auto Layout").click()
    workspace.get_by_role("button", name="Fit to View").click()
    expect(message("occ1")).to_contain_text("autoPermit")
    expect(message("occ2")).to_contain_text("manualPermit")
    expect(message("occ3")).to_contain_text("Decline")
    expect(guards).to_have_text(["[approved]", "[manualReview]"])

    download(page, "Save JSON", output / "f1-regenerated.json")
    download(page, "Export SVG", output / "f1-regenerated.svg")
    page.screenshot(path=output / "f1-regenerated.png")
    saved = json.loads((output / "f1-regenerated.json").read_text(encoding="utf-8"))
    assert saved["diagramId"] == "f1-checkout"
    assert [msg["id"] for msg in saved["messages"]] == ["occ1", "occ2", "occ3"]
    assert saved["messages"][1]["receiver"] == "c"
    declared = saved["meta"]["context"]["interactions"]["i1"]
    assert declared["operationRefId"] == "Ledger.capture" and declared["arguments"] == ["price"]
    scoped = next(record for record in saved["meta"]["afo"]["records"] if record["kind"] == "messageProperties")
    assert scoped["id"] == "occ2" and scoped["overrides"]["arguments"] == ["review(total, 2)"]
    svg = ElementTree.parse(output / "f1-regenerated.svg")
    svg_text = " ".join(node.text or "" for node in svg.iter("{http://www.w3.org/2000/svg}text"))
    assert "Checkout reviewed" in svg_text and "manualReceipt" in svg_text and "autoReceipt" in svg_text

    workspace.get_by_role("button", name="+ Message", exact=True).click()
    dialog.get_by_label("Interaction ID", exact=True).fill("manualEntry")
    dialog.get_by_label("Name / Message label").fill("Record receipt")
    dialog.get_by_label("Operation Signature").fill("Ledger.record(receipt: Receipt): Status")
    dialog.get_by_label("Actual arguments").fill("manualReceipt")
    dialog.get_by_label("Result destination").fill("status")
    dialog.get_by_role("button", name="Save interaction").click()
    expect(dialog).to_be_hidden()
    workspace.get_by_role("button", name="Fit to View").click()
    created = page.locator('.sequence-canvas-host .uml-message[data-id^="message-"]')
    expect(created).to_contain_text("Record receipt")
    created.locator(".dsd-message-label").first.dblclick()
    dialog.get_by_role("button", name="Delete element").click()
    expect(created).to_have_count(0)
    assert not errors, errors
    print("PASS: native PA, frame/parameter CRUD, scoped/shared edits, reopen, regenerate, SVG and manual message CRUD")


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--url", default="http://127.0.0.1:3000")
    cli.add_argument("--chromium", default="/usr/bin/chromium")
    cli.add_argument("--output", type=Path, required=True)
    args = cli.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=args.chromium)
        run(browser.new_page(viewport={"width": 1440, "height": 1000}), args.url, args.output)
        browser.close()
