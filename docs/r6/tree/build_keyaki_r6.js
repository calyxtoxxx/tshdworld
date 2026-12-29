
// R6 Keyaki (Japanese zelkova) authoring script — runs in Baku (Blender 5.3, Psychoscript JS).
// Usage: ba --session keyaki-r6 script docs/r6/tree/build_keyaki_r6.js --root F:\tshdworld\docs\r6\tree --timeout_ms 900000
// Writes ONLY under the fs root (docs/r6/tree): textures/, keyaki_r6.blend, keyaki_r6_lod0.glb, stats.json
const ABS = "F:/tshdworld/docs/r6/tree";
const TEXDIR = "F:/tshdworld/docs/r6/tree/textures";

// ----------------------------------------------------------------------------- deterministic RNG + math
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
const R=Math.random;
const PI=Math.PI, TAU=PI*2, D2R=PI/180;
function clamp(x,a,b){return x<a?a:(x>b?b:x);}
function lerp(a,b,t){return a+(b-a)*t;}
function sstep(a,b,x){const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);}
function V(x,y,z){return [x,y,z];}
function vadd(a,b){return [a[0]+b[0],a[1]+b[1],a[2]+b[2]];}
function vsub(a,b){return [a[0]-b[0],a[1]-b[1],a[2]-b[2]];}
function vmul(a,s){return [a[0]*s,a[1]*s,a[2]*s];}
function vmad(a,b,s){return [a[0]+b[0]*s,a[1]+b[1]*s,a[2]+b[2]*s];}
function vdot(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2];}
function vcross(a,b){return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];}
function vlen(a){return Math.hypot(a[0],a[1],a[2]);}
function vnorm(a){const l=Math.hypot(a[0],a[1],a[2])||1;return [a[0]/l,a[1]/l,a[2]/l];}
function lerp3(a,b,t){return [lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)];}

// ----------------------------------------------------------------------------- geo accumulators
class Geo{
  constructor(){this.pos=[];this.uv=[];this.col=[];this.fv=[];this.nv=0;}
  vert(p,u,v,c){this.pos.push(p[0],-p[2],p[1]);this.uv.push(u,v);this.col.push(c[0],c[1],c[2],1);return this.nv++;} // authoring coords are (x, height, depth) -> Blender Z-up (x,-depth,height)
  face(a,b,c){this.fv.push(a,b,c);}
}

// ----------------------------------------------------------------------------- tube builder
// radFn(frac, cum) -> radius. lobes(th, frac, cum) -> radial multiplier. flattenZ squashes the section along world Z (roots).
function tube(geo, pts, radFn, radial, tileU, tileV, vOff, opt){
  opt=opt||{};
  const n=pts.length; if(n<2)return;
  const ts=[];
  for(let i=0;i<n;i++){
    let t;
    if(i===0)t=vnorm(vsub(pts[1],pts[0]));
    else if(i===n-1)t=vnorm(vsub(pts[n-1],pts[n-2]));
    else t=vnorm(vsub(pts[i+1],pts[i-1]));
    ts.push(t);
  }
  const ref=Math.abs(ts[0][2])<0.9?[0,0,1]:[1,0,0];
  let nrm=vnorm(vcross(ts[0],ref));
  let cum=0, prev=-1;
  const shade0=opt.shade===undefined?1:opt.shade;
  const flatZ=opt.flatZ===undefined?1:opt.flatZ;
  const vertsPerRing=radial+1;
  const urep=Math.max(1,Math.round(TAU*radFn(0.35,0.3)/Math.max(0.05,tileU)));
  for(let i=0;i<n;i++){
    const p=pts[i], t=ts[i];
    if(i>0){cum+=vlen(vsub(p,pts[i-1]));
      // parallel transport normal
      const dot=vdot(nrm,t); nrm=vnorm([nrm[0]-t[0]*dot,nrm[1]-t[1]*dot,nrm[2]-t[2]*dot]);
    }
    const b=vcross(t,nrm);
    const frac=i/(n-1);
    const r=radFn(frac,cum);
    const base=geo.nv;
    const shade=shade0*(0.80+0.20*frac)*(opt.aoBase?lerp(0.72,1.0,clamp(cum/0.8,0,1)):1);
    for(let j=0;j<=radial;j++){
      const th=TAU*j/radial;
      const rr=r*(opt.lobes?opt.lobes(th,frac,cum):1);
      const ox=nrm[0]*Math.cos(th)+b[0]*Math.sin(th);
      const oy=nrm[1]*Math.cos(th)+b[1]*Math.sin(th);
      const oz=nrm[2]*Math.cos(th)+b[2]*Math.sin(th);
      let co=[p[0]+ox*rr,p[1]+oy*rr,p[2]+oz*rr];
      if(flatZ!==1)co[2]=p[2]+(co[2]-p[2])*flatZ;
      const c=shade*(opt.noise?1+opt.noise*Math.sin(th*3+i*1.7+ (opt.seed||0)):1);
      geo.vert(co, j/radial*urep, vOff+cum/tileV, [c*0.96,c*0.94,c*0.90]);
    }
    if(prev>=0){
      for(let j=0;j<radial;j++){
        const a=prev+j,b1=prev+j+1,c=base+j,d=base+j+1;
        geo.face(a,b1,c); geo.face(b1,d,c);
      }
    }
    prev=base;
  }
}

// ----------------------------------------------------------------------------- path helper (smooth sine-wobble, not random per-step jitter)
function makePath(start, dir, length, npts, rng, bendTarget, bendAmt, wobble, wobbleFreq){
  const pts=[start.slice()]; let d=vnorm(dir); const seg=length/Math.max(1,npts-1);
  const ph=[rng()*TAU,rng()*TAU,rng()*TAU], fr=wobbleFreq||2.2;
  for(let i=1;i<npts;i++){
    if(bendTarget&&bendAmt)d=vnorm(vmad(d,vnorm(vsub(bendTarget,d)),bendAmt/(npts-1)));
    if(wobble){
      const a=i/(npts-1)*PI*fr;
      const nz=[Math.sin(a+ph[0])*0.6+Math.sin(a*2.3+ph[1])*0.4, Math.sin(a*1.3+ph[2])*0.6+Math.sin(a*2.8+ph[0])*0.4, Math.sin(a*1.7+ph[1])*0.6+Math.sin(a*3.1+ph[2])*0.4];
      d=vnorm([d[0]+nz[0]*wobble,d[1]+nz[1]*wobble,d[2]+nz[2]*wobble]);
    }
    pts.push(vmad(pts[i-1],d,seg));
  }
  return pts;
}
function ptTan(pts,t){
  const x=clamp(t,0,1)*(pts.length-1); const i=Math.min(pts.length-2,Math.floor(x)); const f=x-i;
  return [lerp3(pts[i],pts[i+1],f), vnorm(vsub(pts[i+1],pts[i]))];
}
function pathLen(pts){let L=0;for(let i=1;i<pts.length;i++)L+=vlen(vsub(pts[i],pts[i-1]));return L;}

