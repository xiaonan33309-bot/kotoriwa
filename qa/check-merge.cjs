// Only reads the build outputs and the independent public Pages snapshot.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(file, 'utf8');
const bundle = read('ios/Kotoriwa/Resources/client.html');
assert.equal(bundle, read('android/app/src/main/assets/client.html'));
assert.match(bundle, /data-project="demo-kotoriwa"/);
assert.doesNotMatch(bundle, /KW-BRIDGE-|runIsolatedFlows|simulationStage|kotoriwaStore|squareCheckout|applePrepare|appleVerify/);
const {hosting, functions} = JSON.parse(read('firebase.json'));
assert.equal(hosting.public, 'member');
assert.equal(functions.source, 'functions');
assert.ok(functions.ignore.includes('test'));
console.log('CASE MERGE-01 shipped clients identical, probes and checkout excluded, Functions test excluded');
const pages = ['.nojekyll','index.html','icon.png','logo.svg','style.css'];
for (const lang of ['','zh','ko','en','th','bn','de','es','vi']){
  for (const page of ['privacy','support']) pages.push(path.join(page,lang,'index.html'));
}
for(const root of ['public-pages','build/pages']){
  const files = fs.readdirSync(root,{recursive:true,withFileTypes:true})
    .filter(x => x.isFile()).map(x=>path.relative(root,path.join(x.parentPath,x.name)));
  assert.deepEqual(new Set(files),new Set(pages));
  for(const name of pages.filter(x=>x.endsWith('.html'))){
    const html=read(path.join(root,name));
    assert.doesNotMatch(html, /<script\b|<form\b|\uFFFD/i);
    assert.match(html, /<h1\b/);
  }
}
const different=pages.filter(name=>!fs.readFileSync(path.join('public-pages',name)).equals(fs.readFileSync(path.join('build/pages',name))));
console.log('CASE MERGE-02 nine locales, 23 static files per tree; published vs generated differing files='+different.length);
for (const name of pages) {
  const bytes = fs.readFileSync(path.join('build/pages', name));
  console.log('CASE PAGE', name, require('node:crypto').createHash('sha256').update(bytes).digest('hex'));
}
