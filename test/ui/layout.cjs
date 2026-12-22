const { assert, root, locales, screens, issues, run, go, fs, path, url } = require('./base.cjs');
const views = Object.keys(screens);
const data = [];
run(async (page) => {
  let widths = process.argv.includes('quick') ? [390] : [320, 390, 430];
  let lang = process.argv.includes('quick') ? ['zh'] : locales;
  const jobs = widths.flatMap((w) => lang.map((l) => [w, l]));
  async function scan() {
    for (let entry; (entry = jobs.shift()); ) {
      const [w, l] = entry,
        p = await page(w, w === 320 ? 568 : w === 390 ? 808 : 864, l);
      await go(p, 'H01');
      const sample = (i) =>
        p.screenshot({ path: path.join(root, l + w + '-' + i + '.png'), animations: 'disabled' });
      if (l === 'zh' && w === 390) await sample('H01');
      const results = await p.evaluate((ids) => {
        const audits = [];
        for (const id of ids) {
          document.querySelector('.sim').click();
          const b = document.querySelector('[data-go="preview-' + id + '"]');
          if (!b) throw Error('No index ' + id);
          b.click();
          const scr = document.querySelector('.screen'),
            main = document.querySelector('.view');
          const bad = [];
          if (
            scr.dataset.p !== id ||
            !main.innerText.trim() ||
            /undefined|NaN|\{n\}|\{terms\}|\[object Object\]/.test(scr.innerText)
          )
            bad.push('render:' + scr.dataset.p);
          for (const el of scr.querySelectorAll(
            '.appbar,.view,.dialog,button,.nav,input:not([type=range]),.pair,.fill,.amount6,.head,h1,.tab,.day6,.item,.tier,.row,.brand,.line5,.piece',
          )) {
            const r = el.getBoundingClientRect();
            if (!r.width) continue;
            if (
              el.scrollWidth > el.clientWidth + 3 ||
              r.left < -2 ||
              r.right > innerWidth + 2 ||
              r.width < 2
            )
              bad.push(el.className + ':' + Math.round(el.scrollWidth - el.clientWidth) + 'px');
          }
          if (main.clientHeight < 90) bad.push('small');
          if (scr.querySelector('[role=dialog]') && !main.inert) bad.push('modal focus');
          if (scr.querySelectorAll('button:not([data-go])').length) bad.push('empty buttons');
          audits.push({ id, lang: scr.lang, h: main.scrollHeight, bad });
        }
        return audits;
      }, views);
      data.push(...results.map((row) => ({ ...row, w })));
      if ((w === 390 && l === 'zh') || (w === 320 && l === 'de') || (w === 430 && l === 'ja')) {
        for (const id of l === 'zh'
          ? ['A03', 'M01', 'M04', 'U01', 'C01', 'C09', 'F07', 'D02', 'D05', 'L05']
          : ['H01', 'M01', 'D02']) {
          await go(p, id);
          await sample(id);
        }
      }
      await p.close();
    }
  }
  await Promise.all([scan(), scan(), scan()]);
  const errors = data.filter((e) => e.bad.length);
  const unique = [
    ...new Set(errors.map((x) => x.id + ' ' + x.lang + ' ' + x.w + ' ' + x.bad.slice(0, 2).join())),
  ];
  fs.writeFileSync(path.join(root, 'layout.json'), JSON.stringify({ data, issues }));
  console.log(
    'checked',
    data.length,
    'issues',
    issues.length,
    'layout',
    errors.length,
    unique.slice(0, 20),
  );
  assert.equal(data.length, widths.length * lang.length * 90);
  assert.equal(errors.length, 0);
}).catch((e) => {
  console.error(e.message, issues.slice(0, 4));
  process.exitCode = 1;
});