// ============================================================================= TEXTURES
// 1) authored leaf albedo (veined, mottled, slightly variegated) 512x512, packed
function SCOL(r,g,b){return [r/255,g/255,b/255];}
async function makeLeafTexture(){
  const S=512; const img=D.images.new("keyaki_leaf_r6_rgb",S,S,{alpha:false,float_buffer:false});
  const px=new Float32Array(S*S*4);
  const base=SCOL(62,118,40), base2=SCOL(84,140,50), vein=SCOL(150,184,98), vein2=SCOL(120,162,74), yellow=SCOL(158,164,58), dark=SCOL(38,86,28);
  for(let y=0;y<S;y++){
    const v=y/(S-1);
    for(let x=0;x<S;x++){
      const u=x/(S-1); const du=Math.abs(u-0.5);
      // low-frequency mottling
      const n=0.5+0.25*Math.sin(u*13.1+2.2*Math.sin(v*7.3))+0.25*Math.sin(v*19.7+u*9.4+1.3);
      const n2=0.5+0.5*Math.sin(u*41.3+v*33.7+Math.sin(v*12.1)*2.0);
      let c=lerp3(base,base2,clamp(0.35+0.5*n,0,1));
      // large soft blotches (variegation)
      const bl=Math.sin(u*8.7+v*5.3)*Math.sin(v*9.1-u*3.7+0.7);
      c=lerp3(c,yellow,sstep(0.45,0.85,bl)*0.35);
      c=lerp3(c,dark,sstep(0.25,0.8,-bl)*0.28);
      // lateral veins: v = vk + 0.30*du + slight curve
      let veinAmt=0;
      for(let k=0;k<10;k++){
        const vk=0.045+k*0.098; const line=vk+0.34*Math.pow(du,1.25)+0.012*Math.sin(du*11+k);
        let d=Math.abs(v-line); d=Math.min(d,1-d);
        veinAmt=Math.max(veinAmt,Math.exp(-d*d/(0.0016+0.0022*du)));
      }
      // secondary veinlets
      const vn=Math.pow(0.5+0.5*Math.sin((v-vkFree(u,v))),1)*0; // placeholder no-op
      const fine=Math.exp(-Math.pow(Math.abs(Math.sin((v*63.0+Math.abs(u-0.5)*38.0+Math.sin(v*20.0)*1.2))),2)/0.025)*0.25;
      veinAmt=Math.max(veinAmt*0.85,fine);
      // midrib
      const mid=Math.exp(-(du*du)/(2*0.026*0.026));
      c=lerp3(c,vein,clamp(veinAmt*0.55,0,1));
      c=lerp3(c,vein,clamp(mid*0.9,0,1));
      // fine grain
      const g=0.94+0.10*n2; c=[c[0]*g,c[1]*g,c[2]*g];
      const i=(y*S+x)*4; px[i]=clamp(c[0],0,1); px[i+1]=clamp(c[1],0,1); px[i+2]=clamp(c[2],0,1); px[i+3]=1;
    }
  }
  img.pixels.foreach_set(px);
  await ba.image.save({image:img.name,path:TEXDIR+"/keyaki_leaf_r6_albedo.png",raw:true});
  return D.images.load(TEXDIR+"/keyaki_leaf_r6_albedo.png",{check_existing:false});
}
function vkFree(u,v){return 0;}

// 2) tinted bark albedo derived from the retained scanned CC0 japanese_zelkova_bark diff map
async function makeBarkTexture(){
  const src=D.images.load("F:/tshdworld/public/assets/textures/japanese_zelkova_bark/diff.jpg",{check_existing:false});
  const W=src.size[0], H=src.size[1]; const a=new Float32Array(W*H*4); src.pixels.foreach_get(a);
  const img=D.images.new("keyaki_bark_r6_albedo_rgb",W,H,{alpha:false,float_buffer:false});
  const out=new Float32Array(W*H*4);
  const tint=[0.66,0.61,0.56];
  for(let i=0;i<W*H;i++){
    for(let ch=0;ch<3;ch++){
      let v=a[i*4+ch]*tint[ch];
      v=Math.pow(clamp(v,0,1),1.18); // deepen furrow contrast slightly
      out[i*4+ch]=clamp(v,0,1);
    }
    out[i*4+3]=1;
  }
  img.pixels.foreach_set(out);
  await ba.image.save({image:img.name,path:TEXDIR+"/keyaki_bark_r6_albedo.png",raw:true});
  return D.images.load(TEXDIR+"/keyaki_bark_r6_albedo.png",{check_existing:false});
}

