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
  const state=value=>{
    document.documentElement.dataset.checked=value;
    if(!vault)console.log('KW-BRIDGE-'+value);
  };
  state('waiting');
  for(let i=0;i<120&&!vault&&!port;i++)await new Promise(resolve=>setTimeout(resolve,100));
  if(!vault&&!port)return state('unavailable');
  state('connected');
  try{
    await authorizeStudy('https://course.invalid');
    state('yes');
  }catch{state('rejected')}
})();
`);
// Only export the status of the synthetic WebMessagePort exchange. Avoid
// depending on how individual accessibility engines read a button's label.
const java='android/app/src/main/java/app/kotoriwa/preview/MainActivity.java';
const src=fs.readFileSync(java,'utf8');
const hook='client.setWebViewClient(new WebViewClient() {';
assert.equal(src.split(hook).length,2);
fs.writeFileSync(java,src.replace(hook,`client.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onConsoleMessage(android.webkit.ConsoleMessage event) {
                String label=event.message();
                if(label.matches("KW-BRIDGE-(waiting|unavailable|connected|yes|rejected)|KW-(PASS|FAIL)-[0-9]+-[A-Z0-9]+"))
                    android.util.Log.i("KWProbe",label);
                return true;
            }
        });
        `+hook));
