const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {resolveLocale,locales}=require('../build/policies.js');
const {Language, names, codes, appNames}=require('../build/i18n.js');
const {escapeText}=require('../build/safe-text.js');
const {privacyText}=require('../build/ui/privacy.js');
const {notices,publicUrl}=require('../build/notices/index.js');
const {directory}=require('../build/ui/directory.js');
const {ic,brandLogo}=require('../build/graphics.js');
test('language defaults, manual override, region and script variants', () => {
  assert.equal(resolveLocale('auto', ['fr', 'ja-JP', 'es']), 'ja');
  assert.equal(resolveLocale('auto', ['zh-Hant']), 'zh');
  assert.equal(resolveLocale('auto', ['bn_BD']), 'bn');
  assert.equal(resolveLocale('de', ['th']), 'de');
  assert.equal(resolveLocale('auto', ['fr']), 'en');
});

test('nine dictionaries cover the actual learner, directory and offline privacy text',()=>{
  const ref=require('../src/locales/en.json');
  const source=['scripts/learner.cjs','src/ui/directory.ts'].map(p=>fs.readFileSync(p,'utf8')).join('\n');
  const keys=[...source.matchAll(/\b(?:T|head|act|note|item|pair|score|input)\('([a-zA-Z0-9]+)'/g)].map(m=>m[1]);
  assert.equal(locales.length,9);
  for(const l of locales){
    const lang=new Language();lang.set(l);
    assert.equal(lang.code,codes[l]);assert.equal(lang.current,l);
    assert.ok(brandLogo(appNames[l]).includes(appNames[l]));assert.ok(names[l]);
    const dict=require('../src/locales/'+l+'.json');
    assert.deepEqual(Object.keys(dict),Object.keys(ref));
    for(const k of Object.keys(ref)){
      assert.equal(lang.t(k),dict[k]);assert.ok(dict[k].trim());
      assert.ok(!/[<>]/.test(dict[k]));
    }
    for(const k of keys)assert.ok(k==='terms'||Object.hasOwn(dict,k),l+' '+k);
    assert.equal(lang.t('terms'),notices[l].policy);
    const html=privacyText(l);
    assert.ok(html.includes(publicUrl('privacy',l)));
    assert.ok(!html.includes('undefined'));
  }
});
test('escape untrusted course, lesson and profile text',()=>{
  assert.equal(escapeText('<a&"\'>'),'&lt;a&amp;&quot;&#39;&gt;');
  const c={id:1,name:'<b>text</b>',description:'<user>',parent:null,children:[],lessons:[{position:1,title:'<input>'}]};
  const screen=directory({s:{live:{courses:[c],details:new Map([[1,c]])},lang:{current:'en'},target:{courseId:1}},
    T:x=>x,fmt:String,act:()=>'<button type="button">Open</button>'},'C09');
  assert.ok(screen.includes('&lt;input&gt;')&&screen.includes('&lt;user&gt;')&&screen.includes('&lt;b&gt;'));
  assert.doesNotMatch(screen,/<input>|<user>/);
  assert.equal(screen.match(/<button /g).length,1);
});
test('active icons resolve, including the language picker and a course with children',()=>{
  for(const glyph of 'book clock globe go home info lang left mail me ok right shield'.split(' ')){
    assert.doesNotMatch(ic(glyph),/undefined/);
  }
});
test('verification and tests cannot replace an already built client with fixtures',()=>{
  const {spawnSync}=require('node:child_process');
  const paths=['ios/Kotoriwa/Resources/client.html','android/app/src/main/assets/client.html'];
  const read=p=>fs.existsSync(p)?fs.readFileSync(p,'utf8'):null;
  const before=paths.map(read);
  const rejected=spawnSync(process.execPath,['scripts/build.mjs'],{env:{...process.env,KOTORIWA_PROJECT:'',IPPO_ORIGIN:''}});
  assert.notEqual(rejected.status,0);
  assert.deepEqual(paths.map(read),before);
  if(before.every(v=>v!==null)){
    assert.equal(before[0],before[1]);
    assert.match(before[0],/name="kotoriwa-reader"/);
    assert.doesNotMatch(before[0],/applePrepare|appleVerify|squareCheckout|kotoriwaStore|kotoriwa-study-preview|LocalServices|mock\/catalog/);
  }
});