// ============================================================================= LEAF MESH
// 14 tris: 4 rows x 3 verts + tip. Outline widths: base 0.34 -> 1.0 (tooth) -> 0.72 (sinus) -> 0.86 (2nd tooth) -> tip 0.
const LEAF_T=[0.00,0.26,0.52,0.80];
const LEAF_W=[0.30,1.00,0.72,0.84];
function addLeaf(geo,pos,ydir,xdir,length,widthRatio,col,fold,arch,droop){
  const y=vnorm(ydir); let x=vmad(xdir, y, -vdot(xdir,y));
  if(vlen(x)<1e-5){x=vcross(y,Math.abs(y[2])<0.9?[0,0,1]:[1,0,0]);}
  x=vnorm(x); const n=vnorm(vcross(x,y)); const half=length*widthRatio*0.5;
  const rows=[];
  for(let i=0;i<4;i++){
    const t=LEAF_T[i], wf=LEAF_W[i], w=half*wf;
    const curve=vadd(vmul(n,(fold*w*0.45)-arch*length*t*t),[0,0,-droop*length*t*t]);
    const c=vadd(vmad(pos,y,length*t),curve);
    const l=vadd(vsub(c,vmul(x,w)),vmul(n,fold*w));
    const r=vadd(vadd(c,vmul(x,w)),vmul(n,fold*w));
    const shade=0.86+0.14*t; const cl=[col[0]*shade,col[1]*(shade+0.02),col[2]*shade];
    const vc=[col[0]*0.92,col[1]*0.92,col[2]*0.92];
    rows.push([geo.vert(l,0.5-0.47*wf,t,cl),geo.vert(c,0.5,t,vc),geo.vert(r,0.5+0.47*wf,t,cl)]);
  }
  const tipc=vadd(vmad(pos,y,length),[0,0,-droop*length - arch*length*0.35 + fold*half*0.15]);
  const ct=[Math.min(1,col[0]*1.06),Math.min(1,col[1]*1.10),Math.min(1,col[2]*0.96)];
  const tip=geo.vert(tipc,0.5,1.0,ct);
  for(let i=0;i<3;i++){
    const [l0,c0,r0]=rows[i], [l1,c1,r1]=rows[i+1];
    geo.face(l0,c0,l1); geo.face(c0,c1,l1); geo.face(c0,r0,c1); geo.face(r0,r1,c1);
  }
  const [l3,c3,r3]=rows[3];
  geo.face(l3,c3,tip); geo.face(c3,r3,tip);
}

// leaf colour classes (linear multipliers on the green albedo): deep, mid, bright, sun-yellow, bronze accent
const LEAF_PALETTE=[
  {w:0.22,c:[0.56,0.66,0.58]},
  {w:0.34,c:[0.74,0.84,0.72]},
  {w:0.22,c:[0.92,0.95,0.80]},
  {w:0.14,c:[1.00,0.92,0.62]},
  {w:0.05,c:[0.95,0.72,0.44]},
  {w:0.03,c:[1.00,0.82,0.40]},
];
function pickLeafCol(rng,exposure){
  let r=rng(),acc=0,base=LEAF_PALETTE[1].c;
  for(const p of LEAF_PALETTE){acc+=p.w;if(r<=acc){base=p.c;break;}}
  const j=0.90+0.20*rng(); const e=0.90+0.16*exposure;
  return [clamp(base[0]*j*e,0,1),clamp(base[1]*j*e,0,1),clamp(base[2]*j*e,0,1)];
}

