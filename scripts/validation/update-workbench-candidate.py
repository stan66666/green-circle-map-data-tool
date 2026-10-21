"""Update only the owned generated candidate closure after verified recovery."""
from pathlib import Path
import hashlib,json,os,sys,uuid,zipfile,subprocess

root=Path.cwd().resolve()
subprocess.run(['node','scripts/ensure-desktop-build.mjs','--verify-only'],cwd=root,check=True,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
def native(p):
    p=Path(p).resolve()
    return Path('\\\\?\\'+str(p)) if os.name=='nt' else p
def digest(b):return hashlib.sha256(b).hexdigest()
def bytes_at(p):return native(p).read_bytes()
def tree(directory):
    rows={}
    for p in sorted(native(directory).rglob('*')):
        assert not p.is_symlink() and not (hasattr(p,'is_junction') and p.is_junction()),'Reparse point rejected'
        if p.is_file():
            b=p.read_bytes();rows[p.relative_to(native(directory)).as_posix()]={'sha256':digest(b),'bytes':len(b)}
    return rows
receipt=root/'docs/audits/data-stage-2026-10-11/reader-maintenance.json'
d=json.loads(bytes_at(receipt));candidate=Path(d['candidateUpdate']['root']).resolve()
assert candidate.is_relative_to(root/'.packaging/work/managed')
before=d['productFlow']['installed'];build_path=root/'.packaging/build/current-desktop-build.json';build=json.loads(bytes_at(build_path))
current={part:tree(root/'dist'/part) for part in ['electron','renderer']}
for part in current:
    assert {k:v['sha256'] for k,v in current[part].items()}==build['outputs'][part],'Current output differs from build receipt'
    assert tree(candidate/'resources/app/dist'/part)==before[part],'Candidate differs from the pinned installed bytes'
name=sys.argv[1] if len(sys.argv)>1 else 'ui-update-'+str(uuid.uuid4())
assert name.replace('-','').isalnum() and '/' not in name and '\\' not in name
archive=root/'docs/audits/data-stage-2026-10-11/product-flow'/(name+'.zip')
changes={}
for part in current:
    for key,row in before[part].items():
        if current[part].get(key)!=row:changes[part+'/'+key]={**row,'recoveryMember':'candidate-before/'+part+'/'+key}
with zipfile.ZipFile(archive,'x',zipfile.ZIP_DEFLATED) as z:
    for key,row in changes.items():z.writestr(row['recoveryMember'],bytes_at(candidate/'resources/app/dist'/key))
    for key in current['electron']:z.writestr('current-build/electron/'+key,bytes_at(root/'dist/electron'/key))
with zipfile.ZipFile(archive) as z:
    for row in changes.values():assert digest(z.read(row['recoveryMember']))==row['sha256']
    for key,row in current['electron'].items():assert digest(z.read('current-build/electron/'+key))==row['sha256']
recovery={'path':str(archive.relative_to(root)),'sha256':digest(bytes_at(archive)),'files':changes}
d['productFlow']['responsiveness']['buildRecoveries'].append(recovery)
d['productFlow']['redesign']['pendingCandidateUpdate']={'recovery':recovery['path'],'outputs':current}
native(receipt).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
for part,rows in current.items():
    destination=candidate/'resources/app/dist'/part
    for key,row in rows.items():
        if before[part].get(key)==row:continue
        target=(destination/key).resolve();assert target.is_relative_to(destination.resolve())
        if key in before[part]:assert digest(bytes_at(target))==before[part][key]['sha256']
        else:assert not native(target).exists()
        native(target.parent).mkdir(parents=True,exist_ok=True)
        temporary=Path(str(target)+'.update-'+str(uuid.uuid4())+'.tmp')
        with native(temporary).open('xb') as handle:handle.write(bytes_at(root/'dist'/part/key))
        assert digest(bytes_at(temporary))==row['sha256']
        if key in before[part]:assert digest(bytes_at(target))==before[part][key]['sha256']
        os.replace(native(temporary),native(target))
    for key,row in before[part].items():
        if key in rows:continue
        target=(destination/key).resolve();assert target.is_relative_to(destination.resolve())
        assert digest(bytes_at(target))==row['sha256'];native(target).unlink()
    assert tree(destination)==rows
latest=json.loads(bytes_at(receipt))
latest['productFlow']['installed']={**current,'buildReceipt':digest(bytes_at(build_path))}
stage=latest['performanceStage'];stage['latestInstalled']=current['electron'];stage['updateRecovery']={k:{**v,'recoveryMember':'current-build/electron/'+k} for k,v in current['electron'].items()};stage['recovery']=recovery['path'];stage['recoverySha256']=recovery['sha256'];stage['recoveryBytes']=native(archive).stat().st_size
latest['productFlow']['redesign'].pop('pendingCandidateUpdate',None)
native(receipt).write_text(json.dumps(latest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'status':'RECOVERY_VERIFIED_THEN_UPDATED','changedOldFiles':len(changes),'recovery':recovery['path']}))
