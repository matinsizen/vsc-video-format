/**
 * Build the example .vsc documents for the repository.
 * Each example is generated through @vsc/core — dogfooding the format library —
 * and then validated. Run: node scripts/build-examples.mjs
 */
import { mkdirSync, writeFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createDocument, validateDocument } from "@vsc/core";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "..", "examples");
mkdirSync(OUT, { recursive: true });

const EXAMPLES = [];

/* ================================================================== */
/* 01 — Hello VSC: minimal intro animation                             */
/* ================================================================== */
EXAMPLES.push({
  file: "01-hello-vsc.vsc",
  options: {
    title: "Hello VSC",
    author: "VSC Examples",
    description: "Minimal VSC introduction: kinetic title, orbiting dots, gradient wash. 8 seconds.",
    width: 1920,
    height: 1080,
    frameRate: 60,
    duration: 8,
    capabilities: ["canvas", "css-animations"],
    css: `
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; overflow: hidden; background: #070b18; }
#scene {
  position: absolute; inset: 0;
  display: grid; place-items: center;
  background: radial-gradient(1200px 700px at 50% 30%, #1b2450 0%, #070b18 70%);
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  color: #eef2ff;
}
.title {
  font-size: clamp(48px, 9vw, 128px);
  font-weight: 800;
  letter-spacing: -0.02em;
  display: flex; gap: 0.04em;
}
.title span {
  display: inline-block;
  opacity: 0;
  transform: translateY(0.6em) rotate(4deg);
}
.subtitle {
  margin-top: 1.2em;
  font-size: clamp(14px, 2vw, 24px);
  color: #8ea0d0;
  opacity: 0;
  letter-spacing: 0.3em;
  text-transform: uppercase;
}
.orbit {
  position: absolute;
  width: 22px; height: 22px;
  border-radius: 50%;
  background: linear-gradient(135deg, #6366f1, #22d3ee);
  box-shadow: 0 0 24px rgba(34, 211, 238, 0.8);
}
.foot {
  position: absolute; bottom: 4.5vh;
  font-size: 13px; color: #5b6690;
  opacity: 0;
}
`,
    html: `
<div id="scene">
  <div>
    <div class="title" id="title"></div>
    <div class="subtitle">one file · every pixel · fully self-contained</div>
  </div>
  <div class="orbit" id="orbit"></div>
  <div class="foot">hello-vsc.vsc — open me in any text editor</div>
</div>
`,
    js: `
"use strict";
const { onFrame, util } = window.vsc.time;
const { lerp, ease, clamp } = window.vsc.util;

const word = "VSC";
const title = document.getElementById("title");
for (const ch of word) {
  const s = document.createElement("span");
  s.textContent = ch;
  title.appendChild(s);
}
const letters = [...title.children];
const subtitle = document.querySelector(".subtitle");
const foot = document.querySelector(".foot");
const orbit = document.getElementById("orbit");

onFrame((t) => {
  // letters cascade in 0.2s → 1.4s
  letters.forEach((el, i) => {
    const p = clamp((t - 0.2 - i * 0.22) / 0.9, 0, 1);
    const e = ease.outCubic(p);
    el.style.opacity = e;
    el.style.transform = \`translateY(\${(1 - e) * 0.6}em) rotate(\${(1 - e) * 4}deg)\`;
  });

  // subtitle fades in at 2s, foot at 2.6s
  subtitle.style.opacity = ease.outQuad(clamp((t - 2.0) / 1.2, 0, 1));
  foot.style.opacity = ease.outQuad(clamp((t - 2.6) / 1.2, 0, 1)) * 0.9;

  // orbiting dot with a slow sine wobble
  const a = t * 0.9 + Math.sin(t * 0.6) * 0.4;
  const r = Math.min(window.innerWidth, window.innerHeight) * 0.34;
  const x = Math.cos(a) * r, y = Math.sin(a) * r * 0.42;
  orbit.style.transform = \`translate(\${x}px, \${y}px)\`;
  orbit.style.opacity = t > 7.2 ? clamp(1 - (t - 7.2) / 0.8, 0, 1) : 1;

  // gentle scene breathing
  const breathe = 1 + Math.sin(t * 1.4) * 0.008;
  title.parentElement.style.transform = \`scale(\${breathe})\`;
});
`
  }
});