// ============================================================================= TREE SKELETON
function buildTree(seed){
  const rng=mulberry32(seed);
  const branches=[]; // {pts,r0,r1,level,collar,collarH,flatZ,shade,vOff,lobes}
  const shoots=[];   // twig-like axes that carry leaves
  const H=9.0, TRUNK_LEN=2.80, TRUNK_R0=0.385, TRUNK_R1=0.265;
  // --- trunk centerline (gentle lean + S-curve)
  function trunkPos(s){
    const y=-0.22+(TRUNK_LEN+0.22)*s;
    const x=0.13*s*s+0.075*Math.sin(s*3.4+0.25)-0.035*s;
    const z=-0.03*s+0.085*Math.sin(s*2.6+1.1)-0.02;
    return [x,y,z];
  }
  function trunkR(s){return lerp(TRUNK_R0,TRUNK_R1,s);}
  function trunkFlare(s){
    const y=-0.22+(TRUNK_LEN+0.22)*s; const h=Math.max(0,y);
    return 1.0+0.92*Math.exp(-h/0.20)+0.26*Math.exp(-h/0.95);
  }
  function trunkLobes(th,frac,cum){
    const y=-0.22+(TRUNK_LEN+0.22)*frac; const h=Math.max(0,y);
    const k=0.35+1.05*Math.exp(-h/0.80);
    return 1.0+k*(0.090*Math.sin(3*th+0.6)+0.060*Math.sin(5*th+2.1)+0.040*Math.sin(8*th+0.2+frac*2.0));
  }
  {
    const n=22; const pts=[]; for(let i=0;i<n;i++)pts.push(trunkPos(i/(n-1)));
    const rTop=TRUNK_R1*0.86; let a=TRUNK_R0/TRUNK_R1;
    branches.push({pts,radFn:(f,cum)=>{const s=f;return lerp(TRUNK_R0,TRUNK_R1,s)*trunkFlare(s);},radial:20,tileU:1.7,tileV:1.9,vOff:0.13,level:0,lobes:trunkLobes,shade:1.0,noise:0.04});
  }
  // --- buttress roots: irregular azimuths (clustered on two sides), sinuous, some forked, buried ends
  const rootAz=[-26,-8,10,27,54,72,120,150,172,204,246,282,318];
  const rootLens=[1.65,2.55,1.25,1.95,1.65,1.05,2.15,1.35,1.90,1.15,1.75,1.45,1.80];
  const rootBaseY=[0.36,0.27,0.44,0.31,0.29,0.48,0.25,0.40,0.31,0.45,0.30,0.42,0.34];
  for(let i=0;i<rootAz.length;i++){
    const az=(rootAz[i]+(rng()-0.5)*14)*D2R; const out=[Math.cos(az),0,Math.sin(az)];
    const sy=rootBaseY[i]+(rng()-0.5)*0.06;
    const sAt=clamp((sy+0.22)/(TRUNK_LEN+0.22),0.05,0.3);
    const tp=trunkPos(sAt); const st=[tp[0]+out[0]*trunkR(sAt)*0.42,tp[1],tp[2]+out[2]*trunkR(sAt)*0.42];
    const L=rootLens[i]*(0.92+0.16*rng());
    const dir0=vnorm([out[0]+(rng()-0.5)*0.20,-0.22-Math.abs(rng())*0.10,out[2]+(rng()-0.5)*0.20]);
    const bend=vnorm([out[0]*0.42+out[2]*0.15,-0.20,out[2]*0.58-out[0]*0.15]);
    const nR=9;
    const pts=makePath(st,dir0,L,nR,rng,bend,0.80,0.13,1.25);
    // smooth sink toward / just under the ground plane over the outer part (no kinks)
    for(let k=1;k<pts.length;k++){
      const fr=k/(pts.length-1);
      const targetY=lerp(pts[1][1], -0.16, sstep(0.25,1.0,fr));
      pts[k][1]=lerp(pts[k][1],targetY,sstep(0.15,0.7,fr));
    }
    // lateral S-ripple in XZ so roots are not straight spokes
    const side=[-out[2],0,out[0]]; const ph=rng()*TAU, amp=0.14+0.12*rng();
    for(let k=2;k<pts.length;k++){const fr=k/(pts.length-1); const w=Math.sin(fr*PI*1.9+ph)*amp*fr*fr; pts[k][0]+=side[0]*w; pts[k][2]+=side[2]*w;}
    const r0=lerp(0.205,0.115,rng())*(0.85+0.40*Math.abs(Math.sin(az*1.5)));
    const b={pts,radFn:(f_)=>{const r=lerp(r0,0.008,Math.pow(f_,1.55));return r;},radial:9,tileU:1.5,tileV:1.7,vOff:rng()*2,level:1,flatZ:0.80,shade:0.86,noise:0.07};
    branches.push(b);
    // fork on longer roots
    if(L>1.5 && rng()<0.85){
      const fk=0.38+0.22*rng(); const fp=ptTan(pts,fk); const fd=vnorm([fp[1][0]+out[0]*0.5+side[0]*(rng()<0.5?-0.7:0.7),-0.20,fp[1][2]+out[2]*0.5+side[2]*(rng()<0.5?-0.7:0.7)]);
      const fl=L*(0.34+0.22*rng());
      const fpts=makePath(fp[0],fd,fl,6,rng,vnorm([fd[0],-0.14,fd[2]]),0.5,0.12,1.2);
      for(let k=1;k<fpts.length;k++){const fr=k/(fpts.length-1);fpts[k][1]=lerp(fp[0][1],-0.12,fr);}
      const fr=r0*lerp(1.0,0.32,fk)*0.66;
      branches.push({pts:fpts,radFn:(f_)=>lerp(fr,0.006,Math.pow(f_,1.35)),radial:7,tileU:1.5,tileV:1.7,vOff:rng()*2,level:2,flatZ:0.80,shade:0.84,noise:0.07});
    }
  }

  // --- scaffolds: asymmetric broad vase. Limbs arch OUTWARD first and turn upward toward the tips (quadratic Bezier in out/up frame).
  const SCAF=[
    {az:-30, y:2.22, tipOut:4.25, tipUp:2.35, ctrlOut:2.25, ctrlUp:0.55, rF:0.60, sway:-0.20},
    {az:152, y:2.38, tipOut:4.55, tipUp:2.60, ctrlOut:2.45, ctrlUp:0.65, rF:0.64, sway:0.28},
    {az:256, y:2.52, tipOut:3.95, tipUp:3.45, ctrlOut:1.95, ctrlUp:0.95, rF:0.58, sway:0.18},
    {az: 62, y:2.66, tipOut:4.65, tipUp:2.80, ctrlOut:2.55, ctrlUp:0.60, rF:0.66, sway:-0.22},
    {az:-104,y:2.80, tipOut:3.90, tipUp:3.35, ctrlOut:1.95, ctrlUp:0.95, rF:0.58, sway:0.15},
    {az:  8, y:2.60, tipOut:1.55, tipUp:6.25, ctrlOut:0.50, ctrlUp:2.45, rF:0.78, sway:-0.10},
    {az:222, y:2.42, tipOut:2.95, tipUp:4.45, ctrlOut:1.45, ctrlUp:1.50, rF:0.44, sway:0.16},
    {az: 38, y:2.58, tipOut:2.75, tipUp:4.65, ctrlOut:1.35, ctrlUp:1.65, rF:0.46, sway:-0.14},
    {az:198, y:1.55, tipOut:2.10, tipUp:0.62, ctrlOut:1.25, ctrlUp:0.10, rF:0.25, sway:0.20},
  ];
  const limbs=[];
  for(const sc of SCAF){
    const az=sc.az*D2R; const out=[Math.cos(az),0,Math.sin(az)]; const side=[-out[2],0,out[0]];
    const sAt=clamp((sc.y+0.22)/(TRUNK_LEN+0.22),0.08,0.995); const tp=trunkPos(sAt);
    const start=vadd(tp,vmul(out,trunkR(sAt)*0.14));
    const P0=start, C=vadd(vadd(start,vmul(out,sc.ctrlOut)),[0,sc.ctrlUp,0]), P3=vadd(vadd(start,vmul(out,sc.tipOut)),[0,sc.tipUp,0]);
    const npts=sc.tipOut>3.0?15:11;
    const ph1=rng()*TAU, ph2=rng()*TAU;
    const pts=[];
    for(let i=0;i<npts;i++){
      const t=i/(npts-1), u=1-t;
      const p=[u*u*P0[0]+2*u*t*C[0]+t*t*P3[0], u*u*P0[1]+2*u*t*C[1]+t*t*P3[1], u*u*P0[2]+2*u*t*C[2]+t*t*P3[2]];
      // smooth organic wander (increases toward tip), keeps the limb from reading as a perfect arc
      const w=Math.sin(t*PI)*0.22+Math.sin(t*TAU*0.9+ph1)*0.10*t;
      p[0]+=out[0]*w*sc.sway+side[0]*(Math.sin(t*PI*1.3+ph2)*0.26*t);
      p[2]+=out[2]*w*sc.sway+side[2]*(Math.sin(t*PI*1.3+ph2)*0.26*t);
      p[1]+=Math.sin(t*PI*2.2+ph1)*0.12*Math.sin(t*PI);
      pts.push(p);
    }
    let L=0; for(let i=1;i<npts;i++)L+=vlen(vsub(pts[i],pts[i-1]));
    const r0=trunkR(sAt)*sc.rF;
    const r1=r0*(0.17+0.05*rng());
    const limb={pts,radFn:(f_,cum)=>{const r=lerp(r0,r1,Math.pow(f_,0.88));return r*(1+0.24*Math.exp(-Math.max(0,cum)/0.17));},radial:14,tileU:1.7,tileV:1.9,vOff:rng()*2,level:1,shade:0.97,noise:0.035,az,L,r0,r1};
    limb.rAt=(f_)=>lerp(r0,r1,Math.pow(clamp(f_,0,1),0.88));
    branches.push(limb); limbs.push(limb);
  }

  // --- generic child-branch spawner
  function spawnChildren(parent, parentRadAt, level, rng, cfg){
    const pts=parent.pts, out=parent.az!==undefined?[Math.cos(parent.az),0,Math.sin(parent.az)]:ptTan(pts,0.5)[0];
    const N=cfg.count, kids=[];
    for(let k=0;k<N;k++){
      const tt=lerp(cfg.t0,cfg.t1,(k+(0.15+0.7*rng()))/N);
      const [sp,stg]=ptTan(pts,tt);
      let side=vcross(stg,[0,1,0]); if(vlen(side)<0.25)side=vcross(stg,out); side=vnorm(side);
      const alt=(k%2===0)?1:-1; const flip=rng()<0.14?-1:1;
      const upW=cfg.upMin+(cfg.upMax-cfg.upMin)*rng();
      let dir=vnorm(vadd(vadd(vadd(vmul(stg,cfg.fwd),vmul(side,alt*flip*cfg.side)),vmul(out,cfg.outW)),vmul([0,1,0],upW)));
      if(rng()<cfg.sagChance)dir=vnorm(vadd(dir,[0,-0.22,0]));
      const tl=clamp(1.0,0.55,1.15); // length profile: shorter near base of parent
      const tlFactor=(1.0-cfg.baseShort*Math.exp(-tt*5.0))*(1.0-cfg.tipShort*tt);
      const L=parent.L*cfg.lenMin+(parent.L*(cfg.lenMax-cfg.lenMin))*rng();
      const len=L*tlFactor*(0.82+0.30*rng());
      const bendT=vnorm([out[0]*cfg.bendOut+side[0]*alt*0.28, cfg.bendUp, out[2]*cfg.bendOut+side[2]*alt*0.28]);
      const npts=cfg.npts||6;
      const cp=makePath(sp,dir,len,npts,rng,bendT,cfg.bend,cfg.wob,cfg.wobFreq||1.8);
      const pr=parentRadAt(tt);
      const cr0=Math.max(cfg.minR,pr*cfg.rFactor*(0.86+0.28*rng()));
      const cr1=Math.max(cfg.minR1,cr0*cfg.taper);
      const kid={pts:cp,radFn:(f,cum)=>{const r=lerp(cr0,cr1,Math.pow(f,0.95));return r*(1+cfg.collar*Math.exp(-Math.max(0,cum)/cfg.collarH));},radial:cfg.radial,tileU:cfg.tileU||1.6,tileV:cfg.tileV||1.8,vOff:rng()*2,level:level,shade:cfg.shade||0.95,noise:0.03,L:len,az:Math.atan2(out[2],out[0]),r0:cr0,r1:cr1};
      kid.rAt=(f)=>lerp(cr0,cr1,Math.pow(clamp(f,0,1),0.95));
      branches.push(kid); kids.push(kid);
    }
    return kids;
  }

  // crown density field: suppress some growth near deliberate "sky windows" to break the silhouette
  const voids=[
    {c:[-1.5,5.4,-0.9],r:0.82,p:0.60},
    {c:[ 2.5,6.6, 1.5],r:0.70,p:0.55},
    {c:[-0.2,8.05,1.35],r:0.55,p:0.55},
    {c:[ 0.6,4.6,-2.9],r:0.62,p:0.50},
    {c:[-2.9,6.2, 1.9],r:0.62,p:0.45},
  ];
  function voidFactor(p){
    let f=1.0;
    for(const v of voids){const dx=p[0]-v.c[0],dy=p[1]-v.c[1],dz=p[2]-v.c[2]; const d=Math.sqrt(dx*dx+dy*dy+dz*dz)/v.r; if(d<1){const k=1-sstep(0.25,1.0,d); f=Math.min(f,1-v.p*k);} }
    // crown light shaping: slightly thinner on the shaded interior (avoid pure ball); boost outer shell
    return f;
  }
  // tertiary shoots on secondaries
  const tertiaryAxes=[]; // {k:k v_final...}
  const cfgSec={count:7,t0:0.17,t1:0.97,lenMin:0.33,lenMax:0.52,baseShort:0.42,tipShort:0.28,fwd:0.30,side:0.86,outW:0.40,upMin:0.00,upMax:0.30,sagChance:0.20,bendOut:0.52,bendUp:0.46,bend:0.66,wob:0.085,wobFreq:1.9,npts:7,rFactor:0.50,taper:0.20,minR:0.011,minR1:0.004,collar:0.16,collarH:0.08,radial:7,shade:0.94};
  const cfgTer={count:6,t0:0.12,t1:0.97,lenMin:0.36,lenMax:0.58,baseShort:0.45,tipShort:0.22,fwd:0.46,side:0.82,outW:0.30,upMin:-0.10,upMax:0.30,sagChance:0.30,bendOut:0.40,bendUp:0.34,bend:0.55,wob:0.11,wobFreq:2.2,npts:5,rFactor:0.53,taper:0.20,minR:0.007,minR1:0.0034,collar:0.10,collarH:0.05,radial:5,shade:0.92};
  const cfgTwig={count:5,t0:0.10,t1:0.97,lenMin:0.40,lenMax:0.68,baseShort:0.38,tipShort:0.12,fwd:0.52,side:0.80,outW:0.34,upMin:-0.26,upMax:0.24,sagChance:0.34,bendOut:0.42,bendUp:0.10,bend:0.46,wob:0.15,wobFreq:2.6,npts:5,rFactor:0.57,taper:0.24,minR:0.0052,minR1:0.0022,collar:0.06,collarH:0.03,radial:4,shade:0.90};

  function addTerminal(parent,parentRadAt,level,cfg,rng,fractionStart,lengthFrac,refDir){
    const tt=fractionStart; const [sp,stg]=ptTan(parent.pts,tt);
    const dir=vnorm(vadd(stg,vadd(vmul(refDir,0.25),[0,0.08+rng()*0.12,0])));
    const len=parent.L*lengthFrac*(0.85+0.3*rng());
    const pts=makePath(sp,dir,len,cfg.npts,rng,vnorm(vadd(stg,[0,cfg.bendUp*0.4,0])),cfg.bend*0.8,cfg.wob*1.1,cfg.wobFreq);
    const pr=parentRadAt(tt); const cr0=Math.max(cfg.minR,pr*0.72); const cr1=Math.max(cfg.minR1,cr0*0.45);
    const kid={pts,radFn:(f)=>lerp(cr0,cr1,Math.pow(f,0.95)),radial:Math.max(3,cfg.radial-1),tileU:cfg.tileU||1.6,tileV:cfg.tileV||1.8,vOff:rng()*2,level:level,shade:cfg.shade||0.9,noise:0.03,L:len,az:parent.az,r0:cr0,r1:cr1};
    kid.rAt=(f)=>lerp(cr0,cr1,Math.pow(clamp(f,0,1),0.95));
    branches.push(kid); return kid;
  }

  for(const limb of limbs){
    const secs=spawnChildren(limb,limb.rAt,2,rng,cfgSec);
    // terminal continuation of each scaffold
    const limbTipDir=vnorm(vsub(limb.pts[limb.pts.length-1],limb.pts[limb.pts.length-2]));
    const lterm=addTerminal(limb,limb.rAt,2,cfgSec,rng,0.94,0.16,[Math.cos(limb.az),0,Math.sin(limb.az)]);
    secs.push(lterm);
    for(const sec of secs){
      if(voidFactor(sec.pts[sec.pts.length-1])<0.55&&rng()<0.6)continue; // sky windows: drop some whole secondary tips
      let ters=spawnChildren(sec,sec.rAt,3,rng,cfgTer);
      // terminal tertiary continuing the secondary
      ters.push(addTerminal(sec,sec.rAt,3,cfgTer,rng,0.94,0.22,[Math.cos(sec.az),0,Math.sin(sec.az)]));
      for(const ter of ters){
        const terTip=ter.pts[ter.pts.length-1];
        if(rng()>voidFactor(terTip)*0.85+0.15)continue;
        // tertiary axis itself is a leafy shoot
        shoots.push({axis:ter,level:'tertiary'});
        let twigs=spawnChildren(ter,ter.rAt,4,rng,cfgTwig);
        twigs.push(addTerminal(ter,ter.rAt,4,cfgTwig,rng,0.94,0.34,[Math.cos(ter.az),0,Math.sin(ter.az)]));
        for(const tw of twigs){
          const tip=tw.pts[tw.pts.length-1];
          const vf=voidFactor(tip);
          if(rng()>vf*0.88+0.12)continue;
          shoots.push({axis:tw,level:'twig'});
          // two alternate lateral sub-twigs off each twig: feathery, drooping sprays rather than upright fronds
          for(const stt of (rng()<0.50?[0.34+0.10*rng(),0.66+0.12*rng()]:[0.40+0.18*rng()])){
            const [sp,stg]=ptTan(tw.pts,stt);
            let side=vnorm(vcross(stg,[0,1,0])); if(vlen(side)<0.2)side=vcross(stg,[1,0,0]); side=vnorm(side);
            if(rng()<0.5)side=vmul(side,-1);
            const dir=vnorm(vadd(vadd(vadd(vmul(stg,0.50),vmul(side,0.80)),[Math.cos(tw.az)*0.20,Math.sin(tw.az)*0.20-0.05,0]),[0,-0.02+rng()*0.20,0]));
            const len=tw.L*(0.44+0.24*rng());
            const pts=makePath(sp,dir,len,4,rng,vnorm(vadd(stg,[0,0.12,0])),0.42,0.16,2.8);
            const cr0=Math.max(0.0036,tw.rAt(stt)*0.58), cr1=0.0020;
            const sub={pts,radFn:(f_)=>lerp(cr0,cr1,f_),radial:4,tileU:1.6,tileV:1.8,vOff:rng()*2,level:5,shade:0.88,noise:0.03,L:len,az:tw.az,r0:cr0,r1:cr1};
            branches.push(sub);
            shoots.push({axis:sub,level:'subtwig'});
          }
        }
      }
    }
  }
  return {branches,shoots,voidFactor,H,limbs};
}

