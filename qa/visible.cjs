// For the simulator fixture only. Validate the actual dark login button in its
// measured region, excluding the iOS keyboard and status bar.
const sharp = require('sharp');
async function main() {
  const [path, measurement] = process.argv.slice(2);
  const r = JSON.parse(measurement);
  const button = r.page === 'A01' ? r.login : r.send;
  if (!button || !button[2] || button.length !== 5) return false;
  const [top, bottom, , left, right] = button;
  if (top < 0 || bottom > r.h || left < 0 || right > r.w || bottom-top < 32 || right-left < 80) return false;
  const {width, height} = await sharp(path).metadata();
  const sideways = width < height && r.windowWidth > r.windowHeight;
  const {data, info} = await sharp(path).rotate(sideways ? 90 : 0)
    .removeAlpha().greyscale().raw().toBuffer({resolveWithObject:true});
  const sx = info.width / r.windowWidth, sy = info.height / r.windowHeight;
  if (!Number.isFinite(sx+sy+r.webX+r.webY) || Math.abs(sx-sy) > .03) return false;
  let dark = 0, pixels = 0;
  const pad = (bottom-top) * .21;
  for (let y = Math.ceil((top+r.webY+pad)*sy); y < (bottom+r.webY-pad)*sy; y++) {
    for (let x = Math.ceil((left+r.webX+9)*sx); x < (right+r.webX-9)*sx; x++) {
      const value = data[y*info.width+x];
      if (value < 95) dark++;
      pixels++;
    }
  }
  console.log('PAINT', r.step, 'button dark pixel share', (dark / pixels).toFixed(3));
  return pixels > 0 && dark / pixels > .58;
}
main().then(ok => {process.exitCode = ok ? 0 : 1;}).catch(error => {
  console.error(error.name);
  process.exitCode = 2;
});