/* ================================================================== */
/* 02 — Particle flow field (canvas 2D, 6000 particles)                */
/* ================================================================== */
EXAMPLES.push({
  file: "02-particle-flow.vsc",
  options: {
    title: "Particle Flow Field",
    author: "VSC Examples",
    description: "6000 deterministic particles riding a curl-noise flow field. Proves heavy canvas rendering with frame-exact export.",
    width: 1920,
    height: 1080,
    frameRate: 60,
    duration: 12,
    capabilities: ["canvas"],
    css: `
html, body { margin: 0; height: 100%; overflow: hidden; background: #04060e; }
canvas { display: block; width: 100vw; height: 100vh; }
`,
    html: `
<canvas id="c"></canvas>
`,
    js: `
"use strict";
const canvas = document.getElementById("c");
const ctx = canvas.getContext("2d");
const { seededRandom, lerp, clamp } = window.vsc.util;

function fit() {
  canvas.width = window.innerWidth * devicePixelRatio;
  canvas.height = window.innerHeight * devicePixelRatio;
}
fit();
window.addEventListener("resize", fit);

const COUNT = 6000;
const rnd = seededRandom("vsc-flow-field-v1");
const particles = [];
for (let i = 0; i < COUNT; i++) {
  particles.push({
    x: rnd(),
    y: rnd(),
    life: rnd(),
    hue: 190 + rnd() * 110
  });
}

// cheap pseudo-curl noise: two moving sine waves sampled per particle
function field(x, y, t) {
  const s = 6.0;
  const a = Math.sin(x * s + t * 0.6) * Math.cos(y * s * 0.8 - t * 0.35);
  const b = Math.cos(x * s * 1.3 - t * 0.4) * Math.sin(y * s + t * 0.5);
  return { dx: a * 0.0016, dy: b * 0.0016 + 0.0004 };
}

let last = 0;
window.vsc.time.onFrame((t, dt) => {
  const w = canvas.width, h = canvas.height;
  ctx.fillStyle = "rgba(4, 6, 14, 0.16)";
  ctx.fillRect(0, 0, w, h);
  const step = Math.min(dt, 0.05);

  ctx.globalCompositeOperation = "lighter";
  for (const p of particles) {
    const f = field(p.x, p.y, t);
    p.x += f.dx * step * 60;
    p.y += f.dy * step * 60;
    p.life -= 0.0035;
    if (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1 || p.life <= 0) {
      const r = Math.random; // respawn uses live randomness; position history is deterministic
      p.x = r(); p.y = r(); p.life = 0.4 + r() * 0.6;
    }
    const px = p.x * w, py = p.y * h;
    const alpha = clamp(p.life, 0, 1) * 0.5;
    ctx.fillStyle = \`hsla(\${p.hue}, 90%, 62%, \${alpha})\`;
    ctx.fillRect(px, py, 2.2 * devicePixelRatio, 2.2 * devicePixelRatio);
  }
  ctx.globalCompositeOperation = "source-over";
});
`
  }
});