// ============================================================================= FOLIAGE
function emitFoliage(geoLeaf, tree, rng){
  const {shoots,voidFactor}=tree; let leaves=0, nodes=0;
  for(const s of shoots){
    const axis=s.axis, pts=axis.pts; const L=pathLen(pts);
    const leafy = s.level==='tertiary'?0.55:(s.level==='subtwig'?0.9:1.0);
    // node spacing: alternate two-ranked leaves along the shoot, terminal rosette of 3
    const spacing=(s.level==='tertiary'?0.058:(L<0.22?0.026:0.030))*(0.86+0.28*rng());
    const nn=Math.max(2,Math.floor(L/spacing));
    let sideSign=rng()<0.5?1:-1;
    for(let k=0;k<nn;k++){
      const t=lerp(0.06,0.985,(k+0.35*rng())/nn);
      const keep=(s.level==='tertiary'?0.52:1.0);
      // deterministic draws
      const szJ=0.78+0.44*rng(), col=pickLeafCol(rng,0.2+0.8*t), roll=(rng()-0.5)*1.25, upBias=-0.04+0.30*rng(), fwd=0.42+0.30*rng(), droopBias=rng()*0.30;
      const col2=rng(); const size2=0.82+0.35*rng();
      if(rng()>keep*leafy)continue;
      const [p,tg]=ptTan(pts,t);
      const vf=voidFactor(p); if(rng()>vf*0.92+0.08)continue;
      let side=vcross(tg,[0,1,0]); if(vlen(side)<0.2){side=vcross(tg,[1,0,0]);} side=vnorm(side);
      // two-ranked: alternate sides; occasionally a small paired leaf
      const alt=sideSign; sideSign=-sideSign;
      const sdir=vadd(vmul(side,alt),vmul([0,0,1],roll*0.45));
      const ydir=vnorm(vadd(vadd(vadd(vmul(tg,fwd),vmul(sdir,0.80)),[0,upBias,0]),[Math.cos(axis.az)*0.14,0,Math.sin(axis.az)*0.14]));
      // blade plane: x roughly horizontal, rolled around leaf axis
      let xdir=vcross(ydir,[0,1,0]); if(vlen(xdir)<0.25)xdir=side; xdir=vnorm(xdir);
      const cr=Math.cos(roll), sr=Math.sin(roll);
      // rotate xdir around ydir (Rodrigues)
      const kd=vdot(ydir,xdir); const kc=vcross(ydir,xdir);
      xdir=vnorm([xdir[0]*cr+kc[0]*sr+ydir[0]*kd*(1-cr),xdir[1]*cr+kc[1]*sr+ydir[1]*kd*(1-cr),xdir[2]*cr+kc[2]*sr+ydir[2]*kd*(1-cr)]);
      // leaf size: species range ~7-13 cm, sun leaves smaller, inner/lower larger, slight noise
      let size=0.108*szJ*(0.86+0.20*(1-t*0.5));
      // height modulation: crown top slightly smaller, outer sun-exposed smaller
      const hr=clamp((p[1]-3.0)/6.2,0,1); size*=lerp(1.06,0.88,hr);
      size*=lerp(0.90,1.06,clamp(vf,0,1));
      const widthRatio=0.50+0.09*rng();
      addLeaf(geoLeaf,p,ydir,xdir,size,widthRatio,col,0.24+0.12*rng(),0.26+0.20*rng(),0.05+droopBias);
      leaves++;
      if(col2<0.16){ // occasional paired second leaf at node
        const [p2]=ptTan(pts,t); const ydir2=vnorm(vadd(vadd(vmul(tg,0.30),vmul(side,-alt*0.72)),[0,0.12+rng()*0.35,0]));
        let xdir2=vcross(ydir2,[0,1,0]); if(vlen(xdir2)<0.25)xdir2=vmul(side,-alt); xdir2=vnorm(xdir2);
        addLeaf(geoLeaf,p2,ydir2,xdir2,size*size2*0.92,widthRatio*0.95,pickLeafCol(rng,0.4),0.26,0.30,0.06+rng()*0.2);
        leaves++;
      }
    }
    // terminal rosette (3 leaves fanning from tip)
    {
      const [p,tg]=ptTan(pts,1.0);
      if(rng()<voidFactor(p)*0.9+0.1){
        for(let q=0;q<3;q++){
          const a=(q-1)*0.75+(rng()-0.5)*0.3;
          let side=vcross(tg,[0,1,0]); if(vlen(side)<0.2)side=vcross(tg,[1,0,0]); side=vnorm(side);
          const sg=vcross(tg,side);
          const ydir=vnorm(vadd(vadd(vmul(tg,Math.cos(a)*0.9),vmul(side,Math.sin(a)*0.85)),vmul(sg,0.28+rng()*0.3)));
          let xdir=vcross(ydir,[0,1,0]); if(vlen(xdir)<0.25)xdir=side; xdir=vnorm(xdir);
          addLeaf(geoLeaf,p,ydir,xdir,0.100*(0.82+0.30*rng()),0.50+0.08*rng(),pickLeafCol(rng,0.75),0.27,0.34,0.08+rng()*0.15);
          leaves++;
        }
      }
    }
  }
  return leaves;
}


