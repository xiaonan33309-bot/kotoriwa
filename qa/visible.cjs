// For the simulator fixture only. Validate the actual dark login button in its
// measured region, excluding the iOS keyboard and status bar.
// A01 and A02 have overlapping dark buttons. The neutral field is present
// only in the A02 capture. Reject a late compositor frame on that transition.
function loginFieldVisible(data,width,r,sx,sy,ox=0,oy=0) {
  if (!Array.isArray(r.field) || !r.field[2]) return false;
  const [top,bottom,,left,right]=r.field;
  let field=0,seen=0;
  for (let y=Math.ceil(oy+(r.webY+top+(bottom-top)*.24)*sy); y<oy+(r.webY+bottom-(bottom-top)*.24)*sy; y++)
    for (let x=Math.ceil(ox+(r.webX+left+(right-left)*.12)*sx);x<ox+(r.webX+right-(right-left)*.12)*sx;x++){
      const pixel=data[y*width+x];
      if(pixel>=237 && pixel<=251)field++;
      seen++;
    }
  return seen>0 && field/seen>.70;
}
module.exports={loginFieldVisible};
async function main() {
  const sharp = require('sharp');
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
  if(r.step==='2-Login'){
    if(!loginFieldVisible(data,info.width,r,sx,sy)){
      console.log('PAINT awaiting visible email field');
      return false;
    }
    if(!r.heading || r.heading[0]<0 || r.heading[1]>r.field[0])return false;
    const [y1,y2,,x1,x2]=r.heading;
    let ink=0;
    for(let y=Math.ceil((y1+r.webY)*sy);y<(y2+r.webY)*sy;y++)
      for(let x=Math.ceil((x1+r.webX)*sx);x<(x2+r.webX)*sx;x++)
        if(data[y*info.width+x]<100)ink++;
    if(ink<60*sx*sy){console.log('PAINT awaiting visible login heading');return false;}
  }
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
if(require.main===module)main().then(ok => {process.exitCode = ok ? 0 : 1;}).catch(error => {
  console.error(error.name);
  process.exitCode = 2;
});
