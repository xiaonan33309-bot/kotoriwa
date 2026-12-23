import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { posix as path } from 'node:path';
const read = (name) => readFileSync(name, 'utf8').replace(/^\uFEFF/, '');
const connected = process.argv.includes('--firebase');
const previewStudy = process.argv.includes('--study-preview');
if (previewStudy && (!connected || process.env.KOTORIWA_PROJECT !== 'kotoriwa-staging'))
  throw Error('Study fixtures may only be bundled with the staging project.');
const learner=connected && !previewStudy;
const entry=learner?'learner.js':'mobile.js';
if(learner){
  const {Language,names,appNames,codes}=await import('../build/i18n.js').then(m=>m.default);
  const keys=read('scripts/learner.cjs')+read('src/ui/directory.ts');
  const namesUsed=new Set([...keys.matchAll(/'([a-zA-Z][a-zA-Z0-9]+)'/g)].map(m=>m[1]));
  const text={};
  const messages=JSON.parse(read('scripts/learner-messages.json'));
  for(const l of Object.keys(names)){
    const lang=new Language();
    lang.preference=l;
    const policy=JSON.parse(read('src/notices/'+l+'.json')).policy;
    if(!policy || !messages[l] || Object.keys(messages.en).some(k=>!messages[l][k]))throw Error('Incomplete learner language: '+l);
    const overrides={...messages[l],terms:policy};
    text[l]=Object.fromEntries([...namesUsed].map(k=>[k,overrides[k]??lang.t(k)]));
  }
  writeFileSync('build/learner-text.json',JSON.stringify({names,codes,appNames,text}));
  for(const part of ['learner','learner-locale'])writeFileSync('build/'+part+'.js',read('scripts/'+part+'.cjs'));
}
const modules = new Map();
function compile(name) {
  if (modules.has(name)) return;
  // A missing connection must never fall back to an example account.
  if (connected && name.startsWith('mock/') && !(previewStudy && name === 'mock/catalog.js')) {
    modules.set(name, 'module.exports=Object.freeze({})');
    return;
  }
  modules.set(name, '');
  const js = name.endsWith('.json')
    ? 'module.exports=' + JSON.stringify(JSON.parse(read('build/' + name)))
    : read('build/' + name).replace(/require\("([^"]+)"\)/g, (_, spec) => {
        if (!spec.startsWith('.')) throw Error('Unexpected runtime dependency: ' + spec);
        const dep = path.join(path.dirname(name), spec) + (spec.endsWith('.json') ? '' : '.js');
        compile(dep);
        return 'require(' + JSON.stringify(dep) + ')';
      });
  modules.set(name, js);
}
compile(entry);
if(learner && [...modules.keys()].some(n=>['mobile.js','firebase.js','apple.js','ui/shop.js','domain.js','i18n.js'].includes(n)))
  throw Error('Unexpected module in learning app');
const bundle =
  '(()=>{"use strict";const modules={' +
  [...modules]
    .map(([name, body]) => JSON.stringify(name) + ':(module,exports,require)=>{\n' + body + '\n}')
    .join(',\n') +
  '};const cache=new Map();function load(id){if(cache.has(id))return cache.get(id).exports;const item={exports:{}};cache.set(id,item);modules[id](item,item.exports,load);return item.exports}load("'+entry+'")})();';
const css = read('src/style/learner.css') + '\n' + read('src/style/mobile.css');
const doc = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=contain"><meta name="format-detection" content="telephone=no"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; media-src 'none'; form-action 'none'; base-uri 'none'"><title>Kotoriwa</title><style>${css}</style></head><body><div id="app"></div><script>${bundle.replaceAll('</script', '<\\/script')}</script></body></html>`;
let page = doc;
const manifest = 'android/app/src/main/AndroidManifest.xml';
const onlineManifest = 'android/app/src/main/AndroidManifest.connected.xml';
if (connected) {
  const project = process.env.KOTORIWA_PROJECT || '';
  const host = process.env.IPPO_ORIGIN || '';
  if (
    !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project) ||
    !/^https:\/\/[a-z0-9.-]+$/.test(host) ||
    new URL(host).origin !== host
  )
    throw Error(
      'Set KOTORIWA_PROJECT and IPPO_ORIGIN to the testing project ID and exact HTTPS origin',
    );
  const reader = learner;
  page = doc
    .replace(
      '<head>',
      '<head><meta name="kotoriwa-cloud" content="' + host + '" data-project="' + project + '">' +
        (reader ? '<meta name="kotoriwa-reader" content="1">' : '') +
        (previewStudy ? '<meta name="kotoriwa-study-preview" content="local">' : ''),
    )
    .replace(
      "connect-src 'none'",
      'connect-src https://asia-northeast1-' + project + '.cloudfunctions.net',
    );
  writeFileSync(
    onlineManifest,
    read(manifest).replace(
      '<application ',
      '<uses-permission android:name="android.permission.INTERNET"/>\n  <application ',
    ),
  );
} else rmSync(onlineManifest, { force: true });
for (const dir of ['android/app/src/main/assets', 'ios/Kotoriwa/Resources']) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(dir + '/client.html', page);
}
console.log(
  'Bundled mobile assets:',
  modules.size,
  'modules,',
  Buffer.byteLength(page),
  'bytes per platform',
);
