// Draws the planet with plain WebGL2.
//
// The world is a sphere that can unroll into a flat map. Both are the same
// formula: a sphere of radius 1/k whose angles are scaled by k. k = 1 is the
// globe, k near 0 is the map. Everything is lit in local east/up/north
// directions, so light and shadow stay correct while it unrolls.
import { STEPS, ROWS, KINDS, WORLDS, cellKey } from './songs.js';
import { buildThings, FX, hexRgb } from './things.js';

const TAU = Math.PI * 2, SHEET = .0105, GROUND = 1 - 7 * SHEET, ROW_GAP = .253;
const KMIN = .03, FOV = .56, F = 1 / Math.tan(FOV / 2);
const THRESH = [0, .3, .42, .5, .565, .67, .77, .86];
const THING_SCALE = 1.18;

export const stepLon = s => s / STEPS * TAU;
export const rowLat = r => (r - (ROWS - 1) / 2) * ROW_GAP;
const wrap = a => a - TAU * Math.round(a / TAU);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const COMMON = `#version 300 es
precision highp float; precision highp int;
uniform float uK,uCenter,uDawn,uTime; uniform mat4 uVP; uniform vec3 uCam;
uniform vec3 cDawn,cDusk,cDay,cNight;
const float PI=3.14159265, TAU=6.2831853, SHEET=${SHEET}, GROUND=${GROUND};
float wrapA(float a){return a-TAU*floor(a/TAU+.5);}
void frame(float lr,float ph,out vec3 P,out vec3 E,out vec3 U,out vec3 N){
  float a=lr*uK,b=ph*uK,cb=cos(b),sb=sin(b),ca=cos(a),sa=sin(a);
  U=vec3(cb*sa,sb,cb*ca); E=vec3(ca,0.,-sa); N=vec3(-sb*sa,cb,-sb*ca);
  P=U/uK+vec3(0.,0.,1.-1./uK);
}
vec3 sunAt(float lon,float lat){float h=lon-uDawn+PI*.5;return vec3(-sin(h),cos(h)*cos(lat),-sin(lat)*cos(h));}
float nightAt(vec3 s){return 1.-smoothstep(-.1,.22,s.y);}
vec3 lightAt(vec3 n,vec3 s,float shade){
  float up=s.y, low=1.-smoothstep(.02,.62,up), dawnSide=smoothstep(.35,-.35,s.x);
  vec3 sun=mix(cDay,mix(cDusk,cDawn*1.12,dawnSide),low*.85);
  float dif=smoothstep(-.02,.2,up)*(.46+.54*max(dot(n,s)*.8+.2,0.));
  vec3 amb=mix(cNight*(.62+.2*n.y),cDay*.36,smoothstep(-.12,.35,up));
  return amb+sun*dif*.8*shade;
}`;

const BG_V = `#version 300 es
in vec2 p; out vec2 q; void main(){q=p;gl_Position=vec4(p,1.,1.);}`;
const BG_F = `#version 300 es
precision highp float; in vec2 q; out vec4 o;
uniform vec2 uRes,uMid; uniform float uRad,uK,uPulse,uTime,uSunAng,uSunVis; uniform vec3 cIn,cOut,cDawn; uniform vec4 uSun;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
void main(){
  vec2 px=(q*.5+.5)*uRes, d=(px-uMid)/uRad; float r=length(d), a=atan(d.y,d.x);
  vec3 c=cIn; float aa=2./uRad;
  // sheets of paper with ever larger holes, nearest sheet last
  for(int i=0;i<5;i++){
    float f=float(i), hole=1.24+f*.36+f*f*.07+uPulse*.035*(1.+f*.5);
    hole*=1.+.022*sin(a*(5.+f)+f*2.1+uTime*.05*(f-2.))+.014*sin(a*(9.-f)+f*4.);
    vec2 sd=d-vec2(-.02,.035)*(1.+f*.3);
    float hs=hole*(1.+.0*f), sh=smoothstep(hs-.16,hs+.02,length(sd));
    c*=1.-.3*sh*step(r,hole+aa);
    vec3 sheet=mix(cIn,cOut,(f+1.)/5.);
    float in1=smoothstep(hole-aa,hole+aa,r), rim=in1*(1.-smoothstep(hole,hole+aa*2.+.006,r));
    // the side of each sheet that faces the sun catches its colour
    float face=max(0.,cos(a-uSunAng))*uSunVis;
    sheet+=cDawn*.1*face*(1.-f*.16); sheet+=rim*.09;
    c=mix(c,sheet,in1);
    // pinholes
    vec2 g=d*(7.-f*.6)+f*17.; vec2 id=floor(g); float h=hash(id+f*3.);
    if(h>.9){vec2 cc=vec2(hash(id+1.3),hash(id+7.7))*.7+.15;
      c=mix(c,mix(vec3(1.,.95,.84),cIn,.25),in1*step(hole+.09,r)*smoothstep(.035+aa*8.,.035,length(fract(g)-cc)*(1.+f*.1))*.8);}
  }
  // sun disc, only seen when it is behind or beside the planet
  float sr=length(px-uSun.xy)/uRad;
  float disc=smoothstep(.2+aa,.2-aa,sr);
  c+=cDawn*uSun.z*(.42*exp(-sr*2.6)+.35*exp(-sr*7.));
  c=mix(c,mix(cDawn,vec3(1.,.97,.86),.72),disc*uSun.z);
  // haze hugging the planet
  float edge=max(r-1.,0.);
  c+=mix(cIn,cDawn,.35+.65*max(0.,cos(a-uSunAng))*uSunVis)*exp(-edge*11.)*.34*uK*uK;
  c+=(hash(px)-.5)*.014;
  o=vec4(c,1.);
}`;

