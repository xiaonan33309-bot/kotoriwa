import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { posix as path } from 'node:path';
const read = name => readFileSync(name, 'utf8').replace(/^\uFEFF/, '');
const project = process.env.KOTORIWA_PROJECT || '';
const host = process.env.IPPO_ORIGIN || '';
if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project) ||
    !/^https:\/\/[a-z0-9.-]+$/.test(host) || new URL(host).origin !== host) {
  throw Error('Set KOTORIWA_PROJECT and IPPO_ORIGIN before bundling the app');
}
if (process.argv.length !== 2) throw Error('Only the connected learning client is supported');
const entry = 'learner.js';
writeFileSync('build/'+entry,read('scripts/learner.cjs'));
function bundledJson(name) {
  const value=JSON.parse(read('build/'+name));
  // The public help pages are generated separately. Keep the full offline privacy notice.
  if (name.startsWith('notices/')) {
    const {policy,updated,intro,web,sections,contact,warning}=value;
    return {policy,updated,intro,web,sections,contact,warning};
  }
  return value;
}
const modules = new Map();
function compile(name) {
  if (modules.has(name)) return;
  modules.set(name, '');
  const js = name.endsWith('.json')
    ? 'module.exports=' + JSON.stringify(bundledJson(name))
    : read('build/' + name).replace(/require\("([^"]+)"\)/g, (_, spec) => {
        if (!spec.startsWith('.')) throw Error('Unexpected runtime dependency: ' + spec);
        const dep = path.join(path.dirname(name), spec) + (spec.endsWith('.json') ? '' : '.js');
        compile(dep);
        return 'require(' + JSON.stringify(dep) + ')';
      });
  modules.set(name, js);
}
compile(entry);
if ([...modules.keys()].some(n=>/^(mock\/|mobile\.js|firebase\.js|apple\.js|ui\/shop\.js|domain\.js)/.test(n)))
  throw Error('Unexpected module in learning app');
const bundle =
  '(()=>{"use strict";const modules={' +
  [...modules]
    .map(([name, body]) => JSON.stringify(name) + ':(module,exports,require)=>{\n' + body + '\n}')
    .join(',\n') +
  '};const cache=new Map();function load(id){if(cache.has(id))return cache.get(id).exports;const item={exports:{}};cache.set(id,item);modules[id](item,item.exports,load);return item.exports}load("'+entry+'")})();';
const css = read('src/style/learner.css') + '\n' + read('src/style/mobile.css');
const doc = `<!doctype html><html><head><meta name="kotoriwa-cloud" content="${host}" data-project="${project}"><meta name="kotoriwa-reader" content="1"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=contain"><meta name="format-detection" content="telephone=no"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src https://asia-northeast1-${project}.cloudfunctions.net; media-src 'none'; form-action 'none'; base-uri 'none'"><title>Kotoriwa</title><style>${css}</style></head><body><div id="app"></div><script>${bundle.replaceAll('</script', '<\\/script')}</script></body></html>`;
for (const dir of ['android/app/src/main/assets', 'ios/Kotoriwa/Resources']) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(dir + '/client.html', doc);
}
console.log(
  'Bundled mobile assets:',
  modules.size,
  'modules,',
  Buffer.byteLength(doc),
  'bytes per platform',
);
