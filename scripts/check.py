# SPDX-License-Identifier: GPL-3.0-only
"""Conservative local review for the 2.1.9 source tree. No external services."""
from pathlib import Path
import os, json, re, subprocess, sys

root=Path(__file__).resolve().parents[1]
allowed=set("""README.md README.en.md BUILD.md THIRD_PARTY.md CHANGELOG.md LICENSE NOTICE.md repository.json scripts/branding.cjs scripts/pe.py
.gitignore .gitattributes runtime.lock.json source-files.json installer/Setup.cs installer/setup.manifest
scripts/build.py scripts/check.py tests/offline.test.cjs docs/npm.md docs/native.md""".split())
source=json.loads((root/'source-files.json').read_text('utf8'))
for name in source:
    if not re.fullmatch(r'(?:[\w.-]+\.js|package\.json|web/(?!icons\.js)[\w.-]+\.(?:js|css|html)|device/(?:process-match\.h|RoxyDevice\.c))',name):
        raise SystemExit('Unexpected application file type')
    allowed.add('app/'+name)
lock=json.loads((root/'runtime.lock.json').read_text('utf8'))
if len(source)!=33 or len(lock)!=347 or any(not re.fullmatch('[a-f0-9]{64}',v) for v in lock.values()):
    raise SystemExit('Manifest count or hash format mismatch')
actual=set()
errors=[]
rules={
 'absolute user or drive path':r'(?i)(?:(?<![a-z])[a-z]:[\\/](?!/)|/(?:Users|home)/)[^/\\\s]+',
 'private key':r'-----BEGIN [A-Z ]*PRIVATE KEY-----',
 'possible credential':r'(?i)(?:api[_-]?key|password|access[_-]?token|secret)\s*[:=]\s*["\x27][^\x27"\s]{7,}|(?:gh[pousr]_|sk-)[A-Za-z0-9_-]{24,}',
 'email':r'[\w.-]+@[\w-]+\.[a-zA-Z]{2,}',
 'embedded blob':r'[a-zA-Z0-9+/]{450,}'
}
for p in root.rglob('*'):
    rel=p.relative_to(root)
    if rel.parts[0]=='.git':continue
    if p.is_symlink() or not p.resolve().is_relative_to(root):
        errors.append('Link or redirected path')
        continue
    if p.is_dir():continue
    path=rel.as_posix()
    actual.add(path)
    if path not in allowed or p.stat().st_size>1500000:
        errors.append('Unlisted or oversized file')
        continue
    text=p.read_text('utf-8-sig')
    if '\0' in text:errors.append(path+' binary')
    for label,pattern in rules.items():
        if re.search(pattern,text):errors.append(path+' '+label)
if actual!=allowed:errors.append('Unexpected or missing files')
if errors:raise SystemExit('\n'.join(errors))
print('Text allowlist and pattern review passed:',len(actual),'files',flush=True)
for p in sorted((root/'app').rglob('*.js')):
    subprocess.run(['node','--check',str(p)],check=True)
subprocess.run(['node','--test','tests/offline.test.cjs'],cwd=root,check=True)

