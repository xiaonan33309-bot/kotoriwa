// For the simulator fixture only. Validate the actual login button in its
// measured region, excluding the iOS keyboard and status bar.
// A01 and A02 have overlapping dark buttons. The field (#f4f8f3, grey ~247)
// is darker than the page (#fafbf7, grey ~250). Reject a stale welcome frame.
function loginFieldVisible(data,width,r,sx,sy,ox=0,oy=0) {
  if (!Array.isArray(r.field) || !r.field[2]) return false;
  const [top,bottom,,left,right]=r.field;
  let field=0,seen=0;
  for (let y=Math.ceil(oy+(r.webY+top+(bottom-top)*.24)*sy); y<oy+(r.webY+bottom-(bottom-top)*.24)*sy; y++)
    for (let x=Math.ceil(ox+(r.webX+left+(right-left)*.12)*sx);x<ox+(r.webX+right-(right-left)*.12)*sx;x++){
      const pixel=data[y*width+x];
      if(pixel>=237 && pixel<=248)field++;
      seen++;
    }
  return seen>0 && field/seen>.70;
}
// A black tile during keyboard presentation is also dark. Require the brand
// colour and a readable caption in the interior, away from the rounded corners.
function buttonVisible(data,width,bounds) {
  const {x1,x2,y1,y2}=bounds;
  let green=0,ink=0,pixels=0;
  for(let y=y1;y<y2;y++){
    for(let x=x1;x<x2;x++){
      const offset=(y*width+x)*3;
      const r=data[offset],g=data[offset+1],b=data[offset+2];
      if(g>r+22&&g>b+3&&g>=42&&g<110)green++;
      if(r>185&&g>185&&b>185&&Math.abs(2*x-x1-x2)<.8*(x2-x1))ink++;
      pixels++;
    }
  }
  return {pass:pixels>0&&green>.58*pixels&&ink>.002*pixels,green:green/pixels,ink:ink/pixels};
}
module.exports={loginFieldVisible,buttonVisible};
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
  const {data:rgb, info} = await sharp(path).rotate(sideways ? 90 : 0)
    .removeAlpha().toColourspace('srgb').raw().toBuffer({resolveWithObject:true});
  if(info.channels!==3)return false;
  const sx = info.width / r.windowWidth, sy = info.height / r.windowHeight;
  if (!Number.isFinite(sx+sy+r.webX+r.webY) || Math.abs(sx-sy) > .03) return false;
  if(r.step==='2-Login'){
    const data=new Uint8Array(info.width*info.height);
    for(let i=0,j=0;i<data.length;i++,j+=3)data[i]=Math.round(.2126*rgb[j]+.7152*rgb[j+1]+.0722*rgb[j+2]);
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
  const pad = (bottom-top) * .21;
  const result=buttonVisible(rgb,info.width,{
    x1:Math.ceil((left+r.webX+9)*sx),x2:Math.floor((right+r.webX-9)*sx),
    y1:Math.ceil((top+r.webY+pad)*sy),y2:Math.floor((bottom+r.webY-pad)*sy)
  });
  console.log('PAINT', r.step, 'green and caption shares', result.green.toFixed(3), result.ink.toFixed(3));
  return result.pass;
}
if(require.main===module)main().then(ok => {process.exitCode = ok ? 0 : 1;}).catch(error => {
  console.error(error.name);
  process.exitCode = 2;
});
