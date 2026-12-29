/* Skyline Raider 3D — Three.js PBR Game Engine Renderer
 * Replaces the raw WebGL2 pipeline with a full Three.js PBR engine featuring:
 *  - ACES Filmic tone mapping + RoomEnvironment studio IBL
 *  - Selective UnrealBloomPass post-processing (GPU only, skipped on software WebGL)
 *  - Procedural PBR CanvasTextures (albedo, bump, roughness, emissive) — zero external 404s
 *  - Dynamic soft PCF shadow mapping & warm/cool atmospheric lighting per world
 *  - Multi-part composite PBR models for all 6 player drones, enemies, bosses, turrets & landmarks
 *  - Animated sky dome shader (sun halo, volumetric FBM clouds, stars, nebula, ringed planet)
 *  - Fresnel energy shield, boost thruster plumes, EMP shockwave ring, pooled glow particles
 *  - Dedicated 360° Hangar showroom & zero-flicker offscreen-scissor Store thumbnails
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

function createThreeRenderer() {
  const glc = document.getElementById('gl');
  if (!glc) return { ok: false, solidsNear: () => [], render() {}, preview() {}, showroom() {}, project: () => ({ x: 0, y: 0, w: -1 }) };

  /* Software WebGL detection per GPU renderer string (never UA) */
  const isSoftwareGl = (() => {
    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) || '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch (_) {
      return false;
    }
  })();

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: glc,
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
  } catch (e) {
    return { ok: false, solidsNear: () => [], render() {}, preview() {}, showroom() {}, project: () => ({ x: 0, y: 0, w: -1 }) };
  }

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.autoClear = true;

  const MAX_ANISO = Math.min(renderer.capabilities.getMaxAnisotropy() || 1, 8);
  const isCoarse = typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches;
  const SM_SIZE = isCoarse ? 1024 : 2048;

  /* ---------------- math & deterministic noise ---------------- */
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  function hash(x, y) {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function vnoise(x, y) {
    const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j;
    const u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
    return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v);
  }
  function fbm(x, y, o = 4) {
    let s = 0, a = 0.5;
    for (let i = 0; i < o; i++) {
      s += a * vnoise(x, y);
      x = x * 2.03 + 11.7;
      y = y * 2.03 + 5.3;
      a *= 0.5;
    }
    return s;
  }
  const GY = -4.2;
  const L = 96; // corridor chunk length
  const CHUNK_WIDTH = 390;

  /* Reusable scratch math objects (zero per-frame GC) */
  const _v3 = new THREE.Vector3();
  const _v3b = new THREE.Vector3();
  const _col = new THREE.Color();
  const _dummy = new THREE.Object3D();
  const _quat = new THREE.Quaternion();
  const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

  /* ---------------- world themes ---------------- */
  const THEMES = [
    { // 0: Desert Canyon
      name: 'desert',
      sun: new THREE.Vector3(0.55, 0.45, -0.7).normalize(),
      sunCol: new THREE.Color(1.0, 0.80, 0.56),
      sunInt: 3.1,
      hemiSky: new THREE.Color(0x6c9ee0),
      hemiGnd: new THREE.Color(0xa65a2e),
      hemiInt: 0.95,
      rimCol: new THREE.Color(0xffa968),
      rimInt: 0.7,
      zen: new THREE.Color(0.08, 0.24, 0.56),
      hor: new THREE.Color(0.90, 0.58, 0.36),
      fogCol: new THREE.Color(0xdc935f),
      fogD: 0.0044,
      cloud: 0.48,
      exposure: 1.05,
      envInt: 0.55,
      bloomStr: 0.32,
      bloomThr: 0.92,
      dustCol: new THREE.Color(0xf4b675),
      dustFall: 0.35,
      dustSize: 0.26,
      bossCol: 0x3b1214,
      bossAcc: 0xff3b2f,
      bossLed: 0xff6b35,
    },
    { // 1: Neon City
      name: 'neon',
      sun: new THREE.Vector3(0.35, 0.52, -0.75).normalize(),
      sunCol: new THREE.Color(0x88b4ff),
      sunInt: 1.35,
      hemiSky: new THREE.Color(0x553399),
      hemiGnd: new THREE.Color(0x1b0b2e),
      hemiInt: 0.85,
      rimCol: new THREE.Color(0xff38c7),
      rimInt: 1.25,
      zen: new THREE.Color(0.012, 0.016, 0.065),
      hor: new THREE.Color(0.24, 0.06, 0.34),
      fogCol: new THREE.Color(0x28103c),
      fogD: 0.0062,
      cloud: 0.52,
      exposure: 1.15,
      envInt: 0.75,
      bloomStr: 0.65,
      bloomThr: 0.78,
      dustCol: new THREE.Color(0x66e8ff),
      dustFall: 17,
      dustSize: 0.24,
      bossCol: 0x160b2e,
      bossAcc: 0xff22aa,
      bossLed: 0x22ffff,
    },
    { // 2: Snow Land
      name: 'snow',
      sun: new THREE.Vector3(-0.6, 0.42, -0.68).normalize(),
      sunCol: new THREE.Color(1.0, 0.94, 0.88),
      sunInt: 2.8,
      hemiSky: new THREE.Color(0x98c2f2),
      hemiGnd: new THREE.Color(0x4b627f),
      hemiInt: 1.1,
      rimCol: new THREE.Color(0x90e0ff),
      rimInt: 0.85,
      zen: new THREE.Color(0.07, 0.23, 0.56),
      hor: new THREE.Color(0.76, 0.82, 0.92),
      fogCol: new THREE.Color(0xbfd0e8),
      fogD: 0.0046,
      cloud: 0.56,
      exposure: 1.0,
      envInt: 0.65,
      bloomStr: 0.28,
      bloomThr: 0.95,
      dustCol: new THREE.Color(0xffffff),
      dustFall: 3.8,
      dustSize: 0.42,
      bossCol: 0x18324a,
      bossAcc: 0x70e5ff,
      bossLed: 0xb8f4ff,
    },
    { // 3: Sky Roadways
      name: 'roads',
      sun: new THREE.Vector3(-0.5, 0.52, -0.55).normalize(),
      sunCol: new THREE.Color(1.0, 0.86, 0.65),
      sunInt: 2.9,
      hemiSky: new THREE.Color(0x6ec0e8),
      hemiGnd: new THREE.Color(0x445938),
      hemiInt: 0.95,
      rimCol: new THREE.Color(0xffbe76),
      rimInt: 0.65,
      zen: new THREE.Color(0.04, 0.26, 0.48),
      hor: new THREE.Color(0.95, 0.64, 0.34),
      fogCol: new THREE.Color(0xdca06a),
      fogD: 0.0036,
      cloud: 0.52,
      exposure: 1.06,
      envInt: 0.6,
      bloomStr: 0.32,
      bloomThr: 0.92,
      dustCol: new THREE.Color(0xfff1c8),
      dustFall: 0.35,
      dustSize: 0.22,
      bossCol: 0x451212,
      bossAcc: 0xffb321,
      bossLed: 0xffe066,
    },
    { // 4: Deep Space
      name: 'space',
      sun: new THREE.Vector3(0.62, 0.36, -0.70).normalize(),
      sunCol: new THREE.Color(0.95, 0.92, 1.0),
      sunInt: 2.6,
      hemiSky: new THREE.Color(0x4c40a8),
      hemiGnd: new THREE.Color(0x161224),
      hemiInt: 0.65,
      rimCol: new THREE.Color(0x3af0d4),
      rimInt: 1.1,
      zen: new THREE.Color(0.006, 0.008, 0.032),
      hor: new THREE.Color(0.11, 0.045, 0.24),
      fogCol: new THREE.Color(0x180b32),
      fogD: 0.0030,
      cloud: 0.0,
      exposure: 1.12,
      envInt: 0.65,
      bloomStr: 0.58,
      bloomThr: 0.80,
      dustCol: new THREE.Color(0xd2e4ff),
      dustFall: 0.15,
      dustSize: 0.26,
      bossCol: 0x102124,
      bossAcc: 0x2cff99,
      bossLed: 0x55ffd2,
    },
  ];

  /* ---------------- procedural PBR texture factory ---------------- */
  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return [c, c.getContext('2d')];
  }
  function toTex(c, srgb = true, rx = 1, ry = 1) {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.anisotropy = MAX_ANISO;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true;
    return t;
  }

  /* Soft radial glow sprite for particles & lights */
  const glowTex = (() => {
    const [c, g] = makeCanvas(128, 128);
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.28, 'rgba(255,255,255,0.85)');
    gr.addColorStop(0.62, 'rgba(255,255,255,0.22)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    return toTex(c, true);
  })();

  /* Soft contact shadow texture */
  const shadowTex = (() => {
    const [c, g] = makeCanvas(128, 128);
    const gr = g.createRadialGradient(64, 64, 6, 64, 64, 62);
    gr.addColorStop(0, 'rgba(0,0,0,0.65)');
    gr.addColorStop(0.55, 'rgba(0,0,0,0.25)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    return toTex(c, true);
  })();

  /* Brushed metal / carbon weave bump & roughness for drones */
  const metalTextures = (() => {
    const [bc, bg] = makeCanvas(256, 256);
    const [rc, rg] = makeCanvas(256, 256);
    bg.fillStyle = '#808080';
    bg.fillRect(0, 0, 256, 256);
    rg.fillStyle = '#606060';
    rg.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y++) {
      const v = 112 + (Math.random() - 0.5) * 32;
      bg.fillStyle = `rgb(${v},${v},${v})`;
      bg.fillRect(0, y, 256, 1);
      const r = 80 + (Math.random() - 0.5) * 40;
      rg.fillStyle = `rgb(${r},${r},${r})`;
      rg.fillRect(0, y, 256, 1);
    }
    // subtle panel seams
    bg.strokeStyle = '#383838';
    bg.lineWidth = 2;
    bg.strokeRect(4, 4, 248, 248);
    bg.beginPath();
    bg.moveTo(0, 128); bg.lineTo(256, 128);
    bg.moveTo(128, 0); bg.lineTo(128, 256);
    bg.stroke();
    return {
      bump: toTex(bc, false, 2, 2),
      rough: toTex(rc, false, 2, 2),
    };
  })();

  /* Building skyscraper lit-window facade texture */
  const cityFacadeTex = (() => {
    const [ac, ag] = makeCanvas(256, 512);
    const [ec, eg] = makeCanvas(256, 512);
    ag.fillStyle = '#121524';
    ag.fillRect(0, 0, 256, 512);
    eg.fillStyle = '#000000';
    eg.fillRect(0, 0, 256, 512);
    const cols = 8, rows = 24;
    const cw = 256 / cols, rh = 512 / rows;
    for (let r = 0; r < rows; r++) {
      const floorLit = hash(r, 17);
      for (let c = 0; c < cols; c++) {
        const rnd = hash(c * 13 + r * 7, r * 19 + 3);
        const x = c * cw + 5, y = r * rh + 4, w = cw - 10, h = rh - 8;
        ag.fillStyle = '#090d16';
        ag.fillRect(x, y, w, h);
        if (rnd > 0.56 - (floorLit > 0.72 ? 0.25 : 0)) {
          const palette = rnd > 0.89 ? '#44f0ff' : rnd > 0.82 ? '#ff44cc' : rnd > 0.74 ? '#ffb84d' : '#ffe6a3';
          eg.fillStyle = palette;
          eg.globalAlpha = 0.45 + 0.55 * hash(c + 5, r + 9);
          eg.fillRect(x, y, w, h);
          eg.globalAlpha = 1;
        }
      }
    }
    return {
      map: toTex(ac, true, 1, 2),
      emissiveMap: toTex(ec, true, 1, 2),
    };
  })();

  /* Highway / neon road textures */
  function makeRoadTex(neon) {
    const [ac, ag] = makeCanvas(512, 512);
    const [ec, eg] = makeCanvas(512, 512);
    const [rc, rg] = makeCanvas(512, 512);
    ag.fillStyle = neon ? '#10121c' : '#2a2d33';
    ag.fillRect(0, 0, 512, 512);
    eg.fillStyle = '#000000';
    eg.fillRect(0, 0, 512, 512);
    rg.fillStyle = neon ? '#555555' : '#b8b8b8';
    rg.fillRect(0, 0, 512, 512);
    // asphalt grain
    for (let i = 0; i < 6000; i++) {
      const x = Math.random() * 512, y = Math.random() * 512;
      const g = neon ? 16 + Math.random() * 24 : 38 + Math.random() * 30;
      ag.fillStyle = `rgb(${g},${g},${g + 4})`;
      ag.fillRect(x, y, 2, 2);
    }
    if (neon) {
      // glossy rain puddles
      for (let i = 0; i < 18; i++) {
        const x = Math.random() * 512, y = Math.random() * 512, rad = 22 + Math.random() * 65;
        const pgr = rg.createRadialGradient(x, y, 0, x, y, rad);
        pgr.addColorStop(0, '#101010');
        pgr.addColorStop(1, 'rgba(85,85,85,0)');
        rg.fillStyle = pgr;
        rg.beginPath(); rg.arc(x, y, rad, 0, Math.PI * 2); rg.fill();
      }
      // glowing center & edge lines
      eg.fillStyle = '#ffc845'; ag.fillStyle = '#ffc845';
      eg.fillRect(252, 0, 8, 512); ag.fillRect(252, 0, 8, 512);
      eg.fillStyle = '#22eeff'; ag.fillStyle = '#22eeff';
      eg.fillRect(10, 0, 12, 512); ag.fillRect(10, 0, 12, 512);
      eg.fillRect(490, 0, 12, 512); ag.fillRect(490, 0, 12, 512);
      // dashed inner lanes
      eg.fillStyle = '#ccedff'; ag.fillStyle = '#ccedff';
      for (let y = 0; y < 512; y += 64) {
        eg.fillRect(130, y, 6, 30); ag.fillRect(130, y, 6, 30);
        eg.fillRect(376, y, 6, 30); ag.fillRect(376, y, 6, 30);
      }
      // subtle magenta cross grid
      eg.fillStyle = 'rgba(200,45,255,0.45)';
      eg.fillRect(0, 0, 512, 5);
    } else {
      // Sky Roadways realistic highway
      ag.fillStyle = '#e5b22a';
      ag.fillRect(249, 0, 6, 512);
      ag.fillRect(259, 0, 6, 512);
      ag.fillStyle = '#f2f4f5';
      ag.fillRect(12, 0, 10, 512);
      ag.fillRect(490, 0, 10, 512);
      for (let y = 0; y < 512; y += 64) {
        ag.fillRect(128, y, 6, 32);
        ag.fillRect(378, y, 6, 32);
      }
    }
    return {
      map: toTex(ac, true, 1, 4),
      emissiveMap: neon ? toTex(ec, true, 1, 4) : null,
      roughnessMap: toTex(rc, false, 1, 4),
    };
  }
  const neonRoadTex = makeRoadTex(true);
  const hwyRoadTex = makeRoadTex(false);

  /* Hazard obstacle stripe texture */
  const hazardTex = (() => {
    const [c, g] = makeCanvas(256, 256);
    g.fillStyle = '#181a22';
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#ff5022';
    for (let i = -256; i < 512; i += 48) {
      g.beginPath();
      g.moveTo(i, 0); g.lineTo(i + 24, 0);
      g.lineTo(i - 232, 256); g.lineTo(i - 256, 256);
      g.closePath();
      g.fill();
    }
    return toTex(c, true, 2, 1);
  })();

  /* Procedural terrain detail bump map */
  const terrainBumpTex = (() => {
    const [c, g] = makeCanvas(256, 256);
    const img = g.createImageData(256, 256);
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const n = fbm(x * 0.06, y * 0.06, 4);
      const v = Math.floor(clamp(n * 255, 0, 255));
      const idx = (y * 256 + x) * 4;
      img.data[idx] = v; img.data[idx + 1] = v; img.data[idx + 2] = v; img.data[idx + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return toTex(c, false, 6, 6);
  })();

  /* Terrain world texture generator (used on terrain vertices + UV) */
  function makeWorldGroundTex(w) {
    const [ac, ag] = makeCanvas(512, 512);
    const img = ag.createImageData(512, 512);
    for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
      const n1 = fbm(x * 0.035, y * 0.035, 3);
      const n2 = fbm(x * 0.14 + 7, y * 0.14 + 3, 2);
      let r = 128, g = 128, b = 128;
      if (w === 0) { // desert sand ripples
        const rip = 0.92 + 0.08 * Math.sin(x * 0.18 + n1 * 10);
        r = lerp(162, 224, n1) * (0.85 + 0.25 * n2) * rip;
        g = lerp(92, 148, n1) * (0.85 + 0.25 * n2) * rip;
        b = lerp(42, 76, n1) * (0.85 + 0.25 * n2) * rip;
      } else if (w === 1) { // neon city dark pavement grid
        r = (26 + n2 * 14);
        g = (24 + n2 * 16);
        b = (38 + n2 * 22);
        if (x % 64 < 2 || y % 64 < 2) { r += 12; g += 22; b += 34; }
      } else if (w === 2) { // crisp snowfields
        const s = 0.88 + 0.12 * n1 + 0.08 * (n2 - 0.5);
        r = 212 * s; g = 224 * s; b = 242 * s;
      } else if (w === 3) { // green hills
        r = lerp(48, 86, n1) * (0.85 + 0.28 * n2);
        g = lerp(92, 134, n1) * (0.85 + 0.28 * n2);
        b = lerp(24, 42, n1) * (0.85 + 0.28 * n2);
      } else { // lunar basalt regolith
        const s = 0.72 + 0.45 * n1 * (0.8 + 0.35 * n2);
        r = 78 * s; g = 74 * s; b = 104 * s;
      }
      const idx = (y * 512 + x) * 4;
      img.data[idx] = clamp(r, 0, 255);
      img.data[idx + 1] = clamp(g, 0, 255);
      img.data[idx + 2] = clamp(b, 0, 255);
      img.data[idx + 3] = 255;
    }
    ag.putImageData(img, 0, 0);
    return toTex(ac, true, 10, 4);
  }
  const worldGroundTex = [0, 1, 2, 3, 4].map(makeWorldGroundTex);

  /* ---------------- sky dome shader ---------------- */
  const skyUniforms = {
    sun: { value: new THREE.Vector3(0.5, 0.5, -0.7) },
    sunCol: { value: new THREE.Color(1, 0.8, 0.5) },
    zen: { value: new THREE.Color(0.1, 0.25, 0.55) },
    hor: { value: new THREE.Color(0.88, 0.58, 0.38) },
    amb: { value: new THREE.Color(0.3, 0.35, 0.5) },
    cloud: { value: 0.45 },
    time: { value: 0 },
    theme: { value: 0 },
    scroll: { value: 0 },
  };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 sun, sunCol, zen, hor, amb;
      uniform float cloud, time, theme, scroll;
      float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
      float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y); }
      float fb(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+17.1; a*=.5; } return s; }
      void main() {
        vec3 d = normalize(vDir);
        float y = max(d.y, 0.0);
        vec3 c = mix(hor, zen, pow(y, 0.45));
        float s = max(dot(d, normalize(sun)), 0.0);
        c += sunCol * (pow(s, 7.0) * 0.22 + pow(s, 56.0) * 0.45 + smoothstep(0.9988, 0.9996, s) * 3.8);
        if ((theme > 0.5 && theme < 1.5) || theme > 3.5) {
          if (d.y > -0.05) {
            vec2 q = d.xz / (d.y + 0.55) * 240.0;
            float thresh = theme > 3.5 ? 0.986 : 0.994;
            float st = step(thresh, h21(floor(q)));
            float tw = 0.65 + 0.35 * sin(time * 2.5 + h21(floor(q) + 9.0) * 20.0);
            c += st * tw * smoothstep(-0.02, 0.28, d.y) * vec3(0.95, 0.97, 1.0);
          }
        }
        if (theme > 3.5) {
          // Nebula ribbons
          vec2 q = d.xy * 2.2 + vec2(4.0, 1.2);
          float n = fb(q + fb(q * 1.6));
          c += mix(vec3(0.03, 0.34, 0.44), vec3(0.55, 0.09, 0.38), fb(q * 0.7 + 9.0)) * smoothstep(0.42, 0.85, n) * 0.75;
          // Giant ringed planet
          vec3 pc = normalize(vec3(-0.42, 0.26, -0.87));
          vec3 o = d - pc;
          float rad = 0.18;
          float r = length(o) / rad;
          if (r < 1.0) {
            vec3 n3 = normalize(vec3(o.x / rad, o.y / rad, sqrt(max(1.0 - r * r, 0.0))));
            vec3 alb = mix(vec3(0.84, 0.42, 0.16), vec3(0.28, 0.52, 0.82), smoothstep(-0.35, 0.65, sin(n3.y * 12.0 + fb(n3.xy * 3.5) * 3.0)));
            float lit = max(dot(n3, normalize(vec3(0.7, 0.35, 0.6))), 0.0);
            float rim = pow(1.0 - max(n3.z, 0.0), 3.0);
            c = alb * (lit * 1.35 + 0.05) + vec3(0.25, 0.55, 0.95) * rim * 0.38;
          }
          vec2 rg = vec2(dot(o, vec3(0.95, 0.24, 0.16)), dot(o, vec3(-0.22, 0.96, 0.05)) * 3.8);
          float rr = length(rg) / rad;
          if (rr > 1.32 && rr < 2.18 && (r > 1.0 || rg.y < 0.0)) {
            vec3 rcol = mix(vec3(0.78, 0.66, 0.52), vec3(0.42, 0.56, 0.72), 0.5 + 0.5 * sin(rr * 36.0));
            c = mix(c, rcol, 0.78 * smoothstep(1.32, 1.45, rr) * (1.0 - smoothstep(2.02, 2.18, rr)));
          }
        }
        if (theme > 1.5 && theme < 2.5 && d.y > 0.08) {
          // subtle polar aurora sheen in Snow Land
          float a = sin(d.x * 6.0 + time * 0.35 + fb(d.xz * 3.0) * 3.0);
          float band = smoothstep(0.08, 0.32, d.y) * (1.0 - smoothstep(0.45, 0.8, d.y));
          c += mix(vec3(0.08, 0.85, 0.62), vec3(0.25, 0.55, 1.0), d.x * 0.5 + 0.5) * smoothstep(0.1, 0.9, a) * band * 0.14;
        }
        if (cloud > 0.01 && d.y > 0.01) {
          vec2 q = d.xz / (d.y + 0.095) * 1.35 + vec2(time * 0.008, scroll * 0.00055);
          float m = smoothstep(1.0 - cloud, 1.0 - cloud + 0.34, fb(q) + fb(q * 3.1) * 0.25 - 0.1);
          vec3 cc = mix(hor * 1.12, sunCol * 0.72 + amb * 0.45, fb(q * 1.6 + 4.0));
          if (theme > 0.5 && theme < 1.5) cc = mix(vec3(0.11, 0.05, 0.18), vec3(0.32, 0.08, 0.35), fb(q * 1.8));
          c = mix(c, cc, m * smoothstep(0.01, 0.18, d.y) * 0.85);
        }
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(760, 32, 20), skyMat);
  skyDome.frustumCulled = false;

  /* ---------------- main scene & lighting ---------------- */
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.4, 1200);

  // Studio environment IBL (RoomEnvironment)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.6;

  scene.add(skyDome);
  const fog = new THREE.FogExp2(0xdc935f, 0.0044);
  scene.fog = fog;

  const hemiLight = new THREE.HemisphereLight(0x6c9ee0, 0xa65a2e, 0.95);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffcc90, 3.1);
  sunLight.castShadow = !isSoftwareGl;
  sunLight.shadow.mapSize.set(SM_SIZE, SM_SIZE);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 340;
  const SD = 46;
  sunLight.shadow.camera.left = -SD;
  sunLight.shadow.camera.right = SD;
  sunLight.shadow.camera.top = SD;
  sunLight.shadow.camera.bottom = -SD;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.03;
  sunLight.shadow.radius = 2.5;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const rimLight = new THREE.DirectionalLight(0xffa968, 0.7);
  rimLight.position.set(0, 18, 40);
  scene.add(rimLight);

  // Subtle dynamic point light riding with the player drone
  const playerLight = new THREE.PointLight(0x38e8ff, 3.5, 22, 1.5);
  scene.add(playerLight);

  /* ---------------- post-processing composer (GPU only) ---------------- */
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(640, 360), 0.35, 0.45, 0.88);
  composer.addPass(bloomPass);
  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  /* ---------------- hangar showroom scene ---------------- */
  const hScene = new THREE.Scene();
  hScene.background = new THREE.Color(0x0f1220);
  hScene.fog = new THREE.FogExp2(0x0f1220, 0.038);
  hScene.environment = envTex;
  hScene.environmentIntensity = 0.85;
  const hCam = new THREE.PerspectiveCamera(41, 16 / 9, 0.1, 80);

  const hHemi = new THREE.HemisphereLight(0x88b4ff, 0x1a1e30, 0.85);
  hScene.add(hHemi);
  const hKey = new THREE.DirectionalLight(0xfff0dd, 2.8);
  hKey.position.set(6, 8, 5);
  hScene.add(hKey);
  const hRim = new THREE.DirectionalLight(0x52e5ff, 1.8);
  hRim.position.set(-5, 4, -6);
  hScene.add(hRim);
  const hFill = new THREE.DirectionalLight(0xff8a3d, 0.9);
  hFill.position.set(-4, -1, 4);
  hScene.add(hFill);

  // Hangar turntable platform
  const turntable = new THREE.Group();
  const basePlate = new THREE.Mesh(
    new THREE.CylinderGeometry(1.9, 2.15, 0.14, 48),
    new THREE.MeshStandardMaterial({ color: 0x181c2c, metalness: 0.75, roughness: 0.32, bumpMap: metalTextures.bump, bumpScale: 0.008 })
  );
  basePlate.position.y = -0.62;
  turntable.add(basePlate);
  const innerRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.78, 0.025, 12, 64),
    new THREE.MeshStandardMaterial({ color: 0x5fe3da, emissive: 0x5fe3da, emissiveIntensity: 2.0, roughness: 0.2 })
  );
  innerRing.rotation.x = Math.PI / 2;
  innerRing.position.y = -0.54;
  turntable.add(innerRing);
  const outerRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.35, 0.015, 8, 64),
    new THREE.MeshStandardMaterial({ color: 0xffc845, emissive: 0xffc845, emissiveIntensity: 1.2, roughness: 0.2 })
  );
  outerRing.rotation.x = Math.PI / 2;
  outerRing.position.y = -0.68;
  turntable.add(outerRing);
  const hShadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 3.4),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.55, depthWrite: false })
  );
  hShadowPlane.rotation.x = -Math.PI / 2;
  hShadowPlane.position.y = -0.535;
  turntable.add(hShadowPlane);
  // Wide studio floor so nothing floats in void
  const studioFloor = new THREE.Mesh(
    new THREE.CircleGeometry(30, 48),
    new THREE.MeshStandardMaterial({ color: 0x0c0e18, roughness: 0.65, metalness: 0.45 })
  );
  studioFloor.rotation.x = -Math.PI / 2;
  studioFloor.position.y = -0.7;
  turntable.add(studioFloor);
  hScene.add(turntable);

  // Subtle hangar background grid rings
  const hRingGroup = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const gr = new THREE.Mesh(
      new THREE.TorusGeometry(4.5 + i * 2.2, 0.02, 8, 64),
      new THREE.MeshBasicMaterial({ color: i === 1 ? 0x5fe3da : 0x26304d, transparent: true, opacity: 0.22 - i * 0.05 })
    );
    gr.rotation.x = Math.PI / 2;
    gr.position.y = -0.68;
    hRingGroup.add(gr);
  }
  hScene.add(hRingGroup);

  /* ---------------- shared PBR material helpers ---------------- */
  const rgb = (arr, gain = 1) => new THREE.Color(arr[0] * gain, arr[1] * gain, arr[2] * gain);
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x161922, roughness: 0.55, metalness: 0.45, bumpMap: metalTextures.bump, bumpScale: 0.006 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x8e98a8, roughness: 0.24, metalness: 0.88, bumpMap: metalTextures.bump, bumpScale: 0.008 });
  const lensMat = new THREE.MeshPhysicalMaterial({ color: 0x0a2540, roughness: 0.06, metalness: 0.15, clearcoat: 1.0, clearcoatRoughness: 0.05 });
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x1c202a, roughness: 0.4, metalness: 0.5 });
  const bladeTipMat = new THREE.MeshStandardMaterial({ color: 0xffa624, emissive: 0xff7700, emissiveIntensity: 0.35, roughness: 0.35 });
  const rotorDiscMat = new THREE.MeshBasicMaterial({ color: 0xaad8ff, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false });
  const flashMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  function bodyMat(arr, opts = {}) {
    return new THREE.MeshPhysicalMaterial({
      color: rgb(arr),
      metalness: opts.metalness ?? 0.55,
      roughness: opts.roughness ?? 0.28,
      clearcoat: opts.clearcoat ?? 0.85,
      clearcoatRoughness: 0.14,
      bumpMap: metalTextures.bump,
      bumpScale: 0.005,
    });
  }
  function emitMat(arr, intensity = 2.0) {
    const c = Array.isArray(arr) ? rgb(arr) : new THREE.Color(arr);
    return new THREE.MeshStandardMaterial({
      color: c,
      emissive: c,
      emissiveIntensity: intensity,
      roughness: 0.2,
      metalness: 0.1,
    });
  }

  /* ---------------- reusable drone component builders ---------------- */
  const bladeGeo = new THREE.BoxGeometry(0.56, 0.012, 0.056);
  const tipGeo = new THREE.BoxGeometry(0.06, 0.014, 0.058);
  const discGeo = new THREE.CircleGeometry(0.30, 20);
  discGeo.rotateX(-Math.PI / 2);

  function makeRotorAssembly(r = 1) {
    const g = new THREE.Group();
    const b = new THREE.Mesh(bladeGeo, bladeMat);
    const t1 = new THREE.Mesh(tipGeo, bladeTipMat); t1.position.x = 0.26;
    const t2 = new THREE.Mesh(tipGeo, bladeTipMat); t2.position.x = -0.26;
    b.add(t1, t2);
    g.add(b);
    g.scale.setScalar(r);
    return g;
  }

  function addBeam(group, x0, z0, x1, z1, y, w, h, mat) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, len), mat);
    m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    m.rotation.y = Math.atan2(x1 - x0, z1 - z0);
    m.castShadow = !isSoftwareGl;
    group.add(m);
    return m;
  }

  function addBox(group, cx, cy, cz, sx, sy, sz, mat, ry = 0) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    m.position.set(cx, cy, cz);
    if (ry) m.rotation.y = ry;
    m.castShadow = !isSoftwareGl;
    group.add(m);
    return m;
  }

  function addCyl(group, x, y, z, r0, r1, h, seg, mat) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, h, seg), mat);
    m.position.set(x, y + h / 2, z);
    m.castShadow = !isSoftwareGl;
    group.add(m);
    return m;
  }

  function addSpike(group, x, y, z, w, h, len, mat) {
    const g = new THREE.ConeGeometry(Math.max(w, h) * 0.56, Math.abs(len), 4);
    g.rotateY(Math.PI / 4);
    g.rotateX(len > 0 ? -Math.PI / 2 : Math.PI / 2);
    g.scale(w / Math.max(w, h), h / Math.max(w, h), 1);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z - len / 2);
    m.castShadow = !isSoftwareGl;
    group.add(m);
    return m;
  }

  function addPlate(group, pts, y, th, mat) {
    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], -pts[0][1]);
    for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], -pts[i][1]);
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: th, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 1 });
    g.rotateX(-Math.PI / 2);
    g.translate(0, y - th / 2, 0);
    const m = new THREE.Mesh(g, mat);
    m.castShadow = !isSoftwareGl;
    group.add(m);
    return m;
  }

  function addGuard(group, x, y, z, R, mat) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(R, 0.025, 8, 24), mat);
    m.rotation.x = Math.PI / 2;
    m.position.set(x, y, z);
    group.add(m);
    return m;
  }

  function addRotorMount(rig, x, y, z, r = 1, motorMat = metalMat) {
    addCyl(rig.group, x, y - 0.05, z, 0.088 * r, 0.088 * r, 0.13, 14, motorMat);
    addCyl(rig.group, x, y + 0.08, z, 0.036 * r, 0.02 * r, 0.05, 8, darkMat);
    const blade = makeRotorAssembly(r);
    blade.position.set(x, y + 0.12, z);
    rig.group.add(blade);
    const disc = new THREE.Mesh(discGeo, rotorDiscMat);
    disc.scale.setScalar(r);
    disc.position.set(x, y + 0.116, z);
    rig.group.add(disc);
    rig.rotors.push(blade);
    rig.discs.push(disc);
  }

  /* ---------------- 6 distinct player drone PBR rigs ---------------- */
  function buildDroneRig(id, bArr, aArr, lArr, arms = 4) {
    const group = new THREE.Group();
    const rig = { group, rotors: [], discs: [], thrusters: [], coreMats: [], meshes: [] };
    const bMat = bodyMat(bArr);
    const aMat = bodyMat(aArr, { metalness: 0.72, roughness: 0.22 });
    const lMat = emitMat(lArr, 2.3);
    rig.coreMats.push(lMat);

    const addThruster = (x, y, z, r = 0.09, len = 0.65) => {
      const cg = new THREE.ConeGeometry(r, len, 12, 1, true);
      cg.rotateX(Math.PI / 2);
      cg.translate(0, 0, len / 2);
      const cm = new THREE.MeshBasicMaterial({
        color: rgb(lArr),
        transparent: true,
        opacity: 0.68,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const cone = new THREE.Mesh(cg, cm);
      cone.position.set(x, y, z);
      group.add(cone);
      rig.thrusters.push(cone);
    };

    if (id === 'vanguard') {
      // Classic 4-rotor camera quadcopter
      addBox(group, 0, 0, 0, 0.36, 0.14, 0.50, bMat);
      addCyl(group, 0, 0.07, 0, 0.20, 0.08, 0.12, 16, bMat);
      addBox(group, 0, 0.20, 0, 0.10, 0.032, 0.16, aMat);
      addSpike(group, 0, 0, -0.25, 0.36, 0.14, 0.16, bMat);
      addBox(group, 0, -0.13, -0.24, 0.18, 0.14, 0.14, darkMat);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.04, 16), lensMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(0, -0.13, -0.32);
      group.add(lens);
      for (const x of [-1, 1]) for (const z of [-1, 1]) {
        addBeam(group, x * 0.1, z * 0.14, x * 0.52, z * 0.49, 0, 0.08, 0.055, darkMat);
        addRotorMount(rig, x * 0.52, 0, z * 0.49, 1.0);
        addBox(group, x * 0.52, -0.075, z * 0.49, 0.085, 0.05, 0.085, z < 0 ? lMat : aMat);
      }
      for (const s of [-1, 1]) {
        addBox(group, s * 0.19, -0.19, 0, 0.032, 0.22, 0.032, darkMat);
        addBox(group, s * 0.23, -0.30, 0, 0.038, 0.038, 0.58, darkMat);
      }
      addThruster(-0.1, 0, 0.26, 0.07, 0.55);
      addThruster(0.1, 0, 0.26, 0.07, 0.55);
    } else if (id === 'solar_viper') {
      // Needle-nosed tricopter racing dart
      addBox(group, 0, 0, 0, 0.21, 0.13, 0.82, bMat);
      addSpike(group, 0, 0, -0.41, 0.21, 0.13, 0.64, aMat);
      addSpike(group, 0, 0, 0.41, 0.21, 0.13, -0.18, bMat);
      addSpike(group, 0, 0.068, 0.08, 0.15, 0.09, 0.36, lensMat);
      addBox(group, 0, 0.095, 0.22, 0.14, 0.075, 0.22, lensMat);
      for (const s of [-1, 1]) {
        addBeam(group, s * 0.08, 0.08, s * 0.68, -0.2, 0, 0.072, 0.048, darkMat);
        addRotorMount(rig, s * 0.68, 0, -0.2, 1.18, aMat);
        addBox(group, s * 0.68, -0.08, -0.2, 0.095, 0.05, 0.095, lMat);
        addBeam(group, s * 0.09, 0.28, s * 0.38, 0.64, 0.05, 0.12, 0.026, aMat);
        addBox(group, s * 0.15, 0.18, 0.36, 0.032, 0.25, 0.19, bMat, s * 0.25);
        addBox(group, s * 0.14, -0.13, -0.12, 0.03, 0.18, 0.03, darkMat);
        addBox(group, s * 0.15, -0.22, -0.02, 0.032, 0.032, 0.42, darkMat);
      }
      addBeam(group, 0, 0.34, 0, 0.74, 0, 0.062, 0.048, darkMat);
      addRotorMount(rig, 0, 0, 0.75, 1.05, aMat);
      addBox(group, 0, -0.08, 0.75, 0.09, 0.05, 0.09, lMat);
      addBox(group, 0, 0, 0.46, 0.11, 0.08, 0.06, lMat);
      addThruster(0, 0, 0.48, 0.09, 0.72);
    } else if (id === 'neon_phantom') {
      // Forward-swept flying wing with 4 ducted glowing fans
      const pMat = bodyMat([0.11, 0.04, 0.22], { metalness: 0.72, roughness: 0.22 });
      for (const s of [-1, 1]) {
        addPlate(group, [[0, -0.2], [s * 1.18, -0.74], [s * 1.14, -0.38], [s * 0.16, 0.4], [0, 0.34]], 0, 0.075, bMat);
        addBeam(group, s * 0.05, -0.2, s * 1.16, -0.70, 0.048, 0.038, 0.028, lMat);
        addBeam(group, s * 0.2, 0.38, s * 1.10, -0.34, 0.048, 0.024, 0.022, aMat);
        for (const [x, z, r] of [[0.64, -0.26, 0.8], [0.25, 0.18, 0.7]]) {
          addRotorMount(rig, s * x, 0.03, z, r, darkMat);
          addGuard(group, s * x, 0.10, z, 0.31 * r, emitMat(aArr, 1.8));
        }
        addBox(group, s * 1.14, 0.12, -0.58, 0.038, 0.25, 0.22, aMat);
        addBox(group, s * 0.14, -0.13, 0.24, 0.028, 0.18, 0.22, pMat);
      }
      addBox(group, 0, 0.06, 0.02, 0.31, 0.11, 0.50, pMat);
      addSpike(group, 0, 0.06, -0.23, 0.31, 0.11, 0.38, pMat);
      addBox(group, 0, 0.125, -0.02, 0.14, 0.042, 0.26, lMat);
      addThruster(-0.22, 0.02, 0.36, 0.08, 0.65);
      addThruster(0.22, 0.02, 0.36, 0.08, 0.65);
    } else if (id === 'frost_edge') {
      // Twin-boom six-rotor armored gunship
      const steel = bodyMat([0.24, 0.34, 0.48], { metalness: 0.78, roughness: 0.28 });
      addBox(group, 0, 0, 0, 0.54, 0.25, 0.68, bMat);
      addBox(group, 0, 0.16, 0.02, 0.35, 0.11, 0.42, aMat);
      addSpike(group, 0, 0, -0.34, 0.54, 0.25, 0.22, steel);
      addBox(group, 0, 0.22, -0.08, 0.22, 0.05, 0.16, lensMat);
      // cryo cannon barrel
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.064, 0.68, 12), metalMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, -0.16, -0.31);
      group.add(barrel);
      addBox(group, 0, -0.16, -0.65, 0.15, 0.15, 0.08, lMat);
      for (const s of [-1, 1]) {
        addBox(group, s * 0.38, 0, 0.05, 0.18, 0.18, 1.52, steel);
        addSpike(group, s * 0.38, 0, -0.71, 0.18, 0.18, 0.24, aMat);
        addBox(group, s * 0.38, 0, 0.83, 0.12, 0.12, 0.06, lMat);
        addBox(group, s * 0.38, 0.25, 0.72, 0.044, 0.35, 0.25, aMat);
        for (const [x, z] of [[0.79, -0.58], [0.92, 0.02], [0.79, 0.62]]) {
          addBeam(group, s * 0.38, z * 0.75, s * x, z, 0.02, 0.09, 0.07, darkMat);
          addRotorMount(rig, s * x, 0.03, z, 0.92, bMat);
          addGuard(group, s * x, 0.10, z, 0.30, bMat);
        }
        addBox(group, s * 0.38, -0.19, -0.3, 0.05, 0.22, 0.06, darkMat);
        addBox(group, s * 0.38, -0.19, 0.4, 0.05, 0.22, 0.06, darkMat);
        addBox(group, s * 0.40, -0.31, 0.05, 0.11, 0.05, 1.12, steel);
        addThruster(s * 0.38, 0, 0.84, 0.095, 0.65);
      }
      addBox(group, 0, 0.42, 0.74, 0.80, 0.038, 0.19, bMat);
    } else if (id === 'venom_pulse') {
      // Crescent five-rotor raider with glowing plasma core
      const altMat = bodyMat([0.05, 0.16, 0.09], { metalness: 0.68, roughness: 0.28 });
      const N = 14, A = 2.15;
      const pt = (i, r) => { const a = -A + (2 * A * i) / N; return [Math.sin(a) * r, Math.cos(a) * r * 0.78]; };
      for (let i = 0; i < N; i++) {
        const t = Math.abs(i + 0.5 - N / 2) / (N / 2), w = 0.26 - t * 0.15;
        addPlate(group, [pt(i, 0.86 + w / 2), pt(i + 1, 0.86 + w / 2), pt(i + 1, 0.86 - w / 2), pt(i, 0.86 - w / 2)], 0, 0.1 - t * 0.04, i % 2 ? bMat : altMat);
        const u = pt(i, 0.86), v = pt(i + 1, 0.86);
        addBeam(group, u[0], u[1], v[0], v[1], 0.068, 0.032, 0.024, lMat);
      }
      for (const i of [0, N]) {
        const [x, z] = pt(i, 0.86);
        addSpike(group, x, 0, z, 0.11, 0.065, 0.28, aMat);
      }
      for (const i of [0, 3.5, 7, 10.5, 14]) {
        const [x, z] = pt(i, 0.86);
        addRotorMount(rig, x, 0.07, z, 0.9, aMat);
        addBeam(group, x * 0.25, z * 0.25, x, z, -0.02, 0.062, 0.042, darkMat);
      }
      addCyl(group, 0, -0.08, 0, 0.14, 0.25, 0.10, 14, bMat);
      addCyl(group, 0, 0.02, 0, 0.25, 0.10, 0.14, 14, aMat);
      // glowing plasma core orb suspended between horns
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 1), lMat);
      core.position.set(0, 0.02, -0.34);
      group.add(core);
      addBox(group, 0, -0.02, -0.17, 0.08, 0.04, 0.22, metalMat);
      for (const s of [-1, 1]) {
        addBox(group, s * 0.17, -0.17, 0.04, 0.032, 0.2, 0.032, darkMat);
        addBox(group, s * 0.19, -0.27, 0.04, 0.038, 0.038, 0.42, darkMat);
      }
      addThruster(0, 0.02, 0.68, 0.1, 0.7);
    } else if (id === 'crimson_apex') {
      // Stacked 8-rotor prototype interceptor
      addBox(group, 0, 0, 0.05, 0.34, 0.21, 0.68, bMat);
      addSpike(group, 0, 0, -0.29, 0.34, 0.21, 0.58, bMat);
      addSpike(group, 0, 0, -0.74, 0.07, 0.055, 0.32, aMat);
      addBox(group, 0, 0.125, -0.02, 0.17, 0.055, 0.36, aMat);
      addSpike(group, 0, 0.145, -0.2, 0.17, 0.045, 0.24, lensMat);
      for (const x of [-1, 1]) {
        addBox(group, x * 0.095, 0, 0.42, 0.105, 0.105, 0.085, lMat);
        addThruster(x * 0.10, 0, 0.45, 0.09, 0.78);
        for (const z of [-1, 1]) {
          addBeam(group, x * 0.12, z * 0.18, x * 0.68, z * 0.62, 0, 0.13, 0.082, bMat);
          addBeam(group, x * 0.2, z * 0.24, x * 0.62, z * 0.57, 0.052, 0.042, 0.026, aMat);
          addRotorMount(rig, x * 0.68, 0.05, z * 0.62, 1.06, aMat);
          addRotorMount(rig, x * 0.68, -0.24, z * 0.62, 1.06, darkMat);
          addBox(group, x * 0.30, 0.26, z * 0.30, 0.042, 0.42, 0.21, aMat, x * z * 0.75);
          addBox(group, x * 0.30, 0.48, z * 0.30, 0.058, 0.052, 0.12, lMat, x * z * 0.75);
        }
        addBox(group, x * 0.22, -0.30, 0.04, 0.042, 0.42, 0.052, darkMat);
        addBox(group, x * 0.26, -0.50, 0.04, 0.048, 0.048, 0.72, darkMat);
      }
    } else {
      // Generic enemy / boss multi-rotor gunship
      addBox(group, 0, 0, 0.02, 0.38, 0.14, 0.54, bMat);
      addBox(group, 0, 0.09, 0.04, 0.26, 0.075, 0.36, darkMat);
      addBox(group, 0, 0.14, 0.08, 0.18, 0.032, 0.22, aMat);
      addBox(group, 0, 0.02, -0.30, 0.24, 0.10, 0.16, bMat);
      addBox(group, 0, -0.11, -0.27, 0.16, 0.13, 0.13, darkMat);
      addBox(group, 0, -0.11, -0.35, 0.09, 0.09, 0.035, lMat);
      addBox(group, 0, -0.09, 0.02, 0.22, 0.06, 0.26, metalMat);
      for (let i = 0; i < arms; i++) {
        const a = ((i + 0.5) / arms) * Math.PI * 2;
        const x = Math.sin(a) * 0.62, z = Math.cos(a) * 0.62;
        addBeam(group, 0, 0, x, z, 0, 0.08, 0.055, darkMat);
        addRotorMount(rig, x, 0, z, arms >= 8 ? 0.92 : 1.0, metalMat);
        addBox(group, x, -0.08, z, 0.085, 0.05, 0.085, z < 0 ? lMat : aMat);
      }
      for (const s of [-1, 1]) {
        addBox(group, s * 0.21, -0.20, 0.02, 0.032, 0.20, 0.032, darkMat);
        addBox(group, s * 0.25, -0.30, 0.02, 0.038, 0.038, 0.54, darkMat);
        addBox(group, s * 0.12, -0.06, -0.44, 0.036, 0.036, 0.28, metalMat);
      }
    }

    // cache original materials for damage-flash swap
    group.traverse((c) => {
      if (c.isMesh && !rig.discs.includes(c) && !rig.thrusters.includes(c)) {
        rig.meshes.push({ mesh: c, mat: c.material });
      }
    });
    return rig;
  }

  /* Enemy turret model */
  function buildTurretRig() {
    const group = new THREE.Group();
    const baseMat = bodyMat([0.24, 0.19, 0.15], { metalness: 0.6, roughness: 0.55 });
    const headMat = bodyMat([0.36, 0.28, 0.22], { metalness: 0.72, roughness: 0.35 });
    const eyeMat = emitMat(0xff3d18, 2.5);
    addCyl(group, 0, -1.65, 0, 1.55, 1.25, 0.72, 12, baseMat);
    addCyl(group, 0, -0.93, 0, 0.52, 0.52, 0.78, 10, darkMat);
    addCyl(group, 0, -0.15, 0, 1.05, 0.58, 0.82, 12, headMat);
    for (const s of [-0.36, 0.36]) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 1.65, 10), metalMat);
      bar.rotation.x = Math.PI / 2;
      bar.position.set(s, 0.16, -1.02);
      group.add(bar);
    }
    addBox(group, 0, 0.74, 0, 0.34, 0.22, 0.34, eyeMat);
    const meshes = [];
    group.traverse((c) => { if (c.isMesh) meshes.push({ mesh: c, mat: c.material }); });
    return { group, rotors: [], discs: [], thrusters: [], meshes };
  }

  /* Cache player rigs (one for gameplay, one for hangar) */
  const playerRigCache = new Map();
  const hangarRigCache = new Map();
  function getPlayerRig(k, forHangar = false) {
    const cache = forHangar ? hangarRigCache : playerRigCache;
    let rig = cache.get(k.id);
    if (!rig) {
      rig = buildDroneRig(k.id, k.body, k.accent, k.laser, k.arms);
      cache.set(k.id, rig);
    }
    return rig;
  }

  /* ---------------- dynamic world chunk generator ---------------- */
  function terrainHeight(w, x, d) {
    const a = Math.abs(x);
    if (w === 0) {
      const side = sm(15, 34, a), m = fbm(x * 0.022 + 3, d * 0.018, 4);
      return fbm(x * 0.07, d * 0.07, 3) * 1.3 * sm(8, 16, a) + side * (sm(0.42, 0.48, m) * 13 + sm(0.55, 0.59, m) * 12 + sm(0.66, 0.69, m) * 9 + fbm(x * 0.09, d * 0.09, 3) * 3);
    }
    if (w === 1) return 0;
    if (w === 2) {
      const rg = 1 - Math.abs(fbm(x * 0.014, d * 0.011, 5) * 2 - 1);
      return fbm(x * 0.06, d * 0.06, 3) * 1.6 * sm(8, 16, a) + sm(15, 75, a) * (Math.pow(rg, 3) * 52 + a * 0.12);
    }
    if (w === 3) return sm(22, 60, a) * (fbm(x * 0.02, d * 0.016, 4) * 24 - 5);
    let h = fbm(x * 0.05, d * 0.05, 3) * 2 * sm(6, 14, a) + sm(30, 120, a) * fbm(x * 0.02, d * 0.02, 4) * 26;
    const cs = 34, ix = Math.floor(x / cs), id = Math.floor(d / cs);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const gx = ix + i, gd = id + j, r = 4 + hash(gx, gd + 91) * 10;
      const cx = (gx + hash(gx, gd)) * cs, cd = (gd + hash(gd, gx + 7)) * cs;
      const q = Math.hypot(x - cx, d - cd) / r;
      if (q < 1.5) h += q < 1 ? -(1 - q * q) * r * 0.22 + q * q * q * q * r * 0.12 : r * 0.12 * (1.5 - q) * 2;
    }
    return h;
  }

  /* Shared prop materials per world (minimal allocations) */
  const desertRockA = new THREE.MeshStandardMaterial({ color: 0xa24622, roughness: 0.9, metalness: 0.05, bumpMap: terrainBumpTex, bumpScale: 0.4 });
  const desertRockB = new THREE.MeshStandardMaterial({ color: 0x762b12, roughness: 0.92, metalness: 0.05, bumpMap: terrainBumpTex, bumpScale: 0.4 });
  const cactusMat = new THREE.MeshStandardMaterial({ color: 0x265924, roughness: 0.8 });
  const snowPineMat = new THREE.MeshStandardMaterial({ color: 0x103025, roughness: 0.85 });
  const snowCapMat = new THREE.MeshStandardMaterial({ color: 0xe3ecf7, roughness: 0.65, metalness: 0.05 });
  const iceSpireMat = new THREE.MeshPhysicalMaterial({ color: 0x62b8f5, roughness: 0.15, metalness: 0.1, transmission: isSoftwareGl ? 0 : 0.45, transparent: true, opacity: isSoftwareGl ? 0.78 : 0.92, ior: 1.33, clearcoat: 0.9 });
  const treeBarkMat = new THREE.MeshStandardMaterial({ color: 0x4b2f1d, roughness: 0.95 });
  const treeLeafMat = new THREE.MeshStandardMaterial({ color: 0x2d6b24, roughness: 0.85 });
  const villaWallMat = new THREE.MeshStandardMaterial({ color: 0xc29874, roughness: 0.82 });
  const villaRoofMat = new THREE.MeshStandardMaterial({ color: 0x99341d, roughness: 0.75 });
  const gantryRedMat = new THREE.MeshStandardMaterial({ color: 0xbb2b18, roughness: 0.42, metalness: 0.55 });
  const gantrySignMat = new THREE.MeshStandardMaterial({ color: 0x0b4a26, roughness: 0.45, emissive: 0x063018, emissiveIntensity: 0.4 });
  const lampPoleMat = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.45, metalness: 0.7 });
  const lampGlowMat = emitMat(0xffdf99, 2.2);
  const spaceObsidianMat = new THREE.MeshStandardMaterial({ color: 0x181726, roughness: 0.35, metalness: 0.78 });
  const spaceRockMat = new THREE.MeshStandardMaterial({ color: 0x342f42, roughness: 0.88, metalness: 0.22, bumpMap: terrainBumpTex, bumpScale: 0.3 });
  const spaceGlowMat = emitMat(0x2effc4, 2.4);
  const neonPalette = [emitMat(0x22f0ff, 2.1), emitMat(0xff2cc8, 2.1), emitMat(0xffaa22, 2.0)];
  const neonBeaconMat = emitMat(0xff2626, 2.6);
  const cityTowerMat = new THREE.MeshStandardMaterial({
    color: 0x4b5575,
    map: cityFacadeTex.map,
    emissive: 0xffffff,
    emissiveMap: cityFacadeTex.emissiveMap,
    emissiveIntensity: 1.5,
    roughness: 0.28,
    metalness: 0.72,
  });

  const terrainMats = [0, 1, 2, 3, 4].map((w) =>
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: worldGroundTex[w],
      bumpMap: w === 1 ? null : terrainBumpTex,
      bumpScale: w === 0 ? 0.5 : w === 2 ? 0.3 : 0.35,
      roughness: w === 1 ? 0.42 : w === 2 ? 0.62 : w === 4 ? 0.82 : 0.9,
      metalness: w === 1 ? 0.35 : w === 2 ? 0.08 : 0.05,
    })
  );

  const roadOverlayMats = {
    1: new THREE.MeshStandardMaterial({ map: neonRoadTex.map, emissive: 0xffffff, emissiveMap: neonRoadTex.emissiveMap, emissiveIntensity: 1.3, roughnessMap: neonRoadTex.roughnessMap, roughness: 0.65, metalness: 0.35 }),
    3: new THREE.MeshStandardMaterial({ map: hwyRoadTex.map, roughnessMap: hwyRoadTex.roughnessMap, roughness: 0.85, metalness: 0.08 }),
  };

  /* Build one terrain + props corridor chunk */
  const chunks = new Map();
  let curWorld = -1;
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const xsGrid = [];
  for (let i = -30; i <= 30; i++) {
    const t = i / 30;
    xsGrid.push(Math.sign(t) * (Math.abs(t) * 52 + Math.pow(Math.abs(t), 3) * 145));
  }
  const NZ = 30;

  function buildChunk(w, idx) {
    const grp = new THREE.Group();
    const solids = [];
    const d0 = idx * L;
    let s = (idx + 1000) * 7919 + w * 104729;
    const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647);
    rnd(); rnd();

    // 1. Heightfield terrain BufferGeometry with vertex colors
    const nx = xsGrid.length;
    const posArr = new Float32Array(nx * (NZ + 1) * 3);
    const uvArr = new Float32Array(nx * (NZ + 1) * 2);
    const colArr = new Float32Array(nx * (NZ + 1) * 3);
    const indices = [];

    for (let j = 0; j <= NZ; j++) {
      const zLocal = -(j * L) / NZ;
      const d = d0 + (j * L) / NZ;
      for (let i = 0; i < nx; i++) {
        const x = xsGrid[i];
        const h = terrainHeight(w, x, d);
        const vi = j * nx + i;
        posArr[vi * 3] = x;
        posArr[vi * 3 + 1] = h;
        posArr[vi * 3 + 2] = zLocal;
        uvArr[vi * 2] = (x + CHUNK_WIDTH * 0.5) / 64;
        uvArr[vi * 2 + 1] = d / 64;

        // world-themed altitude/corridor shading
        if (w === 0) {
          const rock = sm(1.5, 11, h);
          const band = 0.85 + 0.15 * Math.sin(h * 1.4);
          colArr[vi * 3] = lerp(1.0, 0.72 * band, rock);
          colArr[vi * 3 + 1] = lerp(0.92, 0.44 * band, rock);
          colArr[vi * 3 + 2] = lerp(0.84, 0.30 * band, rock);
        } else if (w === 1) {
          colArr[vi * 3] = 0.55; colArr[vi * 3 + 1] = 0.52; colArr[vi * 3 + 2] = 0.7;
        } else if (w === 2) {
          const rock = sm(8, 28, h);
          const river = Math.abs(x + Math.sin(d * 0.02) * 5.5) < 4.2 && h < 2.2 ? 1 : 0;
          colArr[vi * 3] = river ? 0.32 : lerp(1.0, 0.25, rock);
          colArr[vi * 3 + 1] = river ? 0.65 : lerp(1.0, 0.27, rock);
          colArr[vi * 3 + 2] = river ? 0.92 : lerp(1.05, 0.33, rock);
        } else if (w === 3) {
          colArr[vi * 3] = Math.abs(x) < 13 ? 0.55 : 0.92;
          colArr[vi * 3 + 1] = Math.abs(x) < 13 ? 0.53 : 1.0;
          colArr[vi * 3 + 2] = Math.abs(x) < 13 ? 0.52 : 0.88;
        } else {
          const rim = sm(3, 18, h);
          colArr[vi * 3] = lerp(0.76, 1.0, rim);
          colArr[vi * 3 + 1] = lerp(0.72, 0.88, rim);
          colArr[vi * 3 + 2] = lerp(0.95, 1.12, rim);
        }
      }
    }
    for (let j = 0; j < NZ; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, e = c + 1;
      indices.push(a, b, c, b, e, c);
    }
    const tGeo = new THREE.BufferGeometry();
    tGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    tGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
    tGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    tGeo.setIndex(indices);
    tGeo.computeVertexNormals();
    const terrain = new THREE.Mesh(tGeo, terrainMats[w]);
    terrain.receiveShadow = !isSoftwareGl;
    grp.add(terrain);

    // 2. Smooth road overlay for Neon City & Sky Roadways
    if (w === 1 || w === 3) {
      const rGeo = new THREE.PlaneGeometry(w === 1 ? 20.5 : 22.0, L + 0.2);
      rGeo.rotateX(-Math.PI / 2);
      const road = new THREE.Mesh(rGeo, roadOverlayMats[w]);
      road.position.set(0, 0.08, -L / 2);
      road.receiveShadow = !isSoftwareGl;
      grp.add(road);
    }
    // Deep space luminous lane guide rails
    if (w === 4) {
      for (const side of [-1, 1]) {
        for (let z = 6; z < L; z += 14) {
          const strip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 6.5), spaceGlowMat);
          strip.position.set(side * 11, 0.15, -z);
          grp.add(strip);
        }
      }
    }

    // 3. Corridor props & landmarks
    const addSolid = (x0, x1, z0, z1, top) => solids.push({ x0, x1, d0: d0 + z0, d1: d0 + z1, top: top + GY, cool: 0 });
    const hAt = (d, x) => terrainHeight(w, x, d0 + d);

    for (let side = -1; side <= 1; side += 2) {
      for (let d = rnd() * 10; d < L; d += 10 + rnd() * 9.5) {
        const inner = 11.2 + rnd() * 5.2;
        if (w === 0) {
          const kind = rnd();
          if (kind < 0.44) {
            const r = 1.7 + rnd() * 2.2, h = 6 + rnd() * 12, x = side * (inner + r);
            let y = -0.4, rr = r;
            for (let k = 0; k < 4; k++) {
              const tier = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.84, rr, h / 4 + 0.18, 9), k % 2 ? desertRockB : desertRockA);
              tier.position.set(x, y + h / 8, -d);
              tier.rotation.y = rnd() * 3.14;
              tier.castShadow = !isSoftwareGl;
              tier.receiveShadow = !isSoftwareGl;
              grp.add(tier);
              y += h / 4;
              rr *= 0.86;
            }
            addSolid(x - r * 0.85, x + r * 0.85, d - r, d + r, h);
          } else if (kind < 0.84) {
            const h = 2.4 + rnd() * 3.2, x = side * (inner + 0.6), y = hAt(d, x) - 0.3;
            const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, h, 8), cactusMat);
            trunk.position.set(x, y + h / 2, -d);
            trunk.castShadow = !isSoftwareGl;
            grp.add(trunk);
            for (const k of [-1, 1]) if (rnd() < 0.8) {
              const by = y + h * (0.35 + rnd() * 0.25);
              const armH = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.32, 0.32), cactusMat);
              armH.position.set(x + k * 0.55, by, -d);
              const armV = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.24, h * 0.3, 8), cactusMat);
              armV.position.set(x + k * 1.05, by + h * 0.12, -d);
              grp.add(armH, armV);
            }
            addSolid(x - 0.5, x + 0.5, d - 0.5, d + 0.5, y + h);
          } else {
            const r = 0.7 + rnd() * 1.5, x = side * (inner + r);
            const boulder = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), desertRockB);
            boulder.position.set(x, hAt(d, x) + r * 0.3, -d);
            boulder.scale.set(1.2, 0.85, 1.1);
            boulder.castShadow = !isSoftwareGl;
            grp.add(boulder);
          }
        } else if (w === 1) {
          const wd = 7.5 + rnd() * 7.5, dp = 7.5 + rnd() * 5.5, h = 10 + Math.pow(rnd(), 1.8) * 32;
          const x = side * (inner + 1.5 + wd / 2);
          const nMat = neonPalette[(rnd() * 3) | 0];
          const bld = new THREE.Mesh(new THREE.BoxGeometry(wd, h, dp), cityTowerMat);
          bld.position.set(x, h / 2, -d);
          bld.castShadow = !isSoftwareGl;
          bld.receiveShadow = !isSoftwareGl;
          grp.add(bld);
          const crown = new THREE.Mesh(new THREE.BoxGeometry(wd + 0.35, 0.42, dp + 0.35), nMat);
          crown.position.set(x, h + 0.2, -d);
          grp.add(crown);
          if (rnd() < 0.6) {
            const sign = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.8 + rnd() * 4.5, 1.2 + rnd() * 1.4), nMat);
            sign.position.set(x - side * (wd / 2 + 0.2), 4 + rnd() * Math.max(2, h - 8), -d);
            grp.add(sign);
          }
          if (h > 24) {
            const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.22, 6.5, 6), metalMat);
            spire.position.set(x, h + 3.25, -d);
            const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), neonBeaconMat);
            beacon.position.set(x, h + 6.6, -d);
            grp.add(spire, beacon);
          }
          addSolid(x - wd / 2, x + wd / 2, d - dp / 2, d + dp / 2, h);
        } else if (w === 2) {
          if (rnd() < 0.72) {
            const h = 4.5 + rnd() * 7.5, r = h * 0.27, x = side * (inner + r), y = hAt(d, x) - 0.35;
            const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, h * 0.32, 6), treeBarkMat);
            trunk.position.set(x, y + h * 0.16, -d);
            grp.add(trunk);
            for (let l = 0; l < 3; l++) {
              const yy = y + h * (0.2 + l * 0.23), rr = r * (1 - l * 0.22);
              const cone = new THREE.Mesh(new THREE.ConeGeometry(rr, h * 0.4, 9), snowPineMat);
              cone.position.set(x, yy + h * 0.2, -d);
              cone.castShadow = !isSoftwareGl;
              const cap = new THREE.Mesh(new THREE.ConeGeometry(rr * 0.56, h * 0.21, 9), snowCapMat);
              cap.position.set(x, yy + h * 0.31, -d);
              grp.add(cone, cap);
            }
            addSolid(x - r * 0.55, x + r * 0.55, d - r * 0.55, d + r * 0.55, y + h);
          } else {
            const h = 3.5 + rnd() * 8.5, r = 1.0 + rnd() * 1.7, x = side * (inner + r);
            const spire = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), iceSpireMat);
            spire.position.set(x, h / 2 - 0.4, -d);
            spire.rotation.y = rnd() * 3.14;
            grp.add(spire);
            addSolid(x - r * 0.7, x + r * 0.7, d - r, d + r, h);
          }
        } else if (w === 3) {
          const k = rnd();
          if (k < 0.32) {
            const x = side * (inner + 0.3);
            const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 6.8, 8), lampPoleMat);
            pole.position.set(x, 3.4, -d);
            const arm = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.16, 0.22), lampPoleMat);
            arm.position.set(x - side * 1.05, 6.7, -d);
            const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.16, 0.44), lampGlowMat);
            bulb.position.set(x - side * 1.95, 6.55, -d);
            grp.add(pole, arm, bulb);
            addSolid(x - 0.3, x + 0.3, d - 0.3, d + 0.3, 6.7);
          } else if (k < 0.74) {
            const x = side * (inner + 2.2 + rnd() * 6), h = 3.0 + rnd() * 3.4, y = hAt(d, x) - 0.2;
            const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, h * 0.45, 7), treeBarkMat);
            trunk.position.set(x, y + h * 0.22, -d);
            const crown1 = new THREE.Mesh(new THREE.DodecahedronGeometry(h * 0.38, 1), treeLeafMat);
            crown1.position.set(x, y + h * 0.62, -d);
            crown1.castShadow = !isSoftwareGl;
            grp.add(trunk, crown1);
            addSolid(x - h * 0.3, x + h * 0.3, d - h * 0.3, d + h * 0.3, y + h);
          } else {
            const wd = 5.5 + rnd() * 5, h = 3.5 + rnd() * 8.5, x = side * (inner + 5 + wd / 2);
            const house = new THREE.Mesh(new THREE.BoxGeometry(wd, h, 6.2), villaWallMat);
            house.position.set(x, h / 2, -d);
            house.castShadow = !isSoftwareGl;
            const roof = new THREE.Mesh(new THREE.BoxGeometry(wd + 0.5, 0.48, 6.7), villaRoofMat);
            roof.position.set(x, h + 0.24, -d);
            grp.add(house, roof);
            addSolid(x - wd / 2, x + wd / 2, d - 3.1, d + 3.1, h);
          }
        } else {
          const k = rnd();
          if (k < 0.36) {
            const h = 5.5 + rnd() * 10, x = side * (inner + 1.1), y = hAt(d, x) - 0.5;
            const mono = new THREE.Mesh(new THREE.BoxGeometry(1.5, h, 1.5), spaceObsidianMat);
            mono.position.set(x, y + h / 2, -d);
            mono.rotation.y = rnd();
            const cry = new THREE.Mesh(new THREE.OctahedronGeometry(0.65, 0), spaceGlowMat);
            cry.position.set(x, y + h + 0.85, -d);
            grp.add(mono, cry);
            addSolid(x - 0.8, x + 0.8, d - 0.8, d + 0.8, y + h);
          } else if (k < 0.68) {
            const r = 1.0 + rnd() * 2.2, x = side * (inner + r);
            const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), spaceRockMat);
            rock.position.set(x, hAt(d, x) + r * 0.3, -d);
            grp.add(rock);
          } else {
            const x = side * (12 + rnd() * 24), y = 7 + rnd() * 18, r = 1.2 + rnd() * 3.0;
            const ast = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), spaceRockMat);
            ast.position.set(x, y, -d);
            ast.rotation.set(rnd() * 3, rnd() * 3, 0);
            grp.add(ast);
          }
        }
      }
    }

    // Iconic overhead arches / bridges / gantries
    if (w === 0 && hash(idx, 5) < 0.34) {
      const d = L * 0.5;
      for (let i = 0; i <= 12; i++) {
        const a = (i / 12) * Math.PI;
        const seg = new THREE.Mesh(new THREE.DodecahedronGeometry(2.8, 0), i % 2 ? desertRockB : desertRockA);
        seg.position.set(Math.cos(a) * 17.5, Math.sin(a) * 15.5 - 1, -d);
        seg.scale.set(1.1, 0.9, 1.3);
        grp.add(seg);
      }
    }
    if (w === 1 && idx % 3 === 0) {
      const d = L * 0.6;
      const nMat = neonPalette[(idx + 1) % 3];
      for (const k of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.9, 12.5, 0.9), darkMat);
        p.position.set(k * 11.6, 6.25, -d);
        grp.add(p);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(24.2, 0.65, 1.0), nMat);
      beam.position.set(0, 12.5, -d);
      grp.add(beam);
    }
    if (w === 3 && idx % 2 === 0) {
      const d = L * 0.4;
      for (const k of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(1.0, 12.5, 1.0), gantryRedMat);
        p.position.set(k * 12.2, 6.25, -d);
        grp.add(p);
      }
      const bar = new THREE.Mesh(new THREE.BoxGeometry(25.4, 1.1, 1.1), gantryRedMat);
      bar.position.set(0, 12.2, -d);
      const sign = new THREE.Mesh(new THREE.BoxGeometry(9.6, 1.8, 0.25), gantrySignMat);
      sign.position.set(0, 11.0, -d + 0.35);
      grp.add(bar, sign);
    }

    return { group: grp, solids, terrain };
  }

  function disposeChunk(c) {
    worldGroup.remove(c.group);
    c.group.traverse((obj) => {
      if (obj.isMesh && obj.geometry) obj.geometry.dispose();
    });
  }

  function getChunk(w, i) {
    if (w !== curWorld) {
      for (const c of chunks.values()) disposeChunk(c);
      chunks.clear();
      curWorld = w;
    }
    let c = chunks.get(i);
    if (!c) {
      c = buildChunk(w, i);
      chunks.set(i, c);
      worldGroup.add(c.group);
    }
    return c;
  }

  function solidsNear(w, d) {
    const i = Math.floor(d / L);
    return [...getChunk(w, i).solids, ...getChunk(w, i + 1).solids, ...(i > 0 ? getChunk(w, i - 1).solids : [])];
  }

  /* ---------------- animated traffic cars (World 3) ---------------- */
  const trafficGroup = new THREE.Group();
  scene.add(trafficGroup);
  const carColors = [0xbf1f1f, 0x1e4ea8, 0xdfb11b, 0xcad0d6];
  const trafficCars = [];
  for (let k = 0; k < 12; k++) {
    const cg = new THREE.Group();
    const cm = new THREE.MeshPhysicalMaterial({ color: carColors[k % 4], metalness: 0.6, roughness: 0.28, clearcoat: 0.9 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.62, 3.9), cm);
    body.position.y = 0.58;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.52, 1.95), lensMat);
    cabin.position.set(0, 1.08, 0.2);
    cg.add(body, cabin);
    const tlMat = emitMat(0xff2818, 2.2);
    const hlMat = emitMat(0xfff2cc, 2.0);
    for (const x of [-0.62, 0.62]) {
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 0.08), tlMat); tl.position.set(x, 0.62, 1.95);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 0.08), hlMat); hl.position.set(x, 0.62, -1.95);
      cg.add(tl, hl);
    }
    const lane = [-7.8, -2.6, 2.6, 7.8][k % 4];
    cg.rotation.y = lane < 0 ? Math.PI : 0;
    trafficCars.push({ group: cg, lane, k });
    trafficGroup.add(cg);
  }

  /* ---------------- entity groups (pooled / dynamic) ---------------- */
  const actorGroup = new THREE.Group();
  scene.add(actorGroup);
  const activePlayerHolder = new THREE.Group();
  actorGroup.add(activePlayerHolder);
  let activePlayerSkinId = '';

  // Player Fresnel energy shield dome
  const shieldMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { color: { value: new THREE.Color(0x38d8ff) }, time: { value: 0 } },
    vertexShader: `
      varying vec3 vN, vV;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec3 vN, vV;
      uniform vec3 color;
      uniform float time;
      void main() {
        float fres = pow(1.0 - max(dot(vN, vV), 0.0), 2.2);
        float pulse = 0.78 + 0.22 * sin(time * 8.0);
        gl_FragColor = vec4(color * (0.4 + fres * 1.4), (0.14 + fres * 0.68) * pulse);
      }
    `,
  });
  const shieldDome = new THREE.Mesh(new THREE.SphereGeometry(2.35, 24, 18), shieldMat);
  shieldDome.visible = false;
  actorGroup.add(shieldDome);

  // EMP expanding shockwave ring
  const empRingMat = new THREE.MeshBasicMaterial({ color: 0x45f2ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const empRing = new THREE.Mesh(new THREE.TorusGeometry(1, 0.08, 12, 64), empRingMat);
  empRing.visible = false;
  actorGroup.add(empRing);

  // Player contact shadow on ground
  const pShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 3.2),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.42, depthWrite: false })
  );
  pShadow.rotation.x = -Math.PI / 2;
  pShadow.position.y = 0.11;
  scene.add(pShadow);

  // Enemy & wreck rig pools keyed by entity id
  const enemyRigMap = new Map();
  const enemyChargeMats = new Map();
  function createEnemyRig(e, w) {
    let rig;
    if (e.kind === 'turret') rig = buildTurretRig();
    else if (e.kind === 'boss') {
      const T = THEMES[w];
      const bCol = new THREE.Color(T.bossCol), aCol = new THREE.Color(T.bossAcc), lCol = new THREE.Color(T.bossLed);
      rig = buildDroneRig('boss', [bCol.r, bCol.g, bCol.b], [aCol.r, aCol.g, aCol.b], [lCol.r, lCol.g, lCol.b], 8);
      // Add boss weak-point glowing core marker
      const wk = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 1), emitMat(0xffd23f, 3.2));
      wk.visible = false;
      rig.weakMarker = wk;
      rig.group.add(wk);
    } else if (e.kind === 'interceptor') {
      rig = buildDroneRig('interceptor', [0.22, 0.09, 0.03], [1.0, 0.48, 0.04], [1.0, 0.65, 0.15], 6);
    } else {
      rig = buildDroneRig('scout', [0.16, 0.03, 0.04], [0.85, 0.08, 0.06], [1.0, 0.18, 0.1], 4);
    }
    // Ice-slow translucent overlay sphere
    const ice = new THREE.Mesh(
      new THREE.SphereGeometry(0.82, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0x7de8ff, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    ice.visible = false;
    rig.ice = ice;
    rig.group.add(ice);
    // Telegraph charge sphere
    const chMat = new THREE.MeshBasicMaterial({ color: 0xff3b1f, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const ch = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), chMat);
    ch.position.set(0, -0.05, -0.45);
    ch.visible = false;
    rig.chargeSphere = ch;
    rig.chargeMat = chMat;
    rig.group.add(ch);
    return rig;
  }

  // Obstacles pool
  const obstacleGroup = new THREE.Group();
  scene.add(obstacleGroup);
  const obsMatSolid = new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.45, metalness: 0.55 });
  const obsMatIce = new THREE.MeshPhysicalMaterial({ color: 0x52b6ff, roughness: 0.18, metalness: 0.15, clearcoat: 1.0 });
  const obsGlowMat = emitMat(0xff4a24, 2.5);
  const obsGeo = new THREE.BoxGeometry(1, 1, 1);
  const obsPool = [];
  function ensureObs(n) {
    while (obsPool.length < n) {
      const m = new THREE.Mesh(obsGeo, obsMatSolid);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.12, 0.12), obsGlowMat);
      strip.position.z = 0.48;
      m.add(strip);
      m.castShadow = !isSoftwareGl;
      m.visible = false;
      obsPool.push(m);
      obstacleGroup.add(m);
    }
  }

  // Power-up rings pool
  const puGroup = new THREE.Group();
  scene.add(puGroup);
  const puMats = {
    shield: emitMat(0x28c8ff, 2.4),
    rapid: emitMat(0xff5222, 2.4),
    magnet: emitMat(0xffcf26, 2.4),
  };
  const puPool = [];
  function ensurePu(n) {
    while (puPool.length < n) {
      const g = new THREE.Group();
      const outer = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.14, 10, 28), puMats.shield);
      const inner = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), puMats.shield);
      g.add(outer, inner);
      g.visible = false;
      puPool.push({ g, outer, inner });
      puGroup.add(g);
    }
  }

  // Projectiles pools (player bolts & enemy plasma orbs)
  const shotGroup = new THREE.Group();
  scene.add(shotGroup);
  const boltGeo = new THREE.CapsuleGeometry(0.095, 2.1, 4, 8);
  boltGeo.rotateX(Math.PI / 2);
  const boltMat = new THREE.MeshBasicMaterial({ color: 0x38e8ff });
  const orbGeo = new THREE.OctahedronGeometry(0.36, 1);
  const orbMat = emitMat(0xff4218, 2.8);
  const boltPool = [];
  const orbPool = [];
  function ensureBolts(n) {
    while (boltPool.length < n) {
      const m = new THREE.Mesh(boltGeo, boltMat);
      m.visible = false;
      boltPool.push(m);
      shotGroup.add(m);
    }
  }
  function ensureOrbs(n) {
    while (orbPool.length < n) {
      const m = new THREE.Mesh(orbGeo, orbMat);
      m.visible = false;
      orbPool.push(m);
      shotGroup.add(m);
    }
  }

  /* ---------------- pooled glow particle systems ---------------- */
  const MAX_ADD = 1200;
  const MAX_ALPHA = 600;
  function makeParticleSystem(maxCount, additive) {
    const pos = new Float32Array(maxCount * 3);
    const col = new Float32Array(maxCount * 3);
    const sz = new Float32Array(maxCount);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('size', new THREE.BufferAttribute(sz, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { map: { value: glowTex }, scale: { value: 360 } },
      vertexShader: `
        attribute float size;
        attribute vec3 color;
        varying vec3 vColor;
        uniform float scale;
        void main() {
          vColor = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(size * scale / max(-mv.z, 0.5), 1.0, 260.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D map;
        varying vec3 vColor;
        void main() {
          vec4 t = texture2D(map, gl_PointCoord);
          if (t.a < 0.02) discard;
          gl_FragColor = vec4(vColor * t.rgb, t.a);
        }
      `,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    scene.add(pts);
    return { pts, geo, mat, pos, col, sz, count: 0, maxCount };
  }
  const addPts = makeParticleSystem(MAX_ADD, true);
  const alphaPts = makeParticleSystem(MAX_ALPHA, false);

  function pushPt(sys, x, y, z, r, g, b, size) {
    if (sys.count >= sys.maxCount) return;
    const i = sys.count++;
    sys.pos[i * 3] = x; sys.pos[i * 3 + 1] = y; sys.pos[i * 3 + 2] = z;
    sys.col[i * 3] = r; sys.col[i * 3 + 1] = g; sys.col[i * 3 + 2] = b;
    sys.sz[i] = size;
  }
  function flushPt(sys) {
    sys.geo.setDrawRange(0, sys.count);
    sys.geo.attributes.position.needsUpdate = true;
    sys.geo.attributes.color.needsUpdate = true;
    sys.geo.attributes.size.needsUpdate = true;
  }

  // Ambient world particles (dust / rain / snow / stardust)
  const ambSeeds = [];
  for (let i = 0; i < 120; i++) ambSeeds.push([Math.random(), Math.random(), Math.random()]);

  /* ---------------- apply world theme ---------------- */
  let appliedTheme = -1;
  function applyTheme(w) {
    const T = THEMES[w];
    fog.color.copy(T.fogCol);
    fog.density = T.fogD;
    hemiLight.color.copy(T.hemiSky);
    hemiLight.groundColor.copy(T.hemiGnd);
    hemiLight.intensity = T.hemiInt;
    sunLight.color.copy(T.sunCol);
    sunLight.intensity = T.sunInt;
    rimLight.color.copy(T.rimCol);
    rimLight.intensity = T.rimInt;
    skyUniforms.sun.value.copy(T.sun);
    skyUniforms.sunCol.value.copy(T.sunCol);
    skyUniforms.zen.value.copy(T.zen);
    skyUniforms.hor.value.copy(T.hor);
    skyUniforms.amb.value.copy(T.hemiSky).multiplyScalar(0.5);
    skyUniforms.cloud.value = T.cloud;
    skyUniforms.theme.value = w;
    renderer.toneMappingExposure = T.exposure;
    scene.environmentIntensity = T.envInt;
    bloomPass.strength = T.bloomStr;
    bloomPass.threshold = T.bloomThr;
    appliedTheme = w;
  }

  /* ---------------- sizing helper ---------------- */
  let scaleRes = 1;
  let lastW = 0, lastH = 0;
  function ensureSize(W, H) {
    if (lastW !== W || lastH !== H) {
      lastW = W;
      lastH = H;
      renderer.setPixelRatio(1); // W, H already scaled by dpr
      renderer.setSize(W, H, false);
      composer.setSize(W, H);
      bloomPass.resolution.set(Math.max(1, W >> 1), Math.max(1, H >> 1));
    }
  }

  /* ---------------- main frame render ---------------- */
  function renderFrame(view, targetSize, skipBloom) {
    const high = P.hq;
    const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, high ? 2 : 1.25) * scaleRes;
    const W = targetSize ? targetSize[0] : Math.max(1, Math.round(APP.w * dpr));
    const H = targetSize ? targetSize[1] : Math.max(1, Math.round(APP.h * dpr));
    if (!targetSize) ensureSize(W, H);

    const G = view.game;
    const w = view.world;
    const T = THEMES[w];
    const t = performance.now() / 1000;
    const p = G ? G.p : null;
    const dist = G ? G.dist : view.dist;
    const asp = W / H;
    const fovDeg = (asp < 1 ? 78 : 58) + (p ? p.blend * 9 : 0);

    if (appliedTheme !== w) applyTheme(w);
    skyUniforms.time.value = t;
    skyUniforms.scroll.value = dist % 20000;

    // Camera setup matching engine.js projection exactly
    let eyeX, eyeY, eyeZ, tgtX, tgtY, tgtZ, upX = 0, upY = 1;
    if (G) {
      const s = G.shake * G.shake * 0.55;
      const sx = (Math.random() - 0.5) * s, sy = (Math.random() - 0.5) * s;
      const cx = asp < 1 ? p.x * 0.9 : p.camX;
      eyeX = cx + sx; eyeY = p.camY - GY + sy; eyeZ = 0;
      tgtX = cx * 0.92 + p.x * 0.08 + sx; tgtY = p.camY - GY - 1.7 + sy; tgtZ = -16;
      const bank = clamp(-p.roll * 0.12, -0.08, 0.08);
      upX = Math.sin(bank); upY = Math.cos(bank);
    } else if (view.still) {
      eyeX = 0; eyeY = 6.6; eyeZ = 0;
      tgtX = 0; tgtY = 4.6; tgtZ = -18;
    } else {
      const a = Math.sin(t * 0.22) * 0.48 + 0.44;
      eyeX = Math.sin(a) * 5.2; eyeY = 6.2; eyeZ = -8.4 + Math.cos(a) * 5.2;
      tgtX = 0; tgtY = 4.85; tgtZ = -8.4;
    }

    camera.fov = fovDeg;
    camera.aspect = asp;
    camera.position.set(eyeX, eyeY, eyeZ);
    camera.up.set(upX, upY, 0);
    camera.lookAt(tgtX, tgtY, tgtZ);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    // Keep sky dome centered on camera
    skyDome.position.copy(camera.position);

    // Keep sun shadow frustum locked near the player corridor
    sunLight.target.position.set(0, 2, -26);
    sunLight.position.copy(sunLight.target.position).addScaledVector(T.sun, 140);

    // Update corridor chunks
    const i0 = Math.floor(dist / L);
    for (let i = Math.max(i0 - 1, -1); i < i0 + 7; i++) {
      const ch = getChunk(w, i);
      ch.group.position.set(0, 0, -(i * L - dist));
      ch.group.visible = true;
    }
    for (const [k, c] of chunks) {
      if (k < i0 - 2) {
        disposeChunk(c);
        chunks.delete(k);
      } else if (k >= i0 + 7) {
        c.group.visible = false;
      }
    }

    // Highway animated traffic
    trafficGroup.visible = w === 3;
    if (w === 3) {
      for (const tc of trafficCars) {
        const z = (((tc.k * 37 + t * (tc.lane < 0 ? -16 : 14) - dist) % 220) + 220) % 220 - 10;
        tc.group.position.set(tc.lane, 0.08, -z);
      }
    }

    // Player drone rig
    const curSkin = skin();
    if (activePlayerSkinId !== curSkin.id) {
      while (activePlayerHolder.children.length) activePlayerHolder.remove(activePlayerHolder.children[0]);
      activePlayerHolder.add(getPlayerRig(curSkin, false).group);
      activePlayerSkinId = curSkin.id;
    }
    const pRig = getPlayerRig(curSkin, false);
    const laserCol = rgb(curSkin.laser, 1.35);
    boltMat.color.copy(laserCol);
    playerLight.color.copy(rgb(curSkin.laser));

    if (view.still) {
      activePlayerHolder.visible = false;
      pShadow.visible = false;
      shieldDome.visible = false;
      empRing.visible = false;
      playerLight.visible = false;
    } else {
      activePlayerHolder.visible = true;
      playerLight.visible = true;
      const spinAngle = G ? p.rotor : t * 47;
      if (G) {
        activePlayerHolder.position.set(p.x, p.y + Math.sin(t * 3.4) * 0.08 - GY, -p.z);
        _euler.set(p.pitch, -p.vx * 0.012, p.roll + p.spin, 'YXZ');
        activePlayerHolder.quaternion.setFromEuler(_euler);
        activePlayerHolder.scale.setScalar(1.95);
        pShadow.visible = true;
        pShadow.position.set(p.x, 0.12, -p.z);
        const hF = clamp(1 - (p.y - GY) / 14, 0.25, 1);
        pShadow.scale.setScalar(1.1 + (1 - hF) * 0.7);
        pShadow.material.opacity = 0.42 * hF;
        playerLight.position.set(p.x, p.y - GY + 0.4, -p.z);
        playerLight.intensity = 2.8 + p.blend * 4.5;
        shieldDome.visible = p.shield > 0;
        if (p.shield > 0) {
          shieldDome.position.copy(activePlayerHolder.position);
          shieldMat.uniforms.time.value = t;
        }
        empRing.visible = p.emp > 0;
        if (p.emp > 0) {
          const rad = (1 - p.emp) * 28 + 1.5;
          empRing.position.set(p.x, p.y - GY, -(p.z + (1 - p.emp) * 22));
          empRing.scale.setScalar(rad);
          empRingMat.opacity = p.emp * 0.9;
        }
      } else {
        activePlayerHolder.position.set(0, 5 + Math.sin(t * 1.7) * 0.15, -8.4);
        _euler.set(-0.12, 0.15, Math.sin(t * 0.9) * 0.08, 'YXZ');
        activePlayerHolder.quaternion.setFromEuler(_euler);
        activePlayerHolder.scale.setScalar(2.3);
        pShadow.visible = false;
        shieldDome.visible = false;
        empRing.visible = false;
        playerLight.position.set(0, 5.4, -8.4);
        playerLight.intensity = 3.2;
      }
      // Spin rotors & modulate boost thruster plumes
      pRig.rotors.forEach((rt, i) => { rt.rotation.y = spinAngle * (i & 1 ? -1 : 1) + i; });
      const bScale = G ? 0.55 + p.blend * 1.9 + Math.sin(t * 50) * 0.12 : 0.45 + Math.sin(t * 32) * 0.08;
      for (const th of pRig.thrusters) th.scale.set(1, 1, bScale);
    }

    // Update enemies & wrecks
    const aliveIds = new Set();
    if (G) {
      const list = [...G.enemies.map((e) => [e, false]), ...G.wrecks.map((e) => [e, true])];
      for (const [e, dead] of list) {
        const key = (dead ? 'w' : 'e') + e.id + '_' + w;
        aliveIds.add(key);
        let rig = enemyRigMap.get(key);
        if (!rig) {
          rig = createEnemyRig(e, w);
          enemyRigMap.set(key, rig);
          actorGroup.add(rig.group);
        }
        rig.group.visible = true;
        rig.group.position.set(e.x, e.y - GY, -e.z);
        if (e.kind === 'turret') {
          _euler.set(0, 0, dead ? e.bank : 0, 'YXZ');
          rig.group.quaternion.setFromEuler(_euler);
          rig.group.scale.setScalar(1);
        } else {
          _euler.set(e.pitch, Math.PI, e.bank, 'YXZ');
          rig.group.quaternion.setFromEuler(_euler);
          rig.group.scale.setScalar(e.r * 1.55);
          const spin = t * 44 + (e.spin || 0);
          rig.rotors.forEach((rt, i) => { rt.rotation.y = spin * (i & 1 ? -1 : 1) + i; });
        }
        // Damage flash
        const flashing = !dead && e.flash > 0.05;
        for (const rm of rig.meshes) rm.mesh.material = flashing ? flashMat : rm.mat;
        rig.ice.visible = !dead && e.slowT > 0;
        rig.chargeSphere.visible = !dead && e.charge > 0;
        if (!dead && e.charge > 0) {
          rig.chargeMat.opacity = e.charge * 0.9;
          rig.chargeSphere.scale.setScalar(0.5 + e.charge * 1.3);
        }
        if (rig.weakMarker) {
          rig.weakMarker.visible = !dead && !!e.weak;
          if (!dead && e.weak) {
            const inv = 1 / (e.r * 1.55);
            // Boss is yawed PI, so flip X/Z into local frame
            rig.weakMarker.position.set(-e.weak[0] * inv, e.weak[1] * inv, 0.72);
            rig.weakMarker.rotation.y = t * 5;
          }
        }
      }
    }
    for (const [key, rig] of enemyRigMap) {
      if (!aliveIds.has(key)) {
        actorGroup.remove(rig.group);
        enemyRigMap.delete(key);
      }
    }

    // Obstacles
    if (G) {
      const obsList = G.obstacles.filter((o) => o.z + o.hd >= G.p.z - 0.55);
      ensureObs(obsList.length);
      for (let i = 0; i < obsPool.length; i++) {
        const m = obsPool[i];
        if (i < obsList.length) {
          const o = obsList[i];
          m.visible = true;
          m.material = w === 2 || w === 4 ? obsMatIce : obsMatSolid;
          m.position.set(o.x, o.y - GY, -o.z);
          m.scale.set(o.hw * 2, o.hh * 2, o.hd * 2);
        } else m.visible = false;
      }
      // Power-ups
      const puList = G.ups.filter((q) => q.z > G.p.z - 1.5);
      ensurePu(puList.length);
      for (let i = 0; i < puPool.length; i++) {
        const slot = puPool[i];
        if (i < puList.length) {
          const q = puList[i];
          slot.g.visible = true;
          slot.g.position.set(q.x, q.y - GY, -q.z);
          slot.g.rotation.y = Math.sin(q.ph * 0.5) * 0.9;
          slot.inner.rotation.set(t * 3, t * 2, 0);
          slot.outer.material = puMats[q.kind];
          slot.inner.material = puMats[q.kind];
        } else slot.g.visible = false;
      }
      // Shots
      const myShots = [], eShots = [];
      for (const s of G.shots) (s.mine ? myShots : eShots).push(s);
      ensureBolts(myShots.length);
      ensureOrbs(eShots.length);
      for (let i = 0; i < boltPool.length; i++) {
        const m = boltPool[i];
        if (i < myShots.length) {
          const s = myShots[i];
          m.visible = true;
          m.position.set(s.x, s.y - GY, -s.z);
          _v3.set(s.vx, s.vy, -s.vz).normalize();
          _v3b.set(0, 0, -1);
          _quat.setFromUnitVectors(_v3b, _v3);
          m.quaternion.copy(_quat);
          m.scale.setScalar(s.size || 1);
        } else m.visible = false;
      }
      for (let i = 0; i < orbPool.length; i++) {
        const m = orbPool[i];
        if (i < eShots.length) {
          const s = eShots[i];
          m.visible = true;
          m.position.set(s.x, s.y - GY, -s.z);
          m.rotation.set(t * 6, t * 4, 0);
          m.scale.setScalar(s.heavy ? 1.55 : 1.05);
        } else m.visible = false;
      }
    } else {
      for (const m of obsPool) m.visible = false;
      for (const s of puPool) s.g.visible = false;
      for (const m of boltPool) m.visible = false;
      for (const m of orbPool) m.visible = false;
    }

    // Particles
    const ptScale = H / (2 * Math.tan((fovDeg * Math.PI) / 360));
    addPts.mat.uniforms.scale.value = ptScale;
    alphaPts.mat.uniforms.scale.value = ptScale;
    addPts.count = 0;
    alphaPts.count = 0;

    // Ambient weather motes
    const dc = T.dustCol;
    for (let i = 0; i < ambSeeds.length; i++) {
      const [rx, ry, rz] = ambSeeds[i];
      const z = (((rz * 96 - dist * 1.4) % 96) + 96) % 96;
      const y = (((ry * 18 - t * T.dustFall) % 18) + 18) % 18;
      const x = rx * 38 - 19 + (w === 2 ? Math.sin(t + rz * 9) : 0);
      pushPt(alphaPts, x, y, -z, dc.r * 0.7, dc.g * 0.7, dc.b * 0.7, T.dustSize);
    }
    if (G) {
      for (const q of G.parts) {
        const f = q.life / q.max;
        const k = Math.min(1, f * 1.5);
        const sys = q.add ? addPts : alphaPts;
        pushPt(sys, q.x, q.y - GY, -q.z, q.c[0] * k, q.c[1] * k, q.c[2] * k, q.size * 1.6);
      }
      for (const s of G.shots) {
        const c = s.mine ? curSkin.laser : [1.0, 0.32, 0.1];
        pushPt(addPts, s.x, s.y - GY, -s.z, c[0], c[1], c[2], s.mine ? 1.0 * (s.size || 1) : s.heavy ? 2.4 : 1.7);
      }
      if (p.blend > 0.08) {
        for (let k = 1; k < 10; k++) {
          const a = p.blend * (1 - k / 10);
          pushPt(addPts, p.x - p.vx * k * 0.014, p.y - GY, -(p.z - k * 0.45), curSkin.laser[0] * a, curSkin.laser[1] * a, curSkin.laser[2] * a, 1.15);
        }
      }
    }
    flushPt(addPts);
    flushPt(alphaPts);

    // Draw with bloom on GPU when High graphics is on (skip on software WebGL or thumbnails)
    const useBloom = !isSoftwareGl && !skipBloom && (high || w === 1 || w === 4);
    if (useBloom) {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
  }

  function render(view) {
    renderFrame(view, null, false);
  }

  /* ---------------- 360° Hangar showroom ---------------- */
  let hangarActiveId = '';
  const hangarHolder = new THREE.Group();
  hScene.add(hangarHolder);

  function renderStudio(id, yaw, pitch, dist, shift, skipBloom) {
    const k = SKINS.find((x) => x.id === id) || SKINS[0];
    if (hangarActiveId !== k.id) {
      while (hangarHolder.children.length) hangarHolder.remove(hangarHolder.children[0]);
      hangarHolder.add(getPlayerRig(k, true).group);
      hangarActiveId = k.id;
    }
    const rig = getPlayerRig(k, true);
    const spin = shift ? performance.now() / 1000 * 38 : 0.45;
    rig.rotors.forEach((rt, i) => { rt.rotation.y = spin * (i & 1 ? -1 : 1) + i * 1.3; });
    for (const th of rig.thrusters) th.scale.set(1, 1, 0.35 + (shift ? Math.sin(performance.now() / 40) * 0.08 : 0));
    hangarHolder.position.y = shift ? Math.sin(performance.now() / 600) * 0.04 : 0;

    const ex = Math.sin(yaw) * Math.cos(pitch) * dist;
    const ey = Math.sin(pitch) * dist;
    const ez = -Math.cos(yaw) * Math.cos(pitch) * dist;
    hCam.position.set(ex, ey, ez);
    hCam.lookAt(0, -0.04, 0);
    hCam.updateProjectionMatrix();
    if (shift) {
      hCam.projectionMatrix.elements[8] = -shift;
    }
    renderer.toneMappingExposure = 1.08;
    if (!isSoftwareGl && !skipBloom) {
      renderPass.scene = hScene;
      renderPass.camera = hCam;
      bloomPass.strength = 0.25;
      bloomPass.threshold = 0.92;
      composer.render();
      renderPass.scene = scene;
      renderPass.camera = camera;
      appliedTheme = -1;
    } else {
      renderer.render(hScene, hCam);
    }
  }

  function showroom(id, yaw, pitch) {
    const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.6);
    const W = Math.max(1, Math.round(APP.w * dpr));
    const H = Math.max(1, Math.round(APP.h * dpr));
    ensureSize(W, H);
    hCam.aspect = W / H;
    hCam.updateProjectionMatrix();
    renderStudio(id, yaw, pitch, W / H < 1.6 ? 4.8 : 3.9, 0.36, false);
  }

  /* ---------------- zero-flicker Store thumbnails ---------------- */
  function preview(kind, id, cv) {
    const W = cv.width, H = cv.height;
    const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    const curW = glc.width, curH = glc.height;
    const canScissor = curW >= W && curH >= H;
    const prevScissor = renderer.getScissorTest();
    const prevVP = new THREE.Vector4();
    renderer.getViewport(prevVP);

    if (canScissor) {
      renderer.setScissorTest(true);
      renderer.setScissor(0, 0, W, H);
      renderer.setViewport(0, 0, W, H);
      renderer.clear();
    } else {
      ensureSize(W, H);
    }

    if (kind === 'scene') {
      const prevWorld = curWorld;
      renderFrame({ game: null, world: +id, dist: 42, still: true }, [W, H], true);
      if (prevWorld >= 0 && prevWorld !== +id) {
        appliedTheme = -1;
      }
    } else {
      hCam.aspect = W / H;
      hCam.updateProjectionMatrix();
      renderStudio(id, 0.62, 0.42, 3.05, 0, true);
    }

    const sy = canScissor ? curH - H : 0;
    cv.getContext('2d').drawImage(glc, 0, sy, W, H, 0, 0, W, H);

    if (canScissor) {
      renderer.setScissorTest(prevScissor);
      renderer.setViewport(prevVP);
    }
  }

  /* ---------------- exact Three.js projection for 2D HUD overlay ---------------- */
  function project(x, y, z) {
    _v3.set(x, y - GY, -z);
    _v3b.copy(_v3).applyMatrix4(camera.matrixWorldInverse);
    const viewW = -_v3b.z;
    _v3.project(camera);
    return {
      x: (_v3.x * 0.5 + 0.5) * APP.w,
      y: (0.5 - _v3.y * 0.5) * APP.h,
      w: viewW,
    };
  }

  function resize() {
    lastW = 0;
    lastH = 0;
  }

  return {
    ok: true,
    render,
    preview,
    showroom,
    project,
    solidsNear,
    resize,
    slower() {
      if (!isSoftwareGl && scaleRes > 0.65) {
        scaleRes = Math.max(0.65, scaleRes - 0.15);
      }
    },
  };
}

window.R = createThreeRenderer();
