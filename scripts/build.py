# SPDX-License-Identifier: GPL-3.0-only
"""Windows x64 offline assembly. Python 3.11+, no downloads."""
import argparse, hashlib, json, os, shutil, subprocess, tempfile, zipfile
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parents[1]
VERSION = '2.1.9'
BASE = '6d6a011f4916ef0ca5e9b420061e390a4bca0251b4e4d51676d4bff60d8acf17'
APP = 'resources/app/'
def digest(p):
    with p.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()

def require(cond, msg):
    if not cond:
        raise SystemExit(msg)

def write_sum(p):
    p.with_suffix(p.suffix+'.sha256').write_text(digest(p)+'  '+p.name+'\n', 'ascii')

def package(folder, target):
    files = sorted((p for p in folder.rglob('*') if p.is_file()), key=lambda p:p.relative_to(folder).as_posix())
    require(len(files)==386, 'Unexpected staged file count')
    with zipfile.ZipFile(target, 'x', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for f in files:
            name = f.relative_to(folder).as_posix()
            zi = zipfile.ZipInfo('Roxy/'+name, (2020,1,1,0,0,0))
            zi.compress_type = zipfile.ZIP_DEFLATED
            zi.create_system = 0
            zi.external_attr = 32
            with f.open('rb') as src, z.open(zi,'w') as dst:
                shutil.copyfileobj(src,dst,1048576)
    with zipfile.ZipFile(target) as z:
        require(z.testzip() is None, 'ZIP verification failed')
    write_sum(target)
    return files

def setup(folder, files, payload, out):
    csc = Path(os.environ['WINDIR'])/'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
    size = sum(f.stat().st_size for f in files)
    with tempfile.TemporaryDirectory(dir=out) as t:
        tmp = Path(t)
        text = (ROOT/'installer/Setup.cs').read_text('utf-8-sig')
        require(text.count(BASE)==1 and text.count('1263777497L')==1,'Check installer template')
        (tmp/'Setup.cs').write_text(text.replace(BASE,digest(payload)).replace('1263777497L',str(size)+'L'),'utf8')
        (tmp/'files.tsv').write_bytes('\n'.join(digest(f)+'\t'+str(f.relative_to(folder)) for f in files).encode())
        flags = [csc,'/nologo','/target:winexe','/platform:x64','/optimize+','/debug-','/codepage:65001',
                 '/r:System.IO.Compression.dll','/r:System.IO.Compression.FileSystem.dll','/r:Microsoft.CSharp.dll',
                 '/win32icon:'+str(folder/APP/'roxy.ico'),'/win32manifest:'+str(ROOT/'installer/setup.manifest'),
                 '/resource:files.tsv,files']
        subprocess.run(flags+['/out:RemoveRoxy.exe','/define:REMOVE','Setup.cs'],check=True,cwd=tmp)
        exe=out/f'Roxy-Library-Setup-Win-x64-LOCAL-RC-v{VERSION}.exe'
        subprocess.run(flags+['/out:'+str(exe),'/resource:RemoveRoxy.exe,uninst',
                              '/resource:'+str(payload)+',payload','Setup.cs'],check=True,cwd=tmp)
        write_sum(exe)
        print('Installer',digest(exe))

def main():
    cli=argparse.ArgumentParser()
    cli.add_argument('--runtime',type=Path,required=True,help='Local pristine unpacked Roxy runtime root')
    cli.add_argument('--out',type=Path,required=True,help='New directory outside both source and runtime')
    cli.add_argument('--installer',action='store_true')
    args=cli.parse_args()
    rt=args.runtime.resolve(strict=True)
    out=args.out.resolve()
    require(not (out.is_relative_to(ROOT) or out.is_relative_to(rt) or out.exists()), 'Choose a new external directory')
    require(not (rt/'RoxyData').exists(), 'Never use an active or personal installation')
    locked=json.loads((ROOT/'runtime.lock.json').read_text('utf8'))
    source=json.loads((ROOT/'source-files.json').read_text('utf8'))
    require(len(locked)==347 and len(source)==33 and len(set(source))==33,'Unexpected manifest')
    require(json.loads((ROOT/'app/package.json').read_text('utf8'))['version']==VERSION,'Version mismatch')
    staged=out/'Roxy'
    for rel in sorted([*locked, *[APP+n for n in source]]):
        key=PurePosixPath(rel)
        require(not key.is_absolute() and '\\' not in rel and ':' not in rel and '..' not in key.parts and 'roxydata' not in rel.lower(),'Unsafe path')
        origin=rt if rel in locked else ROOT/'app'
        src=origin/(rel if rel in locked else rel[len(APP):])
        require(src.resolve().is_relative_to(origin) and src.is_file(), 'Missing or unsafe input '+rel)
        dest=staged/rel
        require(not dest.exists(),'Duplicate input '+rel)
        dest.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(src,dest)
        if rel in locked:
            require(digest(dest)==locked[rel],'External hash mismatch '+rel)
    subprocess.run(['node',str(ROOT/'scripts/branding.cjs'),str(staged/APP)],check=True)
    subprocess.run([os.sys.executable,str(ROOT/'scripts/pe.py'),str(staged/'Roxy图书馆.exe'),str(staged/APP/'roxy.ico')],check=True)
    for name in ['LICENSE','NOTICE.md','THIRD_PARTY.md']:
        dest = staged/('COPYING' if name=='LICENSE' else name)
        require(not dest.exists(),'Notice name collision')
        shutil.copyfile(ROOT/name,dest)
    package_path=out/f'Roxy-Library-Win-x64-LOCAL-RC-v{VERSION}.zip'
    files=package(staged,package_path)
    print('Verified ZIP:',len(files),digest(package_path),flush=True)
    if args.installer:
        setup(staged,files,package_path,out)

if __name__=='__main__':
    main()
