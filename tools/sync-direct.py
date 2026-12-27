"""Generate isolated Chrome script copies from content.js. Default is check-only."""
import argparse
import hashlib
import json
import re
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('--package', type=Path, default=Path(__file__).resolve().parents[1])
parser.add_argument('--bridge', type=Path, help='Optional local CodexP source to check or update')
parser.add_argument('--write', action='store_true')
args = parser.parse_args()
root = args.package.resolve()
content = (root / 'content.js').read_text()
worker = root / 'ai-tg-local-worker.js'
targets = {worker: worker.read_text()}
if args.bridge:
    targets[args.bridge] = args.bridge.read_text()

# Chrome injects the composer check in an isolated world with no closure.
# The packaged files must remain standalone and the manifest stays unchanged.
for name in ('makeDirectKit44', 'ctbOnlyHints54', 'chatgpt_isVisible',
             'chatgpt_isStreaming', 'chatgpt_getInputEl', 'chatgpt_getComposerForm'):
    pattern = re.compile(r'^function ' + name + r'\(.*?^}', re.M | re.S)
    source, = pattern.findall(content)
    for path, text in targets.items():
        if path != worker and name != 'makeDirectKit44':
            continue
        updated, count = pattern.subn(lambda _: source, text)
        if count != 1:
            raise SystemExit(f'{path.name}: unexpected count for {name}')
        targets[path] = updated

if root == Path(__file__).resolve().parents[1]:
    # The private deployment manager computes its own release fingerprint.
    hashes = {}
    for name in ('background.js', 'content.js', 'popup.js', 'popup.html', 'manifest.json'):
        data = (root / name).read_bytes()
        if name == 'manifest.json':
            data = data.replace(b'"ai-tg-local-worker.js"', b'"background.js"')
        hashes[name] = hashlib.sha256(data).hexdigest()
    release = hashlib.sha256(json.dumps(hashes,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    targets[worker], count = re.subn("const release='[a-f0-9]{64}'", f"const release='{release}'", targets[worker])
    if count != 1:
        raise SystemExit('Unexpected release marker')

for path, updated in targets.items():
    if updated != path.read_text():
        if not args.write:
            raise SystemExit(f'{path.name} needs synchronization')
        path.write_text(updated)
print('Direct helpers synchronized')