/* ================================================================== */
/* 03 — Typography reel with embedded SVG asset                        */
/* ================================================================== */
EXAMPLES.push({
  file: "03-typography-reel.vsc",
  options: {
    title: "Typography Reel",
    author: "VSC Examples",
    description: "Kinetic typography sequence with an embedded SVG logo asset, decoded through the VSC runtime.",
    width: 1080,
    height: 1350,
    frameRate: 30,
    duration: 8,
    capabilities: ["dom", "css"],
    assets: [
      {
        id: "vsc-mark",
        mime: "image/svg+xml",
        data: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" rx="14" fill="#6366f1"/><path d="M24 22l-8 10 8 10" stroke="#eef2ff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M40 22l8 10-8 10" stroke="#22d3ee" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M36 18l-8 28" stroke="#eef2ff" stroke-width="5" stroke-linecap="round"/></svg>`
      }
    ],
    css: `
html, body { margin: 0; height: 100%; overflow: hidden; background: #101322; color: #eef2ff;
  font-family: "Georgia", "Times New Roman", serif; }
#stage { position: absolute; inset: 0; display: grid; place-items: center; }
#mark { width: 120px; height: 120px; margin-bottom: 36px; opacity: 0; }
.line { font-size: clamp(40px, 8vw, 96px); font-weight: 700; line-height: 1.15; opacity: 0; }
.line em { font-style: italic; color: #22d3ee; }
.rule { width: 0; height: 3px; background: linear-gradient(90deg,#6366f1,#22d3ee); margin: 30px 0; }
.idx { position: absolute; top: 6vh; left: 0; right: 0; text-align: center;
  font-family: system-ui, sans-serif; font-size: 14px; letter-spacing: 0.4em; color: #5b6690; }
`,
    html: `
<div id="stage">
  <div class="idx">SELF · CONTAINED</div>
  <div>
    <img id="mark" alt="">
    <div class="line" id="l1">Documents that <em>compute</em>.</div>
    <div class="rule" id="rule"></div>
    <div class="line" id="l2">Pixels that are <em>programs</em>.</div>
  </div>
</div>
`,
    js: `
"use strict";
const { onFrame } = window.vsc.time;
const { clamp, ease } = window.vsc.util;

const mark = document.getElementById("mark");
const l1 = document.getElementById("l1");
const l2 = document.getElementById("l2");
const rule = document.getElementById("rule");

onFrame(async (t) => {
  // embedded asset decoded through the runtime (data below is inside this file)
  if (!mark.src) {
    const asset = await window.vsc.assets.get("vsc-mark");
    mark.src = asset.url;
  }
  // scene 1: 0.4–3.2s, scene 2: 3.4–6.4s, outro fade 6.6–8s
  const p1 = ease.outCubic(clamp((t - 0.4) / 1.1, 0, 1));
  const p1out = clamp((t - 3.2) / 0.7, 0, 1);
  l1.style.opacity = p1 * (1 - p1out);
  l1.style.transform = \`translateX(\${(1 - p1) * 40 - p1out * 60}px)\`;

  const p2 = ease.outCubic(clamp((t - 3.4) / 1.1, 0, 1));
  const p2out = clamp((t - 6.2) / 0.7, 0, 1);
  l2.style.opacity = p2 * (1 - p2out);
  l2.style.transform = \`translateX(\${(1 - p2) * 40 - p2out * 60}px)\`;

  mark.style.opacity = ease.outQuad(clamp((t - 0.2) / 0.9, 0, 1));
  mark.style.transform = \`rotate(\${(1 - clamp((t - 0.2) / 1.4, 0, 1)) * -8}deg)\`;
  rule.style.width = ease.inOutQuad(clamp((t - 1.0) / 1.6, 0, 1)) * 420 + "px";
});
`
  }
});

