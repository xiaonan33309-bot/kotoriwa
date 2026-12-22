const { chromium } = require('playwright'),
  fs = require('node:fs'),
  path = require('path'),
  { pathToFileURL } = require('url'),
  assert = require('assert/strict');
const url = pathToFileURL(
  path.resolve(__dirname, '../../android/app/src/main/assets/client.html'),
).href;
const { screens } = require('../../build/screens.js');
const root = path.resolve(__dirname, '../../build/qa');
fs.mkdirSync(root, { recursive: true });
const locales = ['zh', 'ja', 'vi', 'en', 'ko', 'bn', 'th', 'es', 'de'];
const issues = [];
const go = async (p, id) => {
  await p.goto(url + '?run=' + Date.now() + '#' + id);
  await p.waitForSelector('.screen[data-p="' + id + '"]', { timeout: 3300 });
};
const run = async (f) => {
  const browser = await chromium.launch({
    channel: process.env.KOTORIWA_ENGINE || 'msedge',
    headless: true,
    args: ['--disable-background-networking', '--disable-sync'],
  });
  try {
    const page = async (w = 390, h = 820, l = 'zh-CN') => {
      const p = await browser.newPage({
        viewport: { width: w, height: h },
        deviceScaleFactor: 1,
        locale: l,
        offline: true,
        isMobile: true,
        hasTouch: true,
        reducedMotion: 'reduce',
      });
      p.setDefaultTimeout(3400);
      p.on('pageerror', (e) => issues.push(['runtime', e.message.slice(0, 145)]));
      p.on('console', (e) => {
        if (e.type() === 'error') issues.push(['console', e.text().slice(0, 160)]);
      });
      p.on('request', (r) => {
        if (r.url().startsWith('http')) issues.push(['network', r.url().split('?')[0]]);
      });
      return p;
    };
    await f(page);
    if (issues.length) throw Error(JSON.stringify(issues.slice(0, 5)));
  } finally {
    await browser.close();
  }
};
module.exports = { assert, root, locales, screens, issues, run, go, fs, path, url };