const PLANET_V = COMMON + `
in vec2 g; out vec2 vL; out vec3 vP,vE,vU,vN;
uniform float uSnap;
void main(){
  float lon=g.x+uSnap; vec3 E,U,N,P; frame(lon-uCenter,g.y,P,E,U,N);
  vL=vec2(lon,g.y); vP=P; vE=E; vU=U; vN=N; gl_Position=uVP*vec4(P,1.);
  // depth of the sea floor, so things standing on lower sheets are not hidden
  vec4 b=uVP*vec4(P-U*(7.*SHEET+.004),1.); gl_Position.z=b.z/b.w*gl_Position.w;
}`;
const PLANET_F = COMMON + `
in vec2 vL; in vec3 vP,vE,vU,vN; out vec4 o;
uniform sampler2D uH; uniform vec3 uSheet[8]; uniform float uT[8]; uniform vec4 uCur; uniform vec3 uCurCol; uniform float uGrid;
float H(vec2 p){return textureLod(uH,vec2(p.x/TAU,p.y/PI+.5),0.).r;}
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
void main(){
  vec3 V=normalize(uCam-vP), v=vec3(dot(V,normalize(vE)),dot(V,normalize(vU)),dot(V,normalize(vN)));
  float cl=max(cos(vL.y*uK),.12); vec2 slope=v.xz/max(v.y,.22)*vec2(1./cl,1.);
  vec3 col=vec3(0.); float left=1., lev=0.; vec2 hit=vL; bool got=false;
  // look down through the stack of sheets from the top (no early exit: fwidth
  // is undefined on some phone GPUs when neighbouring pixels take different paths)
  for(int i=7;i>=0;i--){
    vec2 p=vL-slope*float(7-i)*SHEET; float cov=1., rim=0.;
    if(i>0){ float h=H(p), w=max(fwidth(h),1e-5); cov=clamp((h-uT[i])/w+.5,0.,1.); rim=1.-smoothstep(0.,w*2.2,h-uT[i]); }
    vec3 c=uSheet[i]*(1.+rim*.13);
    col+=left*cov*c; left*=1.-cov;
    if(!got&&left<.5){got=true;hit=p;lev=float(i);}
  }
  vec3 s=sunAt(hit.x,hit.y);
  float shade=1.; vec2 sd=s.xz/max(s.y,.16)*vec2(1./max(cos(hit.y),.12),1.)*SHEET;
  for(int j=1;j<=3;j++){ int q=int(lev)+j; if(q>7)break;
    shade=min(shade,1.-smoothstep(uT[q]-.004,uT[q]+.012,H(hit+sd*float(j)))); }
  shade=mix(1.,shade,.62*smoothstep(-.02,.1,s.y));
  vec3 L=lightAt(vec3(0.,1.,0.),s,shade);
  col*=1.+(hash(floor(hit*vec2(420.,420.)))-.5)*.035;
  // planting grid
  float sx=hit.x/TAU*${STEPS}., rx=hit.y/${ROW_GAP}+${(ROWS - 1) / 2};
  float si=floor(sx+.5), ri=floor(rx+.5);
  vec2 dd=vec2((sx-si)*TAU/${STEPS}.*max(cos(hit.y*uK),.12),(rx-ri)*${ROW_GAP});
  float sm=mod(si,float(${STEPS})), big=mod(sm,4.)<.5?1.:0., px=length(fwidth(vL)*vec2(cl,1.));
  float rad=mix(.0075,.0135,big);
  if(ri>-.5&&ri<${ROWS}.-.5){
    float dot_=smoothstep(rad+px*.6,rad-px*.6,length(dd));
    col=mix(col,vec3(1.),dot_*uGrid*mix(.34,.72,big));
  }
  if(abs(hit.y)<${(ROW_GAP * ROWS / 2).toFixed(3)}&&(sm<.5||sm==16.)){
    float ln=smoothstep(.0028+px*.5,.0028-px*.5,abs(dd.x))*step(.5,fract(hit.y*18.));
    col=mix(col,vec3(1.),ln*uGrid*(sm<.5?.75:.35));
  }
  col*=L;
  // the sunrise line
  float d=wrapA(vL.x-uDawn)*max(cos(vL.y),.25);
  float ahead=d>0.?exp(-d*5.5):exp(d*3.2);
  col+=cDawn*(ahead*.3+exp(-d*d*900.)*.35);
  float line=exp(-abs(d)*150.);
  col=mix(col,vec3(1.,.96,.84),line*.85);
  // cursor
  if(uCur.w>0.){ vec2 q=vec2(wrapA(hit.x-uCur.x)*max(cos(hit.y*uK),.12),hit.y-uCur.y); float r=length(q);
    float ring=smoothstep(px*.8,-px*.8,abs(r-.082)-.0055);
    col=mix(col,mix(uCurCol,vec3(1.),.25),ring*uCur.w); col+=uCurCol*.16*uCur.w*smoothstep(.082,.06,r); }
  col=mix(col,cDawn,.0)+mix(cNight*.5,cDay*.35,smoothstep(-.1,.3,s.y))*pow(1.-max(v.y,0.),3.)*.55*uK;
  o=vec4(col,1.);
}`;