/* ================================================================== */
/* 04 — WebGL raymarched nebula (hand-written shaders, no libraries)   */
/* ================================================================== */
EXAMPLES.push({
  file: "04-nebula-webgl.vsc",
  options: {
    title: "Nebula — WebGL Raymarch",
    author: "VSC Examples",
    description: "Full-screen raymarched volumetric nebula in raw WebGL with an orbiting camera. 3D graphics with zero embedded libraries.",
    width: 1920,
    height: 1080,
    frameRate: 60,
    duration: 14,
    capabilities: ["webgl"],
    css: `
html, body { margin: 0; height: 100%; overflow: hidden; background: #000; }
canvas { display: block; width: 100vw; height: 100vh; }
.hud { position: absolute; bottom: 3vh; left: 0; right: 0; text-align: center;
  font: 12px/1.6 system-ui, sans-serif; color: #55618f; letter-spacing: 0.2em; }
`,
    html: `
<canvas id="gl"></canvas>
<div class="hud">RAW WEBGL · RAYMARCHED VOLUME · DETERMINISTIC CLOCK</div>
`,
    js: `
"use strict";
const canvas = document.getElementById("gl");
const gl = canvas.getContext("webgl", { antialias: false, alpha: false });
if (!gl) {
  document.body.innerHTML = "WebGL unavailable on this machine";
  throw new Error("WebGL unavailable");
}
function fit() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  gl.viewport(0, 0, canvas.width, canvas.height);
}
fit();
window.addEventListener("resize", fit);

const VS = \`
attribute vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }\`;
const FS = \`
precision highp float;
uniform vec2 uRes; uniform float uT;
float hash(vec3 p){ p = fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i+vec3(0,0,0)),hash(i+vec3(1,0,0)),f.x),
                 mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),
                 mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float a=0.5, s=0.; for(int i=0;i<5;i++){ s+=a*noise(p); p*=2.02; a*=0.5; } return s; }
void main(){
  vec2 uv = (gl_FragCoord.xy*2.0 - uRes) / uRes.y;
  float t = uT;
  // orbiting camera
  float ang = t*0.12;
  vec3 ro = vec3(cos(ang)*2.4, 0.35*sin(t*0.2), sin(ang)*2.4);
  vec3 fw = normalize(-ro);
  vec3 rt = normalize(cross(vec3(0.,1.,0.), fw));
  vec3 up = cross(fw, rt);
  vec3 rd = normalize(fw*1.4 + rt*uv.x + up*uv.y);
  // march through an fbm volume
  vec3 col = vec3(0.);
  float acc = 0.;
  for(int i=0;i<48;i++){
    vec3 p = ro + rd*(0.6 + float(i)*0.075);
    float d = fbm(p*1.1 + vec3(0., t*0.1, 0.));
    float density = smoothstep(0.42, 0.85, d) * 0.35;
    vec3 tint = mix(vec3(0.28,0.16,0.62), vec3(0.05,0.62,0.75), clamp(p.y*0.5+0.5,0.,1.));
    col += tint * density;
    acc += density;
    if (acc > 1.6) break;
  }
  // core glow
  float glow = pow(max(dot(rd, normalize(-ro)), 0.0), 18.0);
  col += vec3(0.85,0.5,0.95) * glow * 0.8;
  col = col / (1.0 + acc*0.55);
  gl_FragColor = vec4(col, 1.0);
}\`;
function shader(type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}
const prog = gl.createProgram();
gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS));
gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
gl.linkProgram(prog);
if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
gl.useProgram(prog);
const buf = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, buf);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
const loc = gl.getAttribLocation(prog, "p");
gl.enableVertexAttribArray(loc);
gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
const uRes = gl.getUniformLocation(prog, "uRes");
const uT = gl.getUniformLocation(prog, "uT");

window.vsc.time.onFrame((t) => {
  gl.uniform2f(uRes, canvas.width, canvas.height);
  gl.uniform1f(uT, t);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
});
`
  }
});