// ============================================================================= BUILD + MATERIALS + EXPORT
const rng=mulberry32(600613);
const t0=Date.now();
const leafImg=await makeLeafTexture();
const barkImg=await makeBarkTexture();
const tree=buildTree(600613);

// --- materials
function makeBarkMat(albedoImg){
  const mat=D.materials.new("keyaki_bark_r6"); mat.use_nodes=true; const nt=mat.node_tree; let bsdf=null;
  for(const n of nt.nodes){if(n.type==='BSDF_PRINCIPLED')bsdf=n;}
  bsdf.inputs['Roughness'].default_value=0.88;
  if(bsdf.inputs['Specular IOR Level'])bsdf.inputs['Specular IOR Level'].default_value=0.32;
  const ta=nt.nodes.new('ShaderNodeTexImage'); ta.image=albedoImg; ta.location=[-420,220];
  nt.links.new(ta.outputs['Color'],bsdf.inputs['Base Color']);
  const nimg=D.images.load("F:/tshdworld/public/assets/textures/japanese_zelkova_bark/nor_gl.jpg",{check_existing:true});
  try{nimg.colorspace_settings.name='Non-Color';}catch(e){}
  const tn=nt.nodes.new('ShaderNodeTexImage'); tn.image=nimg; tn.location=[-640,-180];
  const nm=nt.nodes.new('ShaderNodeNormalMap'); nm.location=[-320,-180]; nm.inputs['Strength'].default_value=1.15;
  nt.links.new(tn.outputs['Color'],nm.inputs['Color']); nt.links.new(nm.outputs['Normal'],bsdf.inputs['Normal']);
  mat.use_backface_culling=false;
  return mat;
}
function makeLeafMat(img){
  const mat=D.materials.new("keyaki_leaf_r6"); mat.use_nodes=true; const nt=mat.node_tree; let bsdf=null;
  for(const n of nt.nodes){if(n.type==='BSDF_PRINCIPLED')bsdf=n;}
  bsdf.inputs['Roughness'].default_value=0.46;
  if(bsdf.inputs['Specular IOR Level'])bsdf.inputs['Specular IOR Level'].default_value=0.48;
  const t=nt.nodes.new('ShaderNodeTexImage'); t.image=img; t.location=[-560,180];
  const vc=nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name='Col'; vc.location=[-560,-90];
  const mix=nt.nodes.new('ShaderNodeMixRGB'); mix.blend_type='MULTIPLY'; mix.inputs[0].default_value=1.0; mix.location=[-250,120];
  nt.links.new(t.outputs['Color'],mix.inputs[1]); nt.links.new(vc.outputs['Color'],mix.inputs[2]);
  nt.links.new(mix.outputs[0],bsdf.inputs['Base Color']);
  mat.use_backface_culling=false;
  return mat;
}
const barkMat=makeBarkMat(barkImg);
const leafMat=makeLeafMat(leafImg);

