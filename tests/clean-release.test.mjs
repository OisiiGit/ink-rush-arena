import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtemp,mkdir,writeFile,copyFile,rm,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,dirname,basename} from 'node:path';

// Use an isolated, uncommitted index. No live address, credential or personal
// data is part of the fixtures or of a failure message.
test('release audit checks the Git index and redacts matching values',async t=>{
  const base=await realpath(tmpdir());
  const cwd=await mkdtemp(resolve(base,'soda-check-'));
  t.after(async()=>{
    const target=await realpath(cwd);
    if(dirname(target)!==base||!/^soda-check-[\w-]+$/.test(basename(target)))throw Error('Unexpected fixture directory');
    await rm(target,{force:true,recursive:true});
  });
  const env={...process.env,USERNAME:['local-fixture','tag'].join('-'),GIT_CONFIG_NOSYSTEM:'1'};
  for(const k of ['GIT_INDEX_FILE','GIT_WORK_TREE','GIT_DIR','GIT_COMMON_DIR','GIT_OBJECT_DIRECTORY'])delete env[k];
  const options={cwd,env,windowsHide:true,encoding:'utf8'};
  const git=(...args)=>execFileSync('git',args,options);
  const scan=()=>spawnSync(process.execPath,['tools/check-release.mjs'],options);
  git('init','--quiet');
  await mkdir(resolve(cwd,'tools'));
  await copyFile(new URL('../tools/check-release.mjs',import.meta.url),resolve(cwd,'tools/check-release.mjs'));
  const file=resolve(cwd,'notes.md');
  await writeFile(file,'Offline at 127.0.0.1 and documentation address 192.0.2.2');
  git('add','-f','--','notes.md');
  assert.equal(scan().status,0);

  const fixtures=[
    ['192','168','55','3'].join('.'),
    ['0','90-1234-5678'].join(''),
    ['local-fixture','tag'].join('-'),
    ['C:', 'Users','sample','asset'].join('/'),
    ['test','example.invalid'].join('@'),
    ['Bearer','q'.repeat(36)].join(' '),
    ['client','secret'].join('_')+' = "'+'s'.repeat(19)+'"'
  ];
  await writeFile(file,fixtures.join('\n'));
  await writeFile(resolve(cwd,'.dev.vars.test'),'test');
  git('add','-f','--','notes.md','.dev.vars.test');
  await writeFile(file,'unrelated working copy');
  const result=scan();
  assert.equal(result.status,1);
  for(const reason of ['network address','phone or street','local machine','local path','email address','credential-like','local workspace']){
    assert(result.stderr.includes(reason),reason);
  }
  for(const value of fixtures)assert(!result.stderr.includes(value)&&!result.stdout.includes(value));
});