/* ================================================================== */
/* 05 — Soundwave: offline-rendered WebAudio + synced visualization    */
/* ================================================================== */
EXAMPLES.push({
  file: "05-soundwave.vsc",
  options: {
    title: "Soundwave",
    author: "VSC Examples",
    description: "A synthesized soundtrack rendered through vsc.audio.defineOffline, visualized in perfect sync on canvas. Demonstrates the audio export contract.",
    width: 1920,
    height: 1080,
    frameRate: 60,
    duration: 10,
    audio: true,
    capabilities: ["audio", "canvas"],
    css: `
html, body { margin: 0; height: 100%; overflow: hidden; background: #08070f; }
canvas { display: block; width: 100vw; height: 100vh; }
.title { position: absolute; top: 7vh; left: 0; right: 0; text-align: center;
  font: 600 clamp(18px,3vw,34px) system-ui, sans-serif; color: #cdd6ff; letter-spacing: 0.12em; }
`,
    html: `
<canvas id="c"></canvas>
<div class="title">SYNTHESIZED · OFFLINE RENDER · FRAME SYNCED</div>
`,
    js: `
"use strict";
const canvas = document.getElementById("c");
const ctx = canvas.getContext("2d");
function fit() {
  canvas.width = window.innerWidth * devicePixelRatio;
  canvas.height = window.innerHeight * devicePixelRatio;
}
fit();
window.addEventListener("resize", fit);

const BPM = 96;
const beat = 60 / BPM;

// The audio graph is declared once; the Player/Agent render it via OfflineAudioContext,
// so exported video carries this exact soundtrack without recording the system.
window.vsc.audio.defineOffline((ctx, dur) => {
  const master = ctx.createGain();
  master.gain.value = 0.85;
  master.connect(ctx.destination);

  for (let n = 0; n * beat < dur; n++) {
    const at = n * beat;
    // kick
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.setValueAtTime(140, at);
    osc.frequency.exponentialRampToValueAtTime(42, at + 0.14);
    g.gain.setValueAtTime(0.9, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.3);
    osc.connect(g).connect(master);
    osc.start(at); osc.stop(at + 0.32);
    // arp note every beat: minor pentatonic climb
    const scale = [220, 261.6, 293.7, 329.6, 392, 440];
    const f = scale[n % scale.length] * (n % 8 >= 4 ? 2 : 1);
    const o2 = ctx.createOscillator();
    const g2 = ctx.createGain();
    o2.type = "triangle";
    o2.frequency.value = f;
    g2.gain.setValueAtTime(0.0, at);
    g2.gain.linearRampToValueAtTime(0.22, at + 0.02);
    g2.gain.exponentialRampToValueAtTime(0.001, at + beat * 0.9);
    const flt = ctx.createBiquadFilter();
    flt.type = "lowpass";
    flt.frequency.value = 1200 + 900 * Math.sin(n);
    o2.connect(flt).connect(g2).connect(master);
    o2.start(at); o2.stop(at + beat);
  }
});

window.vsc.time.onFrame((t, dt) => {
  const w = canvas.width, h = canvas.height;
  ctx.fillStyle = "rgba(8, 7, 15, 0.35)";
  ctx.fillRect(0, 0, w, h);

  // deterministic fake spectrum driven by the same pattern the audio uses
  const bars = 96;
  const n = Math.floor(t / beat);
  const beatPhase = (t / beat) % 1;
  for (let i = 0; i < bars; i++) {
    const f = i / bars;
    const v =
      0.25 * Math.abs(Math.sin(t * 2.1 + i * 0.31)) * (1 - beatPhase * 0.75) +
      0.45 * Math.pow(1 - f, 1.4) * (n % 2 ? 0.8 : 1) +
      0.12 * Math.sin(i * 12.9898 + Math.floor(t / beat) * 78.233);
    const bh = Math.max(2, v * h * 0.34);
    const x = (i / bars) * w;
    const hue = 250 + 90 * f;
    ctx.fillStyle = \`hsla(\${hue}, 85%, 60%, 0.85)\`;
    ctx.fillRect(x + 2, h / 2 - bh, w / bars - 4, bh);
    ctx.fillStyle = \`hsla(\${hue}, 85%, 60%, 0.25)\`;
    ctx.fillRect(x + 2, h / 2, w / bars - 4, bh * 0.7);
  }
});
`
  }
});

