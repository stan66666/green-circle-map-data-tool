"""Fail-closed validation of data-baseline-free share packages."""
from __future__ import annotations
import argparse,json,stat,tempfile,zipfile
from pathlib import Path,PurePosixPath
from typing import Any
ROOT_FILES=set('无聊的小工具.exe|版本信息.json|使用说明.txt|版本更新说明.txt|关键文件SHA256.txt|chrome_100_percent.pak|chrome_200_percent.pak|d3dcompiler_47.dll|dxcompiler.dll|dxil.dll|ffmpeg.dll|icudtl.dat|libEGL.dll|libGLESv2.dll|LICENSE|LICENSES.chromium.html|resources.pak|snapshot_blob.bin|v8_context_snapshot.bin|version|vk_swiftshader_icd.json|vk_swiftshader.dll|vulkan-1.dll'.split('|'))
DENIED_PARTS=set('app_data|seed-app-data|.packaging|.git|node_modules|tools|scripts|tests|docs|maps|maps_inbox|database|backups|backup|evidence|gold|snapshots|snapshot|audits|audit|archives|archive|diagnostics|retained-history|milestones|gate-reports|objects|source|src'.split('|'))
DENIED_SUFFIXES={'.db','.sqlite','.sqlite3','.w3x','.w3m','.mpq','.db-wal','.db-shm','.map'}
ASSERTIONS=['FORMAL DATABASE INCLUDED','FORMAL MAP REPOSITORY INCLUDED','BACKUPS INCLUDED','PACKAGING CAS INCLUDED','GOLD / EVIDENCE STORE INCLUDED','SNAPSHOT STORE INCLUDED','AUDIT STORE INCLUDED','HISTORICAL DEV ARCHIVES INCLUDED','PRE-CLEANUP ARCHIVE INCLUDED','DATA BASELINE INCLUDED']
def read_json(path:Path)->dict[str,Any]:
    value=json.loads(path.read_text(encoding='utf-8-sig'))
    if not isinstance(value,dict): raise ValueError('JSON root must be object')
    return value

def allowed_runtime_path(path:PurePosixPath)->bool:
    p=path.parts
    if len(p)==1: return p[0] in ROOT_FILES
    if p[0]=='locales': return len(p)==2 and path.suffix=='.pak'
    if p[:2]==('resources','parser'):
        return p[2:] in [('green-circle-parser.exe',),('build-info.json',)] or (len(p)>3 and p[2]=='_internal')
    if p[:2]==('resources','app'):
        if p[2:]==('package.json',): return True
        if p[2:4]==('dist','electron'): return len(p)==5 and path.suffix in {'.js','.cjs'}
        if p[2:4]==('dist','renderer'): return p[4:]==('index.html',) or (len(p)>5 and p[4]=='assets' and path.suffix.lower() in {'.js','.css','.png','.jpg','.jpeg','.webp','.svg','.woff','.woff2','.ttf','.ico'})
    return False

