// Append an offline probe to a disposable copy only. The actual package
// workflow never uses this file and does not build from a test directory.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const dir=fs.realpathSync('.');
assert.ok(process.env.GITHUB_ACTIONS==='true'&&process.env.KOTORIWA_PROJECT==='demo-kotoriwa');
assert.equal(dir,fs.realpathSync(path.join(process.env.RUNNER_TEMP,'bridge-test')));
const entry='scripts/learner.cjs';
fs.appendFileSync(entry,`
(async()=>{
  if(project!=='demo-kotoriwa')return;
  for(let i=0;i<120&&!vault&&!port;i++)await new Promise(resolve=>setTimeout(resolve,100));
  if(!vault&&!port)throw Error('Missing bridge');
  await authorizeStudy('https://course.invalid');
  document.documentElement.dataset.checked='yes';
  const button=host.querySelector('[data-go=A02]');
  button.setAttribute('aria-label',button.textContent+' · Host verified');
})().catch(()=>{document.documentElement.dataset.checked='failed'});
`);