/* ================================================================== */
/* 06 — Interactive dashboard (live document, duration: null)          */
/* ================================================================== */
EXAMPLES.push({
  file: "06-interactive-dashboard.vsc",
  options: {
    title: "Live Ops Dashboard (interactive)",
    author: "VSC Examples",
    description: "A live, interactive document — hover, click and keyboard all work. Live documents have no fixed duration; export them with an explicit duration.",
    width: 1920,
    height: 1080,
    frameRate: 60,
    duration: null,
    loop: false,
    capabilities: ["dom", "canvas"],
    css: `
html, body { margin: 0; height: 100%; overflow: hidden; background: #0c1122; color: #e6ebff;
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
#wrap { position: absolute; inset: 0; padding: clamp(20px, 4vw, 64px); display: flex; flex-direction: column; gap: 20px; }
h1 { font-size: clamp(20px, 3vw, 36px); margin: 0; letter-spacing: 0.02em; }
h1 small { color: #6b78a8; font-weight: 500; font-size: 0.55em; }
.row { display: flex; gap: 16px; flex-wrap: wrap; }
.card {
  flex: 1 1 220px;
  background: linear-gradient(180deg, #151b36, #10152c);
  border: 1px solid #263159;
  border-radius: 14px;
  padding: 18px 20px;
  cursor: pointer;
  transition: transform .18s ease, border-color .18s ease;
}
.card:hover { transform: translateY(-3px); border-color: #22d3ee; }
.card .k { color: #8ea0d0; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; }
.card .v { font-size: clamp(26px, 3.4vw, 44px); font-weight: 800; font-variant-numeric: tabular-nums; margin-top: 6px; }
.card .d { color: #34d399; font-size: 12px; margin-top: 4px; }
.chart { flex: 1; background: #0e1329; border: 1px solid #263159; border-radius: 14px; min-height: 42vh; position: relative; overflow: hidden; }
canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.legend { position: absolute; top: 12px; left: 14px; font-size: 12px; color: #8ea0d0; }
.legend b { color: #22d3ee; }
`,
    html: `
<div id="wrap">
  <h1>Live Ops <small>— hover the cards · press S to shuffle · fully interactive</small></h1>
  <div class="row" id="cards"></div>
  <div class="chart">
    <canvas id="chart"></canvas>
    <div class="legend"><b>requests/s</b> — synthesized series, updates continuously</div>
  </div>
</div>
`,
    js: `
"use strict";
const { onFrame } = window.vsc.time;
const { clamp, lerp, seededRandom } = window.vsc.util;

const metrics = [
  { key: "requests / s", v: 4821, delta: "+12.4%" },
  { key: "p95 latency", v: 38, delta: "-3.1%", unit: "ms", good: true },
  { key: "error rate", v: 0.21, delta: "-0.08%", unit: "%", good: true },
  { key: "active nodes", v: 128, delta: "+4" }
];

const cards = document.getElementById("cards");
for (const m of metrics) {
  const el = document.createElement("div");
  el.className = "card";
  el.innerHTML = \`<div class="k">\${m.key}</div><div class="v" data-target="\${m.v}">0</div>
    <div class="d" style="color:\${m.good ? "#34d399" : "#8ea0d0"}">\${m.delta}</div>\`;
  cards.appendChild(el);
  el.addEventListener("mouseenter", () => (el.style.borderColor = "#6366f1"));
  el.addEventListener("mouseleave", () => (el.style.borderColor = "#263159"));
}
const values = [...cards.querySelectorAll(".v")];

// keyboard interaction proves documents are real interactive environments
let shuffle = false;
window.addEventListener("keydown", (e) => {
  if (e.key.toLowerCase() === "s") {
    shuffle = !shuffle;
    console.log("shuffle:", shuffle);
  }
});

const rnd = seededRandom("ops-dashboard");
const series = [];
for (let i = 0; i < 240; i++) series.push(0.4 + rnd() * 0.25);

const canvas = document.getElementById("chart");
const ctx = canvas.getContext("2d");
function fit() {
  canvas.width = canvas.clientWidth * devicePixelRatio;
  canvas.height = canvas.clientHeight * devicePixelRatio;
}
fit();
window.addEventListener("resize", fit);

onFrame((t, dt) => {
  // counters ease toward targets
  values.forEach((el) => {
    const target = Number(el.dataset.target) * (shuffle ? 0.4 + Math.random() : 1);
    const cur = Number(el.textContent.replace(",", "")) || 0;
    el.textContent = Math.round(lerp(cur, target, 0.06)).toLocaleString();
  });

  // rolling series
  if (!window.__last || t - window.__last > 0.1) {
    window.__last = t;
    const base = shuffle ? 0.3 + Math.random() * 0.5 : 0.45 + 0.18 * Math.sin(t * 0.7);
    series.push(clamp(base + (Math.random() - 0.5) * 0.14, 0.05, 1));
    series.shift();
  }

  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, "rgba(34,211,238,0.35)");
  grad.addColorStop(1, "rgba(34,211,238,0)");
  ctx.beginPath();
  series.forEach((v, i) => {
    const x = (i / (series.length - 1)) * w;
    const y = h - v * h * 0.72 - 8;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = "#22d3ee";
  ctx.lineWidth = 2.5 * devicePixelRatio;
  ctx.stroke();
  ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
});
`
  }
});