// --- geometry: bark objects + foliage
const geoTrunk=new Geo();  // trunk + roots + scaffolds (level<=1)
const geoBranch=new Geo(); // level>=2
const geoLeaf=new Geo();
const lvlCount={};
for(const b of tree.branches){
  lvlCount[b.level]=(lvlCount[b.level]||0)+1;
  const g=b.level<=1?geoTrunk:geoBranch;
  const radial=b.radial;
  tube(g,b.pts,b.radFn,radial,b.tileU,b.tileV,b.vOff,{flatZ:b.flatZ,lobes:b.lobes,shade:b.shade,noise:b.noise,aoBase:b.level<=1});
}
const leafCount=emitFoliage(geoLeaf,tree,rng);
const shootCount=tree.shoots.length;
const t1=Date.now();

// --- scene cleanup (session was reset, still clear any defaults)
for(const o of Array.from(D.objects)){D.objects.remove(o,{do_unlink:true});}
const rootCol=D.collections.new("KEYAKI_R6"); C.scene.collection.children.link(rootCol);
const colWood=D.collections.new("Wood_TrunkRootsScaffolds"); rootCol.children.link(colWood);
const colBranch=D.collections.new("Wood_FineBranches"); rootCol.children.link(colBranch);
const colLeaf=D.collections.new("Foliage_Leaves"); rootCol.children.link(colLeaf);