def validate_directory(root:Path)->dict[str,Any]:
    root=root.resolve(); failures=[]; matches=[]; inventory=[]
    required=['无聊的小工具.exe','版本信息.json','使用说明.txt','resources/parser/green-circle-parser.exe','resources/parser/build-info.json','resources/app/package.json','resources/app/dist/electron/main.js','resources/app/dist/electron/preload.cjs','resources/app/dist/electron/comparison-worker.js','resources/app/dist/renderer/index.html']
    for name in required:
        if not (root/name).is_file(): failures.append('缺少分享包文件：'+name)
    for file in sorted(root.rglob('*')):
        relative=PurePosixPath(file.relative_to(root).as_posix()); info=file.lstat()
        if file.is_symlink() or getattr(info,'st_file_attributes',0)&0x400:
            failures.append('分享包不允许链接：'+str(relative)); continue
        denied_parts={p.lower() for p in relative.parts}&DENIED_PARTS
        # PyInstaller's dynamically loaded parser modules/config are runtime dependencies.
        if relative.parts[:4]==('resources','parser','_internal','tools'): denied_parts.discard('tools')
        if denied_parts or relative.suffix.lower() in DENIED_SUFFIXES:
            matches.append(str(relative));failures.append('数据基座或开发资料禁入路径：'+str(relative))
        if not file.is_file(): continue
        if relative.suffix.lower() in {'.zip','.7z','.tar','.gz','.bak'} and relative.as_posix()!='resources/parser/_internal/base_library.zip':
            matches.append(str(relative));failures.append('内部档案禁入：'+str(relative))
        if not allowed_runtime_path(relative): failures.append('不在运行文件 allowlist：'+str(relative))
        with file.open('rb') as stream: header=stream.read(16)
        if header.startswith((b'SQLite format 3\0',b'HM3W',b'MPQ\x1a')):
            failures.append('伪装扩展名的数据库/原始地图：'+str(relative));matches.append(str(relative))
        if file.suffix.lower() in {'.json','.txt','.js','.cjs','.html','.css'}:
            content=file.read_text(encoding='utf-8-sig',errors='replace').replace('\\\\','\\')
            if 'C:\\Users\\' in content or 'C:/Users/' in content: failures.append('分享包泄露用户路径：'+str(relative))
        inventory.append({'path':str(relative),'bytes':info.st_size})
    if (root/'版本信息.json').is_file():
        try:
            metadata=read_json(root/'版本信息.json')
            if metadata.get('dataBaselineIncluded') is not False or metadata.get('seedMapCount')!=0: failures.append('版本信息必须声明 dataBaselineIncluded=false, seedMapCount=0')
            if metadata.get('gitDirty') is not False or len(str(metadata.get('gitCommit','')))!=40: failures.append('分享包必须来自干净的 Git commit')
        except (ValueError,OSError) as error: failures.append('版本信息无效：'+str(error))
    return {'passed':not failures,'root':str(root),'failures':failures,'forbiddenMatches':sorted(set(matches)),'fileCount':len(inventory),'unpackedBytes':sum(x['bytes'] for x in inventory),'largestFiles':sorted(inventory,key=lambda x:x['bytes'],reverse=True)[:20],'files':inventory,'negativeAssertions':{name:'NO' if not matches else 'UNVERIFIED' for name in ASSERTIONS}}

def safe_archive_members(archive:zipfile.ZipFile)->tuple[str|None,list[str]]:
    failures=[];top_levels=set();seen=set()
    for info in archive.infolist():
        path=PurePosixPath(info.filename.replace('\\','/'));canonical=str(path).casefold()
        if path.is_absolute() or '..' in path.parts or any(':' in p for p in path.parts): failures.append('压缩包存在不安全路径：'+info.filename)
        if canonical in seen: failures.append('压缩包存在重复路径：'+info.filename)
        seen.add(canonical)
        if stat.S_ISLNK(info.external_attr>>16): failures.append('压缩包不允许链接：'+info.filename)
        if path.parts: top_levels.add(path.parts[0])
    if len(top_levels)!=1:
        failures.append('压缩包顶层目录数量不是 1：'+str(sorted(top_levels)));return None,failures
    return next(iter(top_levels)),failures

def validate_archive(path:Path,workspace_path:Path|None=None)->dict[str,Any]:
    path=path.resolve()
    with zipfile.ZipFile(path) as archive:
        top_level,failures=safe_archive_members(archive);bad=archive.testzip()
        if bad:failures.append('压缩包 CRC 校验失败：'+bad)
        if failures or not top_level:return {'passed':False,'archive':str(path),'failures':failures}
        with tempfile.TemporaryDirectory(prefix='green-circle-release-gate-',dir=workspace_path) as directory:
            archive.extractall(directory);result=validate_directory(Path(directory)/top_level)
        result.update(archive=str(path),archiveEntryCount=len(archive.infolist()),archiveBytes=path.stat().st_size,crc='PASS')
    return result

def main()->int:
    parser=argparse.ArgumentParser(description='验收无数据基座分享包');source=parser.add_mutually_exclusive_group(required=True)
    source.add_argument('--root',type=Path);source.add_argument('--archive',type=Path);parser.add_argument('--output',type=Path);args=parser.parse_args()
    result=validate_directory(args.root) if args.root else validate_archive(args.archive)
    if args.output:
        args.output.parent.mkdir(parents=True,exist_ok=True);args.output.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(json.dumps({k:v for k,v in result.items() if k!='files'},ensure_ascii=False,indent=2));return 0 if result['passed'] else 1
if __name__=='__main__':raise SystemExit(main())
