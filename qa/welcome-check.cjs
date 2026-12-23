const sharp=require('sharp');
(async()=>{
 const data=await sharp(process.argv[2]).removeAlpha().resize(250,520,{fit:'fill'}).greyscale().raw().toBuffer();
 const lines=Array.from({length:520},(_,y)=>data.subarray(y*250,(y+1)*250).reduce((sum,p)=>sum+(p<92?1:0),0));
 const dark=lines.slice(215,505).filter(x=>x>136).length;
 console.log('RELEASE visible welcome button rows',dark);
 if(dark<10||dark>85||Math.max(...lines.slice(45,360))<14)process.exitCode=1;
})().catch(()=>process.exitCode=2);