async function upload(geo,name,mat,col){
  const me=D.meshes.new(name+"_mesh"); const ob=D.objects.new(name,me); col.objects.link(ob); me.materials.append(mat);
  const fv=new Uint32Array(geo.fv); const fs=new Int32Array(fv.length/3).fill(3);
  const uvs=new Float32Array(fv.length*2);
  for(let i=0;i<fv.length;i++){const vi=fv[i];uvs[i*2]=geo.uv[vi*2];uvs[i*2+1]=geo.uv[vi*2+1];}
  const positions=new Float32Array(geo.pos); const colors=new Float32Array(geo.col);
  await bulk.mesh_upload({object:name,positions,face_vertices:fv,face_sizes:fs,uvs,colors,color_domain:"POINT",color_name:"Col",uv_name:"UVMap",smooth:true});
  const ca=me.color_attributes.get?me.color_attributes.get('Col'):null;
  if(ca){try{me.color_attributes.active_color=ca;}catch(e){}}
  for(const p of me.polygons)p.use_smooth=true;
  return {name,verts:me.vertices.length,polys:me.polygons.length};
}
const obs=[];
obs.push(await upload(geoTrunk,"KEYAKI_TrunkRootsScaffolds",barkMat,colWood));
obs.push(await upload(geoBranch,"KEYAKI_FineBranches",barkMat,colBranch));
obs.push(await upload(geoLeaf,"KEYAKI_Leaves",leafMat,colLeaf));

// bounds from generated geometry
function bounds(pos){const mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9];for(let i=0;i<pos.length;i+=3){for(let k=0;k<3;k++){const v=pos[i+k];if(v<mn[k])mn[k]=v;if(v>mx[k])mx[k]=v;}}return {min:mn,max:mx};}
const bAll=bounds(geoTrunk.pos.concat(geoBranch.pos,geoLeaf.pos));
const bLeaf=bounds(geoLeaf.pos);
const bWood=bounds(geoTrunk.pos.concat(geoBranch.pos));
const tris=(geoTrunk.fv.length+geoBranch.fv.length+geoLeaf.fv.length)/3;
const stats={asset:"tree_keyaki",revision:"R6 prototype",seed:600613,blender:"5.3.0 (Baku 0.7.5)",coordinate_system:"Blender Z-up, metres; front = -Y in Blender (= +Z in glTF); ground plane y=0",
  totals:{triangles:tris,vertices:geoTrunk.nv+geoBranch.nv+geoLeaf.nv,leaves:leafCount,shoots:shootCount,branches:tree.branches.length,branch_levels:lvlCount},
  objects:{trunk:{tris:geoTrunk.fv.length/3,verts:geoTrunk.nv},branches:{tris:geoBranch.fv.length/3,verts:geoBranch.nv},leaves:{tris:geoLeaf.fv.length/3,verts:geoLeaf.nv}},
  bounds_all:bAll,bounds_wood:bWood,bounds_leaves:bLeaf,
  size:{height_above_ground:bAll.max[2],height_including_buried_roots:bAll.max[2]-bAll.min[2],width_x:bAll.max[0]-bAll.min[0],depth_y:bAll.max[1]-bAll.min[1],crown_diam_est:Math.max(bAll.max[0]-bAll.min[0],bAll.max[1]-bAll.min[1]),min_z:bAll.min[2]},
  materials:["keyaki_bark_r6","keyaki_leaf_r6"],images:{bark_albedo:"textures/keyaki_bark_r6_albedo.png (tinted from CC0 Poly Haven japanese_zelkova_bark diff.jpg)",bark_normal:"public/assets/textures/japanese_zelkova_bark/nor_gl.jpg (CC0, packed)",leaf_albedo:"textures/keyaki_leaf_r6_albedo.png (authored)"},
  build_ms:{total:Date.now()-t0,skeleton_plus_geo:t1-t0}};
console.log("STATS "+JSON.stringify(stats));

// --- pack textures and save self-contained .blend
try{await bpy.ops.file.pack_all();}catch(e){console.log("pack warning "+e);}
const saveRes=await ba.session.save({path:ABS+"/keyaki_r6.blend",copy:true});
console.log("SAVED "+JSON.stringify(saveRes));

// --- export GLB (selection of the three keyaki meshes)
await bpy.ops.object.select_all({action:'DESELECT'});
for(const o of D.objects){if(o.name.startsWith("KEYAKI_"))o.select_set(true);}
D.objects.get("KEYAKI_TrunkRootsScaffolds").select_set(true);
C.view_layer.objects.active=D.objects.get("KEYAKI_TrunkRootsScaffolds");
const glb=ABS+"/keyaki_r6_lod0.glb";
await bpy.ops.export_scene.gltf({filepath:glb,export_format:'GLB',use_selection:true,export_apply:true,export_vertex_color:'ACTIVE',export_all_vertex_colors:false,export_active_vertex_color_when_no_material:true,export_image_format:'AUTO',export_yup:true,export_normals:true,export_tangents:false});
fs.write("stats.json",JSON.stringify(stats,null,2));
return stats;