const THING_V = COMMON + `
in vec3 p,n,c; in float gl; in vec4 i0,i1; // lon lat level scale | hit born die hop
uniform float uLean,uRaw; out vec3 vC; out float vHit;
void main(){
  float lr=wrapA(i0.x-uCenter); vec3 P,E,U,N; frame(lr,i0.y,P,E,U,N);
  float age=uTime-i1.x, bounce=age<1.2?exp(-age*5.5)*cos(age*21.):0.;
  float born=uTime-i1.y, grow=born<.7?1.-exp(-born*9.)*cos(born*17.):1.;
  float die=i1.z>0.?max(0.,1.-(uTime-i1.z)*6.):1.;
  float s=i0.w*max(grow,0.)*die, hop=age<.42?sin(age/.42*PI)*i1.w:0.;
  vec3 q=p*s*vec3(1.-.17*bounce,1.+.34*bounce,1.-.17*bounce); q.y+=hop;
  // lean toward the top of the view so things read from above, like a pop-up book
  vec3 V=normalize(uCam-P); float face=max(dot(U,V),0.);
  vec3 up=normalize(U+N*uLean*face);
  P+=U*(GROUND-1.+i0.z*SHEET+.001)+E*q.x-N*q.z+up*q.y;
  gl_Position=uVP*vec4(P,1.);
  vec3 sn=sunAt(i0.x,i0.y), nn=normalize(vec3(n.x,n.y,-n.z));
  if(uRaw>.5)sn=normalize(vec3(-.55,.75,-.45));
  float flash=age<.5?exp(-age*9.):0.; vHit=flash;
  vec3 L=lightAt(nn,sn,1.); float ni=uRaw>.5?.15:nightAt(sn);
  L=mix(L,vec3(dot(L,vec3(.3,.5,.2)))*vec3(1.05,1.02,1.2)+.17,.55*ni);
  L*=.86+.14*smoothstep(0.,.05,p.y);
  vC=c*L*1.04; vC=mix(vC,c*1.12,gl*max(ni,flash)); vC+=c*flash*.45;
}`;
const THING_F = `#version 300 es
precision mediump float; in vec3 vC; in float vHit; out vec4 o; void main(){o=vec4(vC,1.);}`;

// flat patches that hug the ground: islets, shadows and sound rings
const DECAL_V = COMMON + `
in vec2 g; in vec4 i0,i1,i2; // lon lat level type | dirx diry len rad | rgb a
out vec2 q; flat out vec4 vI,vC; flat out float vT; out vec3 vL;
void main(){
  vec2 d=i1.xy, side=vec2(-d.y,d.x); vec2 off;
  float r=i1.w; 
  float along=g.x*(r+i1.z*.5)+i1.z*.5, across=g.y*r; off=d*along+side*across; q=vec2(along,across);
  float lat=i0.y+off.y, lr=wrapA(i0.x-uCenter)+off.x/max(cos(i0.y*uK),.2);
  vec3 P,E,U,N; frame(lr,lat,P,E,U,N); P+=U*(GROUND-1.+i0.z*SHEET+i1.w*.0+.0025+.0008*i0.w);
  gl_Position=uVP*vec4(P,1.); vI=i1; vC=i2; vT=i0.w; vL=lightAt(vec3(0.,1.,0.),sunAt(i0.x,lat),1.);
}`;
const DECAL_F = `#version 300 es
precision highp float; in vec2 q; flat in vec4 vI,vC; flat in float vT; in vec3 vL; out vec4 o;
void main(){
  float r=vI.w, l=length(q), w=fwidth(l);
  if(vT<.5){ // paper islet
    float a=atan(q.y,q.x), e=r*(.88+.07*sin(a*3.+vC.x*9.)+.04*sin(a*5.+2.));
    float m=smoothstep(e+w,e-w,l), rim=smoothstep(e-w*3.5,e-w,l);
    o=vec4(vC.rgb*vL*(1.+rim*.12),1.)*m*vC.a;
  } else if(vT<1.5){ // shadow
    float x=clamp(q.x,0.,vI.z), t=vI.z>0.?x/vI.z:0., rr=r*(1.-.45*t);
    l=length(q-vec2(x,0.)); o=vec4(0.,0.,0.,smoothstep(rr,rr*.55,l)*vC.a*(1.-.55*t));
  } else { // ring
    float e=r*.93, m=smoothstep(w,-w,abs(l-e+r*.045)-r*.045*vC.a);
    o=vec4(vC.rgb,1.)*m*min(1.,vC.a*1.6);
  }
}`;

