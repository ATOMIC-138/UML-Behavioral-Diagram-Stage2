"""Run from repository root with Python Playwright and installed Chromium."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import time
from urllib.request import urlopen
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("output", type=Path)
parser.add_argument("--baseline", action="store_true", help="Allow known defects when capturing original SVGs")
parser.add_argument("--port", type=int, default=5195)
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
url = f"http://127.0.0.1:{args.port}/src/sequence/renderer/umlPrimitives.js"
server = subprocess.Popen(["node", "node_modules/vite/bin/vite.js", "--host", "127.0.0.1",
                           "--port", str(args.port), "--strictPort"], stdout=subprocess.DEVNULL)
try:
    for _ in range(100):
        if server.poll() is not None:
            raise RuntimeError("Vite exited during startup")
        try:
            with urlopen(url, timeout=2):
                break
        except OSError:
            time.sleep(.1)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("A1_CHROMIUM"))
        page = browser.new_page()
        page.goto(url)
        result = page.evaluate(Path(__file__).with_suffix(".js").read_text(encoding="utf-8"))
        result["browser"] = browser.version
        browser.close()
    for name, svg in result.pop("images").items():
        (args.output / (name + ".svg")).write_text(svg, encoding="utf-8")
    summary = json.dumps(result, indent=2, ensure_ascii=False)
    (args.output / "geometry.json").write_text(summary + "\n", encoding="utf-8")
    print(summary)
    failed = [k for k, v in result["checks"].items() if not v]
    if len(result["checks"]) != 20 or (failed and not args.baseline):
        raise SystemExit("Failed checks " + str(failed))
finally:
    server.terminate()
    server.wait()
