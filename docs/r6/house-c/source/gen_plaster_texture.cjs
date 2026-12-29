const fs=require('fs'), zlib=require('zlib');
const size=1024, seed=7;
function hash(ix,iy){ let h=(ix*374761393+iy*668265263+seed*1442695041)|0; h=(h^(h>>>13))*1274126177|0; h=h^(h>>>16); return ((h>>>0)%100000)/100000; }
function vnoise(x,y,per){ const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy; const sx=fx*fx*(3-2*fx),sy=fy*fy*(3-2*fy); const x0=((ix%per)+per)%per,x1=(((ix+1)%per)+per)%per,y0=((iy%per)+per)%per,y1=(((iy+1)%per)+per)%per; const a=hash(x0,y0),b=hash(x1,y0),c=hash(x0,y1),d=hash(x1,y1); return a*(1-sx)*(1-sy)+b*sx*(1-sy)+c*(1-sx)*sy+d*sx*sy; }
const octs=[[4,0.40],[8,0.25],[16,0.16],[32,0.11],[64,0.08]];
const raw=Buffer.alloc(size*(size*3+1));
for(let y=0;y<size;y++){ raw[y*(size*3+1)]=0; for(let x=0;x<size;x++){
  const u=x/size,v=y/size; let n=0; for(const [per,w] of octs) n+=w*vnoise(u*per,v*per,per);
  const fine=(hash(x,y)-0.5)*0.045; const t=Math.min(1,Math.max(0,(n-0.25)/0.5));
  let r=0.79*(1-t)+0.59*t, g=0.69*(1-t)+0.50*t, b=0.50*(1-t)+0.34*t;
  const sp=hash(x*3+7,y*5+11); if(sp>0.996){r*=0.78;g*=0.78;b*=0.78;}
  // occasional pale lime bloom
  const lb=hash(x*5+3,y*7+1); if(lb>0.9985){r=r*0.6+0.82*0.4;g=g*0.6+0.78*0.4;b=b*0.6+0.66*0.4;}
  const i=y*(size*3+1)+1+x*3;
  raw[i]=Math.max(0,Math.min(255,Math.round((r+fine)*255)));
  raw[i+1]=Math.max(0,Math.min(255,Math.round((g+fine*0.9)*255)));
  raw[i+2]=Math.max(0,Math.min(255,Math.round((b+fine*0.7)*255)));
}}
function crc32(buf){ let c, crc=0xffffffff; for(let n=0;n<buf.length;n++){ c=(crc^buf[n])&0xff; for(let k=0;k<8;k++) c=c&1?0xedb88320^(c>>>1):c>>>1; crc=(crc>>>8)^c; } return (crc^0xffffffff)>>>0; }
function chunk(type,data){ const len=Buffer.alloc(4); len.writeUInt32BE(data.length); const td=Buffer.concat([Buffer.from(type,'ascii'),data]); const crc=Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len,td,crc]); }
const ihdr=Buffer.alloc(13); ihdr.writeUInt32BE(size,0); ihdr.writeUInt32BE(size,4); ihdr[8]=8; ihdr[9]=2; ihdr[10]=0; ihdr[11]=0; ihdr[12]=0;
const png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',zlib.deflateSync(raw,{level:9})),chunk('IEND',Buffer.alloc(0))]);
fs.writeFileSync('F:/tshdworld/docs/r6/house-c/source/hc_sand_plaster_diff.png',png); console.log('png',png.length);