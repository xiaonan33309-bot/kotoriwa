const fs=require('node:fs'),sharp=require('sharp');
(async()=>{
 const folder='evidence/',list=fs.readdirSync(folder).filter(n=>/^[A-Za-z0-9-]+\.png$/.test(n)).sort((a,b)=>{
    const sortkey=s=>s.replace(/-(xs|xl)(r|Key)?\.png$/,(_,size,suffix)=>'-'+(suffix||'base')+(size==='xs'?'1':'2')).replace(/^([SLT])-(\d)-(.+)/,(_,device,stage,title)=>'phone-'+stage+'-'+({S:1,L:2,T:3}[device])+'-'+title);
    return sortkey(a).localeCompare(sortkey(b));
 });
 const title='Kotoriwa 5 / '+(process.argv[2]+' · phone sizes');
 const name=n=>n.replace('.png','');
 fs.writeFileSync(folder+'index.html','<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>'+title+'</title><style>body{font:16px system-ui;background:#f4f5f6;color:#19303c;margin:4vw}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:18px}figure{margin:0}img{width:100%;max-width:430px}figcaption{margin:12px 0;font-weight:bold}pre{white-space:pre-wrap}</style><h1>'+title+'</h1><main>'+list.map(n=>'<figure><figcaption>'+name(n)+'</figcaption><a href="'+n+'"><img src="'+n+'"></a></figure>').join('')+'</main>'+(fs.existsSync(folder+'observations.json')?'<pre>'+fs.readFileSync(folder+'observations.json','utf8').replaceAll('&','&amp;').replaceAll('<','&lt;')+'</pre>':''));
 console.log('IMAGES',list.length,list.join(' '));
 const width=200,height=434;
 for(let i=0;i<list.length;i+=6){
    const group=list.slice(i,i+6);
    const layers=await Promise.all(group.map(async(n,j)=>({input:await sharp(folder+n).resize(width-3,height-3,{fit:'contain',background:'white'}).png().toBuffer(),left:j%3*width,top:Math.floor(j/3)*height})));
    const pic=await sharp({create:{width:width*3,height:height*Math.ceil(group.length/3),channels:3,background:'#CCD6DB'}}).composite(layers).jpeg({quality:62}).toBuffer();
    fs.writeFileSync(folder+'sheet'+i+'.jpg',pic);
    const b=pic.toString('base64');
    for(let j=0;j<b.length;j+=1700)console.log('KWJ'+i+'_'+j+'='+b.slice(j,j+1700));
 }
})().catch(e=>{console.error(e.name);process.exitCode=1});