const DOT_V = COMMON + `
in vec4 i0,i1,i2; // lon lat level size | offset xyz, solid | rgb a
uniform float uPx,uLean; out vec4 vC; flat out float vS;
void main(){
  vec3 P,E,U,N; frame(wrapA(i0.x-uCenter),i0.y,P,E,U,N);
  vec3 V=normalize(uCam-P); float f=max(dot(U,V),0.); vec3 up=normalize(U+N*uLean*f);
  P+=U*(GROUND-1.+i0.z*SHEET)+E*i1.x-N*i1.z+up*i1.y; if(i1.w<.5)P+=V*.05;
  gl_Position=uVP*vec4(P,1.); gl_PointSize=max(1.5,i0.w*uPx/gl_Position.w); vC=i2; vS=i1.w;
}`;
const DOT_F = `#version 300 es
precision mediump float; in vec4 vC; flat in float vS; out vec4 o;
void main(){ float r=length(gl_PointCoord-.5)*2.;
  if(vS>.5){float m=smoothstep(1.,.86,r)*vC.a;o=vec4(vC.rgb*m,m);}
  else{float m=pow(max(0.,1.-r),2.2)*vC.a;o=vec4(vC.rgb*m,0.);} }`;

/* ---------- land ---------- */
export function makeLand(seed, W = 1024, HH = 512) {
  const perm = new Uint8Array(512); let s = seed * 7919 + 13 >>> 0;
  const rnd = () => (s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 >>> 0, (s ^ s >>> 13) >>> 0) / 4294967296;
  const t = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = rnd() * (i + 1) | 0; [t[i], t[j]] = [t[j], t[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = t[i & 255];
  const val = new Float32Array(256).map(() => rnd());
  const fade = x => x * x * x * (x * (x * 6 - 15) + 10), mix = (a, b, f) => a + (b - a) * f;
  const noise = (x, y, z) => {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), u = fade(x - X), v = fade(y - Y), w = fade(z - Z);
    const at = (i, j, k) => val[perm[perm[perm[X + i & 255] + (Y + j & 255)] + (Z + k & 255)]];
    return mix(mix(mix(at(0, 0, 0), at(1, 0, 0), u), mix(at(0, 1, 0), at(1, 1, 0), u), v),
      mix(mix(at(0, 0, 1), at(1, 0, 1), u), mix(at(0, 1, 1), at(1, 1, 1), u), v), w);
  };
  const out = new Float32Array(W * HH);
  for (let j = 0; j < HH; j++) {
    const lat = ((j + .5) / HH - .5) * Math.PI, y = Math.sin(lat), c = Math.cos(lat);
    for (let i = 0; i < W; i++) {
      const lon = (i + .5) / W * TAU, x = c * Math.cos(lon), z = c * Math.sin(lon);
      let a = .5, f = 1.7, v = 0;
      const wob = noise(x * 2.3 + 40, y * 2.3, z * 2.3) * .7;
      for (let o = 0; o < 4; o++) { v += a * noise(x * f + 9 + wob, y * f + 5 + wob, z * f + 7); a *= .46; f *= 2.05; }
      out[j * W + i] = v;
    }
  }
  // stretch so that every seed has the same share of sea and land
  const sorted = Float32Array.from({ length: 4096 }, (_, i) => {
    const j = Math.acos(1 - 2 * (i + .5) / 4096) / Math.PI * HH | 0; return out[j * W + (i * 197 % W)];
  }).sort();
  const lo = sorted[60], hi = sorted[4040];
  for (let j = 0; j < HH; j++) {
    const lat = Math.abs(((j + .5) / HH - .5) * Math.PI), cap = clamp((lat - 1.16) / .22, 0, 1);
    for (let i = 0; i < W; i++) { const k = j * W + i, v = clamp((out[k] - lo) / (hi - lo), 0, 1); out[k] = v + (.98 - v) * cap * cap * (3 - 2 * cap); }
  }
  return { data: out, W, H: HH };
}

/* ---------- renderer ---------- */
export class Scene {
  k = 1; center = 0; lat = .3; zoom = 1; dawn = 0; pulse = 0; grid = 1; cursor = null;
  things = new Map(); dying = []; rings = []; bits = []; insets = { top: 0, bottom: 0, left: 0, right: 0 };

  constructor(canvas) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('webgl2');
    this.setup();
  }

  setup() {
    const gl = this.gl;
    this.pBg = this.program(BG_V, BG_F); this.pPlanet = this.program(PLANET_V, PLANET_F);
    this.pThing = this.program(THING_V, THING_F); this.pDecal = this.program(DECAL_V, DECAL_F); this.pDot = this.program(DOT_V, DOT_F);

    this.bg = this.mesh(this.pBg, new Float32Array([-1, -1, 3, -1, -1, 3]), [['p', 2]]);
    // the grid slides under the view in whole columns, so the land never shimmers
    const NX = 128, NY = 72, g = [], at = (i, j) => [(i / NX - .5) * TAU, (j / NY - .5) * Math.PI];
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1); g.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
    this.snap = TAU / NX;
    this.globe = this.mesh(this.pPlanet, new Float32Array(g), [['g', 2]]);

    this.models = buildThings(KINDS).map(v => this.mesh(this.pThing, v, [['p', 3], ['n', 3], ['c', 3], ['gl', 1]], [['i0', 4], ['i1', 4]], 260));
    const q = [], M = 6;
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const f = (a, b) => [a / M * 2 - 1, b / M * 2 - 1]; q.push(...f(i, j), ...f(i + 1, j), ...f(i + 1, j + 1), ...f(i, j), ...f(i + 1, j + 1), ...f(i, j + 1));
    }
    this.decals = this.mesh(this.pDecal, new Float32Array(q), [['g', 2]], [['i0', 4], ['i1', 4], ['i2', 4]], 900);
    this.dots = this.mesh(this.pDot, null, [], [['i0', 4], ['i1', 4], ['i2', 4]], 1200, true);
    this.tex = gl.createTexture();
  }

  program(vs, fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name.replace('[0]', '')] = gl.getUniformLocation(p, name); }
    return { p, u };
  }

  mesh(prog, data, attrs, inst = [], max = 0, points = false) {
    const gl = this.gl, vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const bind = (list, div) => {
      const stride = list.reduce((a, b) => a + b[1], 0); let off = 0;
      for (const [name, size] of list) {
        const loc = gl.getAttribLocation(prog.p, name);
        if (loc >= 0) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride * 4, off * 4); gl.vertexAttribDivisor(loc, div); }
        off += size;
      }
      return stride;
    };
    const m = { vao, count: 0, n: 0 };
    if (data) {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      m.count = data.length / bind(attrs, 0);
    }
    if (inst.length) {
      m.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, m.buf);
      m.stride = bind(inst, points ? 0 : 1); m.arr = new Float32Array(max * m.stride); m.max = max;
      gl.bufferData(gl.ARRAY_BUFFER, m.arr.byteLength, gl.DYNAMIC_DRAW);
    }
    gl.bindVertexArray(null);
    return m;
  }
  add(m, ...v) { if (m.n < m.max) { m.arr.set(v, m.n * m.stride); m.n++; } }
  drawInst(m, mode) {
    if (!m.n) return;
    const gl = this.gl; gl.bindVertexArray(m.vao); gl.bindBuffer(gl.ARRAY_BUFFER, m.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.arr, 0, m.n * m.stride);
    if (mode === gl.POINTS) gl.drawArrays(mode, 0, m.n); else gl.drawArraysInstanced(mode, 0, m.count, m.n);
  }

  setWorld(i) {
    const w = WORLDS[i], h = hexRgb;
    this.pal = { in: h(w.sky[0]), out: h(w.sky[1]), dawn: h(w.dawn), dusk: h(w.dusk), day: h(w.day), night: h(w.night), sheets: w.sheets.flatMap(h), sand: h(w.sheets[3]), pond: h(w.sheets[2]) };
  }
  setLand(seed) {
    if (this.seed === seed) return;
    this.seed = seed; this.land = makeLand(seed); this.uploadLand();
  }
  uploadLand() {
    const gl = this.gl, { data, W, H } = this.land;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, W, H, 0, gl.RED, gl.FLOAT, data);
    for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
  }
  levelAt(lon, lat) {
    const { data, W, H } = this.land, i = Math.floor((lon / TAU % 1 + 1) % 1 * W), j = clamp((lat / Math.PI + .5) * H | 0, 0, H - 1);
    const h = data[j * W + i]; let l = 0; while (l < 7 && h > THRESH[l + 1]) l++;
    return l;
  }

  /* ---------- planted things ---------- */
  // Bring the drawn things in line with the planet's cells.
  sync(cells, now, stagger = false) {
    for (const [c, t] of this.things) if (cells.get(c) !== t.kind) { t.die = now; this.dying.push(t); this.things.delete(c); }
    for (const [c, kind] of cells) {
      let t = this.things.get(c);
      const step = c / ROWS | 0, row = c % ROWS, lon = stepLon(step), lat = rowLat(row);
      if (!t) this.things.set(c, t = { c, kind, lon, lat, hit: -9, born: now + (stagger ? step * .018 : 0), die: 0 });
      const lev = this.levelAt(lon, lat), id = KINDS[kind].id;
      t.base = null;
      if (id === 'whale' ? lev > 2 : lev < 3 && id !== 'cloud') { t.base = id === 'whale' ? this.pal.pond : this.pal.sand; }
      t.level = t.base && id !== 'whale' ? Math.max(lev, 2) + .7 : lev;
    }
  }
  hit(c, now, calm) {
    const t = this.things.get(c); if (!t) return;
    t.hit = now;
    const k = KINDS[t.kind], fx = FX[k.id], p = fx.puff;
    this.rings.push({ t, at: now, col: hexRgb(k.color) });
    if (k.id === 'volcano') this.pulse = 1;
    if (calm) return;
    for (let i = 0; i < p.n && this.bits.length < 700; i++) {
      const a = Math.random() * TAU, o = p.out * (.4 + Math.random() * .8);
      this.bits.push({ t, at: now, x: (p.x || 0) * THING_SCALE, y: p.y * THING_SCALE, vx: Math.cos(a) * o, vz: Math.sin(a) * o, vy: p.up * (.7 + Math.random() * .6),
        g: p.grav, s: p.size * (.7 + Math.random() * .7), life: p.life * (.7 + Math.random() * .5), col: hexRgb(p.cols[Math.random() * p.cols.length | 0]) });
    }
  }

  /* ---------- camera ---------- */
  frame(lr, ph, k = this.k) {
    const a = lr * k, b = ph * k, cb = Math.cos(b), sb = Math.sin(b), ca = Math.cos(a), sa = Math.sin(a);
    const U = [cb * sa, sb, cb * ca];
    return { U, E: [ca, 0, -sa], N: [-sb * sa, cb, -sb * ca], P: [U[0] / k, U[1] / k, U[2] / k + 1 - 1 / k] };
  }
  resize(dpr) {
    const c = this.canvas, w = Math.max(1, Math.round(c.clientWidth * dpr)), h = Math.max(1, Math.round(c.clientHeight * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    this.dpr = dpr;
  }
  // how much of the map fits, and how far the view may pan
  layout() {
    const { canvas: c, insets: s } = this, W = c.clientWidth, H = c.clientHeight;
    const w = Math.max(60, W - s.left - s.right), h = Math.max(60, H - s.top - s.bottom);
    const rpx = Math.min(w * .465, h * .43);
    // show the whole map when its columns stay easy to hit, otherwise fill the height and scroll
    const whole = Math.min(w / (TAU * 1.01), h / 2.1), ppu = whole > 170 ? whole : h / 2.32;
    return { W, H, w, h, rpx, ppu, mx: s.left + w / 2, my: s.top + h / 2 };
  }
  camera() {
    const L = this.layout(), e = this.k <= KMIN ? 0 : (this.k - KMIN) / (1 - KMIN);
    const r = L.rpx * this.zoom, dGlobe = Math.hypot(1, L.H / 2 * F / r) - 1, dMap = L.H / 2 * F / (L.ppu * this.zoom);
    const d = Math.exp(Math.log(dMap) * (1 - e) + Math.log(dGlobe) * e);
    // in map view the vertical pan stops where the rows end
    const room = Math.max(0, 1.12 - L.h / 2 / (L.ppu * this.zoom)), latMap = clamp(this.lat, -room, room);
    const f = this.frame(0, latMap * (1 - e) + this.lat * e), eye = f.P.map((x, i) => x + f.U[i] * d);
    const ox = (L.mx / L.W) * 2 - 1, oy = 1 - (L.my / L.H) * 2, asp = L.W / L.H;
    const n = Math.max(.02, d * .25), far = d + 14;
    const R = f.E, Up = f.N, B = f.U, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const v = [R[0], Up[0], B[0], 0, R[1], Up[1], B[1], 0, R[2], Up[2], B[2], 0, -dot(R, eye), -dot(Up, eye), -dot(B, eye), 1];
    const p = [F / asp, 0, 0, 0, 0, F, 0, 0, -ox, -oy, -(far + n) / (far - n), -1, 0, 0, -2 * far * n / (far - n), 0];
    const vp = new Float32Array(16);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let q = 0; q < 4; q++) s += p[q * 4 + j] * v[i * 4 + q]; vp[i * 4 + j] = s; }
    return this.cam = { eye, R, Up, B, d, ox, oy, asp, vp, L, e, rpx: r };
  }
  project(P) {
    const m = this.cam.vp, q = i => m[i] * P[0] + m[4 + i] * P[1] + m[8 + i] * P[2] + m[12 + i], w = q(3);
    return { x: (q(0) / w * .5 + .5) * this.cam.L.W, y: (.5 - q(1) / w * .5) * this.cam.L.H, w };
  }
  // screen point -> { lon, lat } on the ground, or null for sky
  pick(x, y) {
    const { eye, R, Up, B, ox, oy, asp, L } = this.cam, k = this.k;
    const a = ((x / L.W * 2 - 1) - ox) * asp / F, b = ((1 - y / L.H * 2) - oy) / F;
    let D = [0, 1, 2].map(i => R[i] * a + Up[i] * b - B[i]); const l = Math.hypot(...D); D = D.map(q => q / l);
    const rad = 1 / k - 4 * SHEET, o = [eye[0], eye[1], eye[2] - (1 - 1 / k)];
    const bq = o[0] * D[0] + o[1] * D[1] + o[2] * D[2], disc = bq * bq - (o[0] ** 2 + o[1] ** 2 + o[2] ** 2 - rad * rad);
    if (disc < 0) return null;
    const t = -bq - Math.sqrt(disc); if (t < 0) return null;
    const h = o.map((q, i) => (q + D[i] * t) / rad), lr = Math.atan2(h[0], h[2]) / k, lat = Math.asin(clamp(h[1], -1, 1)) / k;
    if (Math.abs(lr) > Math.PI || Math.abs(lat) > Math.PI / 2) return null;
    return { lon: lr + this.center, lat };
  }
  // the planted thing whose body is under the pointer
  pickThing(x, y, slop) {
    let best = null, bd = 1e9;
    for (const t of this.things.values()) {
      const f = this.frame(wrap(t.lon - this.center), t.lat), V = this.cam.eye.map((q, i) => q - f.P[i]), l = Math.hypot(...V);
      const face = (f.U[0] * V[0] + f.U[1] * V[1] + f.U[2] * V[2]) / l; if (face < .12) continue;
      const fx = FX[KINDS[t.kind].id], m = fx.h * .5 * THING_SCALE, up = f.U.map((q, i) => q + f.N[i] * 1.15 * face), ul = Math.hypot(...up);
      const s = this.project(f.P.map((q, i) => q + f.U[i] * (GROUND - 1 + t.level * SHEET) + up[i] / ul * m));
      const d = Math.hypot(s.x - x, s.y - y), r = .062 * THING_SCALE * F * this.cam.L.H / 2 / s.w + slop;
      if (d < r && d < bd) { bd = d; best = t; }
    }
    return best;
  }
  pxPerRadian() { return this.cam.e > .5 ? this.cam.rpx * 1.12 : this.cam.L.ppu * this.zoom; }

  common(pr) {
    const gl = this.gl, u = pr.u, c = this.pal; gl.useProgram(pr.p);
    gl.uniform1f(u.uK, this.k); gl.uniform1f(u.uCenter, this.center); gl.uniform1f(u.uDawn, this.dawn); gl.uniform1f(u.uTime, this.time);
    gl.uniformMatrix4fv(u.uVP, false, this.cam.vp); gl.uniform3fv(u.uCam, this.cam.eye);
    gl.uniform3fv(u.cDawn, c.dawn); gl.uniform3fv(u.cDusk, c.dusk); gl.uniform3fv(u.cDay, c.day); gl.uniform3fv(u.cNight, c.night);
    return u;
  }

  draw(now, dt) {
    const gl = this.gl, c = this.pal; if (gl.isContextLost()) return;
    this.time = now; this.pulse *= Math.exp(-dt * 7);
    const cam = this.camera(), L = cam.L, dpr = this.dpr;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);

    // sky
    let u = this.pBg.u; gl.useProgram(this.pBg.p);
    const sl = this.dawn - Math.PI / 2 - this.center, S = [Math.sin(sl), 0, Math.cos(sl)], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const sx = dot(S, cam.R), sy = dot(S, cam.Up), sz = dot(S, cam.B), side = Math.hypot(sx, sy);
    const reach = 1.55 * cam.rpx, vis = clamp(.35 - sz * 1.6, 0, 1) * cam.e;
    gl.uniform2f(u.uRes, this.canvas.width, this.canvas.height); gl.uniform2f(u.uMid, L.mx * dpr, (L.H - L.my) * dpr);
    gl.uniform1f(u.uRad, cam.rpx * dpr * (1 + (1 - cam.e) * 1.6)); gl.uniform1f(u.uK, cam.e); gl.uniform1f(u.uPulse, this.pulse); gl.uniform1f(u.uTime, now % 1000);
    gl.uniform1f(u.uSunAng, Math.atan2(sy, sx)); gl.uniform1f(u.uSunVis, side * cam.e);
    gl.uniform3fv(u.cIn, c.in); gl.uniform3fv(u.cOut, c.out); gl.uniform3fv(u.cDawn, c.dawn);
    gl.uniform4f(u.uSun, (L.mx + sx * reach) * dpr, (L.H - L.my + sy * reach) * dpr, vis, 0);
    gl.bindVertexArray(this.bg.vao); gl.drawArrays(gl.TRIANGLES, 0, 3);

    // ground
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW);
    u = this.common(this.pPlanet);
    gl.uniform1f(u.uSnap, Math.round(this.center / this.snap) * this.snap);
    gl.uniform3fv(u.uSheet, c.sheets); gl.uniform1fv(u.uT, THRESH); gl.uniform1f(u.uGrid, this.grid);
    const cu = this.cursor; gl.uniform4f(u.uCur, cu ? cu.lon : 0, cu ? cu.lat : 0, 0, cu ? 1 : 0); gl.uniform3fv(u.uCurCol, cu ? cu.col : [1, 1, 1]);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.uniform1i(u.uH, 0);
    gl.bindVertexArray(this.globe.vao); gl.drawArrays(gl.TRIANGLES, 0, this.globe.count);

    // gather what sits on the ground
    const D = this.decals, G = this.dots; D.n = G.n = 0; for (const m of this.models) m.n = 0;
    this.dying = this.dying.filter(t => now - t.die < .2);
    const all = [...this.things.values(), ...this.dying];
    const shown = t => t.born > now ? 0 : Math.min(1, (now - t.born) * 6) * (t.die ? Math.max(0, 1 - (now - t.die) * 6) : 1);
    for (const t of all) if (t.base) { const a = shown(t), whale = KINDS[t.kind].id === 'whale'; if (a) this.add(D, t.lon, t.lat, t.level, 0, 1, 0, 0, (whale ? .13 : .112) * a, ...t.base, 1); }
    for (const t of all) {
      const fx = FX[KINDS[t.kind].id], a = shown(t); if (!a) continue;
      const h = t.lon - this.dawn + Math.PI / 2, up = Math.cos(h) * Math.cos(t.lat), ex = Math.sin(h), ny = Math.sin(t.lat) * Math.cos(h), l = Math.hypot(ex, ny) || 1;
      const day = clamp((up + .02) * 7, 0, 1), len = Math.min(.26, fx.h * l / Math.max(up, .08)) * day;
      this.add(D, t.lon, t.lat, t.level + .15, 1, ex / l, ny / l, len, fx.r * THING_SCALE * 1.12, 0, 0, 0, (.16 + .24 * day) * a);
      this.add(this.models[t.kind], t.lon, t.lat, t.level, THING_SCALE, t.hit, t.born, t.die, fx.hop);
      if (fx.glow) {
        const [col, y, amt, size] = fx.glow, night = 1 - clamp((up + .1) / .32, 0, 1), flash = Math.exp(-Math.max(0, now - t.hit) * 4);
        const s = amt * a * (night * .55 + flash * .6); if (s > .02) this.add(G, t.lon, t.lat, t.level, size * 2.4, 0, y * THING_SCALE, .02, 0, ...hexRgb(col), s * .75);
      }
    }
    this.rings = this.rings.filter(r => now - r.at < .7);
    for (const r of this.rings) { const q = (now - r.at) / .7, e = 1 - (1 - q) ** 3; this.add(D, r.t.lon, r.t.lat, r.t.level + .4, 2, 1, 0, 0, .06 + .16 * e, ...r.col, 1 - q); }
    this.bits = this.bits.filter(b => now - b.at < b.life);
    for (const b of this.bits) {
      const q = now - b.at, f = 1 - q / b.life;
      this.add(G, b.t.lon, b.t.lat, b.t.level, b.s * 2 * Math.min(1, f * 2.5), b.x + b.vx * q, Math.max(.004, b.y + b.vy * q - b.g * q * q), b.vz * q, 1, ...b.col, 1);
    }

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.disable(gl.CULL_FACE);
    this.common(this.pDecal); this.drawInst(D, gl.TRIANGLES);
    gl.disable(gl.BLEND); gl.depthMask(true);
    u = this.common(this.pThing); gl.uniform1f(u.uLean, 1.15); gl.uniform1f(u.uRaw, 0);
    for (const m of this.models) this.drawInst(m, gl.TRIANGLES);
    gl.enable(gl.BLEND); gl.depthMask(false);
    u = this.common(this.pDot); gl.uniform1f(u.uLean, 1.15); gl.uniform1f(u.uPx, F * this.canvas.height / 2);
    this.drawInst(G, gl.POINTS);
    gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
  }

  // Small pictures of each thing for the buttons, drawn with the real models.
  thumbs(size) {
    const gl = this.gl, c = this.canvas, old = [c.width, c.height]; c.width = c.height = size;
    gl.viewport(0, 0, size, size); gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    // look at the front of the model from slightly above
    const half = .098, tilt = .42, cs = Math.cos(tilt), sn = Math.sin(tilt), mid = .075;
    // model axes in world space at lon 0, lat 0: x=(1,0,0) y=(0,0,1) z=(0,-1,0)
    const Up = [0, sn, cs], B = [0, -cs, sn], T = [0, 0, GROUND + mid], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], s = 1 / half;
    const vp = new Float32Array([s, 0, 0, 0, 0, Up[1] * s, -B[1], 0, 0, Up[2] * s, -B[2], 0, 0, -dot(Up, T) * s, dot(B, T), 1]);
    const save = [this.k, this.center, this.cam, this.time]; this.k = 1; this.center = 0; this.time = 100; this.cam = { vp, eye: [0, -3, 3] };
    const res = KINDS.map((k, i) => {
      gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const u = this.common(this.pThing); gl.uniform1f(u.uLean, 0); gl.uniform1f(u.uRaw, 1);
      const m = this.models[i]; m.n = 0; this.add(m, 0, 0, 0, 1, -9, -9, 0, 0); this.drawInst(m, gl.TRIANGLES);
      // read the depth-tested shape back with a transparent ground: black never occurs in the models
      const px = new Uint8Array(size * size * 4); gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const el = document.createElement('canvas'); el.width = el.height = size;
      const x = el.getContext('2d'), im = x.createImageData(size, size);
      for (let r = 0; r < size; r++) for (let q = 0; q < size; q++) {
        const a = ((size - 1 - r) * size + q) * 4, b = (r * size + q) * 4, v = Math.max(px[a], px[a + 1], px[a + 2]), al = clamp(v * 5, 0, 255);
        for (let n = 0; n < 3; n++) im.data[b + n] = al ? Math.min(255, px[a + n] * 255 / al) : 0;
        im.data[b + 3] = al;
      }
      x.putImageData(im, 0, 0); return el;
    });
    [this.k, this.center, this.cam, this.time] = save; [c.width, c.height] = old;
    return res;
  }
}
export { wrap, KMIN, ROW_GAP };