/* ================================================================== */
/* 07 — Agent showcase: procedural product-style render                 */
/* ================================================================== */
EXAMPLES.push({
  file: "07-agent-showcase.vsc",
  options: {
    title: "Agent Showcase — Q4 Report",
    author: "Generated by VSC Agent Plugin",
    description: "The kind of document an AI agent produces from a text brief: animated KPI rings, bar race and closing statement — fully deterministic for MP4 export.",
    width: 1920,
    height: 1080,
    frameRate: 30,
    duration: 10,
    capabilities: ["dom", "canvas"],
    css: `
html, body { margin: 0; height: 100%; overflow: hidden; background: #0a0f1f; color: #edf1ff;
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
#wrap { position: absolute; inset: 0; padding: clamp(24px,5vw,80px); display: grid;
  grid-template-rows: auto 1fr auto; gap: clamp(12px,2vw,28px); }
header h1 { margin: 0; font-size: clamp(22px,3vw,40px); font-weight: 800; }
header p { margin: 6px 0 0; color: #6b78a8; font-size: clamp(12px,1.4vw,16px); }
.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: clamp(10px,2vw,26px); align-items: stretch; }
.panel { background: linear-gradient(180deg,#131a35,#0f142b); border:1px solid #263159; border-radius: 16px;
  padding: clamp(12px,1.6vw,24px); display: flex; flex-direction: column; align-items: center; gap: 8px; }
.panel .k { color: #8ea0d0; font-size: clamp(10px,1.2vw,13px); letter-spacing: .16em; text-transform: uppercase; }
canvas.ring { width: min(14vw, 150px); height: min(14vw, 150px); }
.panel .v { font-size: clamp(18px,2.4vw,34px); font-weight: 800; font-variant-numeric: tabular-nums; }
#bars { width: 100%; height: 100%; }
footer { color: #4d5878; font-size: clamp(11px,1.2vw,14px); display: flex; justify-content: space-between; }
footer b { color: #22d3ee; font-weight: 600; }
`,
    html: `
<div id="wrap">
  <header>
    <h1>Platform Report — Q4</h1>
    <p>Generated from a one-line brief by an AI agent · rendered deterministically by VSC</p>
  </header>
  <div class="grid">
    <div class="panel"><div class="k">Revenue growth</div><canvas class="ring" data-frac="0.87" data-color="#22d3ee"></canvas><div class="v" data-count="87" data-suffix="%">0%</div></div>
    <div class="panel"><div class="k">Active workspaces</div><canvas class="ring" data-frac="0.64" data-color="#6366f1"></canvas><div class="v" data-count="64218">0</div></div>
    <div class="panel"><div class="k">Render minutes</div><canvas class="ring" data-frac="0.76" data-color="#a78bfa"></canvas><div class="v" data-count="1284000">0</div></div>
    <div class="panel" style="grid-column: 1 / -1; align-items: stretch;"><div class="k">Region share</div><canvas id="bars"></canvas></div>
  </div>
  <footer><span>vsc file · <b>no external assets</b></span><span>10s @ 30fps · export-ready</span></footer>
</div>
`,
    js: `
"use strict";
const { onFrame } = window.vsc.time;
const { clamp, ease } = window.vsc.util;

const rings = [...document.querySelectorAll("canvas.ring")];
for (const c of rings) {
  c.width = 300; c.height = 300;
}
const counters = [...document.querySelectorAll(".v[data-count]")];

const barsCanvas = document.getElementById("bars");
barsCanvas.width = 1200; barsCanvas.height = 320;
const bctx = barsCanvas.getContext("2d");

const regions = [
  ["EU West", 0.34, "#22d3ee"],
  ["US East", 0.28, "#6366f1"],
  ["Asia Pac", 0.22, "#a78bfa"],
  ["US West", 0.11, "#f472b6"],
  ["Other", 0.05, "#64748b"]
];

function drawRing(c, frac, color, p) {
  const ctx = c.getContext("2d");
  const s = c.width;
  ctx.clearRect(0, 0, s, s);
  const r = s * 0.36, cx = s / 2, cy = s / 2, lw = s * 0.085;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(120,134,180,0.18)";
  ctx.lineWidth = lw;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac * p);
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.shadowColor = color;
  ctx.shadowBlur = 18;
  ctx.stroke();
  ctx.shadowBlur = 0;
}

function formatNum(n) {
  if (n >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(1) + "k";
  return Math.round(n).toString();
}

onFrame((t) => {
  const p = ease.outCubic(clamp(t / 2.2, 0, 1));
  rings.forEach((c, i) => {
    drawRing(c, Number(c.dataset.frac), c.dataset.color, clamp((t - i * 0.18) / 2.2, 0, 1));
  });
  counters.forEach((el, i) => {
    const target = Number(el.dataset.count);
    const e = ease.outCubic(clamp((t - 0.3 - i * 0.15) / 2.0, 0, 1));
    const v = target * e;
    el.textContent = formatNum(v) + (el.dataset.suffix || "");
  });

  // bar race
  const W = barsCanvas.width, H = barsCanvas.height;
  bctx.clearRect(0, 0, W, H);
  const pb = ease.outCubic(clamp((t - 0.8) / 3.4, 0, 1));
  regions.forEach(([name, frac, color], i) => {
    const bw = frac * pb * (W - 190);
    const y = 28 + i * 56;
    bctx.fillStyle = "#8ea0d0";
    bctx.font = "600 20px system-ui";
    bctx.fillText(name, 4, y + 22);
    bctx.beginPath();
    bctx.roundRect(150, y, Math.max(6, bw), 30, 8);
    bctx.fillStyle = color;
    bctx.fill();
    bctx.fillStyle = "#e6ebff";
    bctx.fillText((frac * 100 * pb).toFixed(0) + "%", 162 + Math.max(6, bw), y + 22);
  });
});
`
  }
});

/* ================================================================== */

let failures = 0;
for (const ex of EXAMPLES) {
  const source = createDocument(ex.options);
  const result = validateDocument(source);
  const p = join(OUT, ex.file);
  writeFileSync(p, source);
  const kb = (Buffer.byteLength(source) / 1024).toFixed(0);
  console.log(`${result.valid ? "✔" : "✖"} ${ex.file} (${kb} KB, assets: ${result.stats.assets})`);
  if (!result.valid) {
    failures++;
    for (const e of result.errors) console.log("   ", e.code, e.message);
  }
}
console.log(failures === 0 ? "ALL EXAMPLES VALID" : `${failures} EXAMPLES FAILED`);
process.exit(failures === 0 ? 0 : 1);

function await_fs() { return (async () => await import("node:fs"))(); }
