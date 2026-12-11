import * as THREE from 'three';
import { photoUrl } from './photos.js';

// [radius, tile count, spin (rad/s)] — nested shells of dishes, each turning its own way.
const SHELLS = [
  [14, 70, 0.02],
  [21, 160, -0.014],
  [30, 380, 0.01],
  [41, 760, -0.007],
  [54, 1400, 0.005],
  [68, 2310, -0.0035],
];
export const TILE_COUNT = SHELLS.reduce((n, s) => n + s[1], 0);

const FALL_SECONDS = 4.6;
const START = new THREE.Vector3(0, 22, 150);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (u) => u * u * (3 - 2 * u);
const fallCurve = (u) => 1 - Math.pow(1 - Math.pow(u, 1.6), 3.2);

export function createVoid(canvas, photos, { onArrive, onSelect, onInteract, onProgress } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x030205, 1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 1500);
  let baseFov = 70;

  /* ---------- atlas: every photo packed into one texture ---------- */
  const N = photos.length;
  const G = Math.ceil(Math.sqrt(N));
  const smallScreen = Math.min(window.innerWidth, window.innerHeight) < 540;
  const atlasMax = Math.min(renderer.capabilities.maxTextureSize, smallScreen ? 2048 : 4096);
  const cell = Math.floor(atlasMax / G);
  const atlasCanvas = document.createElement('canvas');
  atlasCanvas.width = atlasCanvas.height = cell * G;
  const ctx = atlasCanvas.getContext('2d');
  const warm = ['#3a1418', '#4a2312', '#2c1a10', '#40101c', '#33200f', '#2a1216'];
  for (let i = 0; i < G * G; i++) {
    const x = (i % G) * cell, y = Math.floor(i / G) * cell;
    const g = ctx.createLinearGradient(x, y, x + cell, y + cell);
    g.addColorStop(0, warm[i % warm.length]);
    g.addColorStop(1, warm[(i * 7 + 3) % warm.length]);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, cell, cell);
  }
  const atlas = new THREE.CanvasTexture(atlasCanvas);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.generateMipmaps = true;

  let atlasDirty = false, lastUpload = 0, pending = N;
  const loaded = [], failed = [];
  const req = Math.min(400, cell);
  photos.forEach((p, i) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    const done = () => {
      onProgress && onProgress((N - pending + 1) / N);
      if (--pending === 0 && loaded.length) {
        // Any photo that failed borrows a neighbour so no tile stays blank.
        failed.forEach((k, j) => drawCell(loaded[(j * 13) % loaded.length], k));
        atlasDirty = true;
      }
    };
    img.onload = () => { drawCell(img, i); loaded.push(img); atlasDirty = true; done(); };
    img.onerror = () => { failed.push(i); done(); };
    img.src = photoUrl(p.id, req);
  });
  function drawCell(img, i) {
    ctx.drawImage(img, (i % G) * cell, Math.floor(i / G) * cell, cell, cell);
  }

  /* ---------- tiles ---------- */
  const aPos = new Float32Array(TILE_COUNT * 3);
  const aRnd = new Float32Array(TILE_COUNT * 4);
  const aId = new Float32Array(TILE_COUNT);
  const order = [...Array(N).keys()].sort(() => Math.random() - 0.5);
  let k = 0;
  for (const [R, count, spin] of SHELLS) {
    const twist = Math.random() * 10;
    for (let i = 0; i < count; i++, k++) {
      const y = 1 - (2 * (i + 0.5)) / count;
      const r = Math.sqrt(1 - y * y);
      const th = i * 2.39996323 + twist;
      const rr = R + (Math.random() - 0.5) * R * 0.11;
      aPos[k * 3] = Math.cos(th) * r * rr;
      aPos[k * 3 + 1] = y * rr;
      aPos[k * 3 + 2] = Math.sin(th) * r * rr;
      aRnd[k * 4] = Math.random();
      aRnd[k * 4 + 1] = Math.random();
      aRnd[k * 4 + 2] = order[k % N];
      aRnd[k * 4 + 3] = spin;
      aId[k] = k;
    }
  }
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  geo.setAttribute('uv', quad.getAttribute('uv'));
  geo.setAttribute('aPos', new THREE.InstancedBufferAttribute(aPos, 3));
  geo.setAttribute('aRnd', new THREE.InstancedBufferAttribute(aRnd, 4));
  geo.setAttribute('aId', new THREE.InstancedBufferAttribute(aId, 1));
  geo.instanceCount = TILE_COUNT;

  const U = {
    uTime: { value: 0 },
    uAtlas: { value: atlas },
    uGrid: { value: G },
    uFogColor: { value: new THREE.Color(0x030205) },
    uFogNear: { value: 120 },
    uFogFar: { value: 320 },
    uSelId: { value: -1 },
    uSelMix: { value: 0 },
    uSelPos: { value: new THREE.Vector3() },
    uSelScale: { value: 3 },
    uHoverId: { value: -1 },
    uHoverMix: { value: 0 },
    uReveal: { value: 1 },
  };

  const tiles = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: U,
    side: THREE.DoubleSide,
    alphaToCoverage: true,
    vertexShader: /* glsl */`
      uniform float uTime, uGrid, uSelId, uSelMix, uSelScale, uHoverId, uHoverMix;
      uniform vec3 uSelPos;
      attribute vec3 aPos;
      attribute vec4 aRnd;
      attribute float aId;
      varying vec2 vUv, vCell;
      varying float vDist, vSel, vHover;
      void main() {
        float ang = uTime * aRnd.w;
        float c = cos(ang), s = sin(ang);
        vec3 p = vec3(c * aPos.x + s * aPos.z, aPos.y, -s * aPos.x + c * aPos.z);
        p.y += sin(uTime * 0.4 + aRnd.x * 6.2831) * 0.35;
        float size = mix(1.7, 2.6, aRnd.y);
        vec3 n = normalize(-p);
        float sel = abs(aId - uSelId) < 0.5 ? uSelMix : 0.0;
        float hov = abs(aId - uHoverId) < 0.5 ? uHoverMix : 0.0;
        p = mix(p, uSelPos, sel);
        n = normalize(mix(n, normalize(cameraPosition - p), sel));
        size = mix(size * (1.0 + 0.16 * hov), uSelScale, sel);
        vec3 up = abs(n.y) > 0.985 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
        vec3 right = normalize(cross(up, n));
        vec3 up2 = cross(n, right);
        vec3 wp = p + (right * position.x + up2 * position.y) * size;
        vec4 mv = viewMatrix * vec4(wp, 1.0);
        vUv = uv;
        float cellId = aRnd.z;
        vCell = vec2(mod(cellId, uGrid), uGrid - 1.0 - floor(cellId / uGrid));
        vDist = -mv.z;
        vSel = sel;
        vHover = hov;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uAtlas;
      uniform float uGrid, uFogNear, uFogFar, uSelMix;
      uniform vec3 uFogColor;
      varying vec2 vUv, vCell;
      varying float vDist, vSel, vHover;
      void main() {
        vec2 q = vUv * 2.0 - 1.0;
        float r = 0.2;
        vec2 d = abs(q) - (1.0 - r);
        float sd = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;
        float aa = fwidth(sd) + 1e-4;
        float alpha = 1.0 - smoothstep(-aa, aa, sd);
        if (alpha < 0.02) discard;
        vec2 cuv = (vCell + mix(vec2(0.03), vec2(0.97), vUv)) / uGrid;
        float blur = clamp((vDist - 34.0) / 40.0, 0.0, 1.0) * 1.6 * (1.0 - vSel);
        vec3 col = texture2D(uAtlas, cuv, blur).rgb;
        // soft top-light and a hairline rim so each tile reads as a card
        col *= 0.92 + 0.14 * vUv.y;
        col += vec3(0.5, 0.42, 0.38) * smoothstep(-0.07, 0.0, sd) * 0.22;
        col *= 1.0 + 0.3 * vHover;
        col *= mix(1.0, 0.5, smoothstep(12.0, 46.0, vDist) * (1.0 - vSel));
        col *= mix(1.0, 0.14, uSelMix * (1.0 - vSel));
        float fog = smoothstep(uFogNear, uFogFar, vDist) * (1.0 - vSel);
        col = mix(col, uFogColor, fog);
        float near = mix(smoothstep(0.5, 2.4, vDist), 1.0, vSel);
        gl_FragColor = vec4(col, alpha * near);
        #include <colorspace_fragment>
      }`,
  }));
  tiles.frustumCulled = false;
  scene.add(tiles);

  /* ---------- backdrop: faint ember nebula ---------- */
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(900, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { uTime: U.uTime },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */`
        uniform float uTime; varying vec3 vDir;
        float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float noise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
        float fbm(vec3 p){ float a = 0.5, v = 0.0; for (int i = 0; i < 5; i++){ v += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return v; }
        void main(){
          vec3 d = normalize(vDir);
          float n = fbm(d * 2.1 + uTime * 0.006);
          float m = fbm(d * 4.3 - 3.0);
          vec3 col = vec3(0.0015, 0.0008, 0.0025);
          col += vec3(0.022, 0.003, 0.006) * smoothstep(0.45, 0.85, n);
          col += vec3(0.035, 0.011, 0.002) * pow(smoothstep(0.5, 0.9, n * m * 2.0), 2.0);
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  sky.renderOrder = -2;
  scene.add(sky);

  /* ---------- stars ---------- */
  {
    const n = 2600, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(80 + Math.random() * 500);
      pos.set([v.x, v.y, v.z], i * 3);
      const w = 0.35 + Math.random() * 0.65, t = Math.random();
      col.set([w, w * (0.78 + 0.2 * t), w * (0.62 + 0.38 * t)], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const stars = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.7, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false }));
    stars.renderOrder = -1;
    scene.add(stars);
  }

  /* ---------- speed streaks (only while falling) ---------- */
  const streakU = { uStretch: { value: 0 }, uOpacity: { value: 0 } };
  {
    const n = 900, pos = new Float32Array(n * 6), end = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = 2.5 + Math.pow(Math.random(), 0.7) * 46;
      const x = Math.cos(a) * r, y = Math.sin(a) * r + 6, z = -60 + Math.random() * 230;
      pos.set([x, y, z, x, y, z], i * 6);
      end[i * 2 + 1] = 1;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    const streaks = new THREE.LineSegments(g, new THREE.ShaderMaterial({
      uniforms: streakU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `uniform float uStretch; attribute float aEnd; varying float vA; void main(){ vec3 p = position; p.z += aEnd * uStretch; vA = 1.0 - aEnd; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `uniform float uOpacity; varying float vA; void main(){ gl_FragColor = vec4(vec3(1.0, 0.82, 0.7) * vA * uOpacity, 1.0); }`,
    }));
    streaks.frustumCulled = false;
    scene.add(streaks);
  }

  /* ---------- camera state ---------- */
  const camPos = new THREE.Vector3().copy(START);
  const posTarget = new THREE.Vector3();
  const startPitch = -Math.atan2(START.y, START.z);
  let yaw = 0, pitch = startPitch, roll = 0, yawT = 0, pitchT = 0;
  let gyroYaw = 0, gyroPitch = 0, gyro0 = null;
  let fall = null, arrived = false, controlsOn = false, running = false, idle = 0;
  let speedN = 0, prevS = 0, time = 0, last = 0;
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const fwd = new THREE.Vector3();

  const sel = { id: -1, mix: 0, target: 0 };
  const hover = { id: -1, mix: 0, target: 0 };

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    baseFov = camera.aspect < 0.8 ? 88 : camera.aspect < 1.2 ? 78 : 68;
    camera.fov = baseFov;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  /* ---------- picking (mirrors the vertex shader on the CPU) ---------- */
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const P = new THREE.Vector3(), Nn = new THREE.Vector3(), Rt = new THREE.Vector3(), Up = new THREE.Vector3(), Hit = new THREE.Vector3();
  const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
  function tileCentre(i, out) {
    const ang = time * aRnd[i * 4 + 3], c = Math.cos(ang), s = Math.sin(ang);
    const x = aPos[i * 3], y = aPos[i * 3 + 1], z = aPos[i * 3 + 2];
    return out.set(c * x + s * z, y + Math.sin(time * 0.4 + aRnd[i * 4] * 6.2831) * 0.35, -s * x + c * z);
  }
  function pick(cx, cy) {
    ndc.set((cx / window.innerWidth) * 2 - 1, -(cy / window.innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const o = ray.ray.origin, d = ray.ray.direction;
    let best = -1, bestT = 60;
    for (let i = 0; i < TILE_COUNT; i++) {
      tileCentre(i, P);
      Nn.copy(P).negate().normalize();
      const denom = d.dot(Nn);
      if (Math.abs(denom) < 1e-4) continue;
      const t = (P.x - o.x) * Nn.x + (P.y - o.y) * Nn.y + (P.z - o.z) * Nn.z;
      const tt = t / denom;
      if (tt < 1.2 || tt >= bestT) continue;
      Hit.copy(d).multiplyScalar(tt).add(o).sub(P);
      Rt.crossVectors(Math.abs(Nn.y) > 0.985 ? Z : Y, Nn).normalize();
      Up.crossVectors(Nn, Rt);
      const half = (1.7 + 0.9 * aRnd[i * 4 + 1]) / 2;
      if (Math.abs(Hit.dot(Rt)) <= half && Math.abs(Hit.dot(Up)) <= half) { best = i; bestT = tt; }
    }
    return best;
  }

  function select(i) {
    if (i < 0) return deselect();
    sel.id = i; sel.target = 1; sel.mix = 0;
    U.uSelId.value = i;
    hover.target = 0;
    const dist = 6;
    const visH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(baseFov / 2));
    const visW = visH * camera.aspect;
    U.uSelScale.value = Math.min(visW * 0.74, visH * 0.46);
    camera.getWorldDirection(fwd);
    U.uSelPos.value.copy(camPos).addScaledVector(fwd, dist).addScaledVector(Y, visH * 0.07);
    const photo = photos[aRnd[i * 4 + 2]];
    onSelect && onSelect({ index: i, photo });
  }
  function deselect() {
    if (sel.target === 0) return;
    sel.target = 0;
    onSelect && onSelect(null);
  }

  /* ---------- input ---------- */
  const pointers = new Map();
  let downAt = 0, moved = 0, pinch = 0, mouse = null;
  const touched = () => { idle = 0; onInteract && onInteract(); };
  canvas.addEventListener('pointerdown', (e) => {
    if (!controlsOn) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    downAt = performance.now(); moved = 0; pinch = 0;
    canvas.classList.add('grabbing');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') mouse = { x: e.clientX, y: e.clientY };
    const p = pointers.get(e.pointerId);
    if (!p || !controlsOn) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) dolly((dist - pinch) * 0.09);
      pinch = dist; moved = 99;
      return;
    }
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved > 6) {
      const k = (baseFov / 70) * 0.0042;
      yawT += dx * k; pitchT = clamp(pitchT + dy * k, -1.35, 1.35);
      if (sel.target) deselect();
      touched();
    }
  });
  const up = (e) => {
    if (!pointers.delete(e.pointerId)) return;
    canvas.classList.remove('grabbing');
    if (pointers.size === 0 && moved <= 6 && performance.now() - downAt < 450 && controlsOn) {
      // A tap while a dish is held up puts it back; otherwise it picks one.
      if (sel.target) deselect(); else select(pick(e.clientX, e.clientY));
      touched();
    }
    pinch = 0;
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', () => { mouse = null; });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (controlsOn) { dolly(-e.deltaY * 0.012); touched(); } }, { passive: false });
  function dolly(amount) {
    if (sel.target) deselect();
    camera.getWorldDirection(fwd);
    posTarget.addScaledVector(fwd, amount);
    if (posTarget.length() > 44) posTarget.setLength(44);
  }

  // Tilt to look around on phones. Needs a user gesture on iOS, which the search tap provides.
  function armGyro() {
    const D = window.DeviceOrientationEvent;
    if (!D) return;
    const listen = () => window.addEventListener('deviceorientation', (e) => {
      if (e.alpha == null || e.beta == null) return;
      if (!gyro0) gyro0 = { a: e.alpha, b: e.beta };
      let da = e.alpha - gyro0.a;
      da = ((da + 540) % 360) - 180;
      gyroYaw = THREE.MathUtils.degToRad(da);
      gyroPitch = THREE.MathUtils.degToRad(clamp(e.beta - gyro0.b, -70, 70));
    });
    try {
      if (typeof D.requestPermission === 'function') D.requestPermission().then((s) => s === 'granted' && listen()).catch(() => {});
      else if (smallScreen) listen();
    } catch { /* tilt is a bonus, never a blocker */ }
  }

  /* ---------- frame ---------- */
  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now; time += dt;
    U.uTime.value = time;

    if (atlasDirty && now - lastUpload > 450) { atlas.needsUpdate = true; atlasDirty = false; lastUpload = now; }

    if (fall) {
      fall.t += dt;
      const u = clamp(fall.t / FALL_SECONDS), s = fallCurve(u);
      const ds = (s - prevS) / Math.max(dt / FALL_SECONDS, 1e-4); prevS = s;
      speedN += (clamp(ds / 1.76) - speedN) * Math.min(1, dt * 9);
      camPos.copy(START).multiplyScalar(1 - s);
      const shake = speedN * 0.22;
      camPos.x += Math.sin(time * 31.7) * shake; camPos.y += Math.cos(time * 27.3) * shake;
      roll = 1.05 * (1 - smooth(clamp(u * 1.15))) + Math.sin(time * 2.1) * 0.03 * speedN;
      pitch = startPitch * (1 - smooth(u));
      camera.fov = baseFov + 44 * speedN;
      camera.updateProjectionMatrix();
      const f = smooth(clamp(u * 1.25));
      U.uFogNear.value = 120 + (18 - 120) * f;
      U.uFogFar.value = 320 + (74 - 320) * f;
      streakU.uStretch.value = speedN * 16;
      streakU.uOpacity.value = speedN * 0.75;
      if (u >= 0.8 && !controlsOn) { controlsOn = true; canvas.classList.add('live'); }
      if (u >= 0.84 && !arrived) { arrived = true; onArrive && onArrive(); }
      if (u >= 1) { fall = null; posTarget.set(0, 0, 0); roll = 0; streakU.uOpacity.value = 0; camera.fov = baseFov; camera.updateProjectionMatrix(); }
    } else {
      idle += dt;
      if (idle > 1.5 && !sel.target) yawT -= dt * 0.022;
      camPos.lerp(posTarget, 1 - Math.exp(-dt * 4));
    }
    const damp = 1 - Math.exp(-dt * 7);
    yaw += (yawT - yaw) * damp;
    if (!fall) pitch += (pitchT - pitch) * damp;

    euler.set(clamp(pitch + gyroPitch, -1.45, 1.45), yaw + gyroYaw, roll);
    camera.quaternion.setFromEuler(euler);
    camera.position.copy(camPos);
    camera.updateMatrixWorld();

    // hover (mouse only)
    if (controlsOn && mouse && !sel.target && pointers.size === 0) {
      const h = pick(mouse.x, mouse.y);
      if (h !== hover.id && h >= 0) { hover.id = h; U.uHoverId.value = h; hover.mix = 0; }
      hover.target = h >= 0 ? 1 : 0;
      canvas.classList.toggle('pointing', h >= 0);
    } else { hover.target = 0; canvas.classList.remove('pointing'); }
    hover.mix += (hover.target - hover.mix) * (1 - Math.exp(-dt * 12));
    U.uHoverMix.value = hover.mix;

    sel.mix += (sel.target - sel.mix) * (1 - Math.exp(-dt * (sel.target ? 6.5 : 8)));
    U.uSelMix.value = sel.mix;
    if (!sel.target && sel.mix < 0.002 && sel.id >= 0) { sel.id = -1; U.uSelId.value = -1; }

    renderer.render(scene, camera);
  }

  return {
    count: TILE_COUNT,
    /** Called on the tap itself: compiles shaders and asks for tilt permission. */
    prime() { armGyro(); renderer.compile(scene, camera); },
    enter() {
      camPos.copy(START); yaw = yawT = 0; pitch = startPitch; pitchT = 0; roll = 1.05;
      prevS = 0; speedN = 0; arrived = false; controlsOn = false; idle = 0; gyro0 = null; gyroYaw = gyroPitch = 0;
      sel.id = -1; sel.mix = sel.target = 0; U.uSelId.value = -1;
      fall = { t: 0 };
      if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
    },
    deselect,
    stop() { running = false; fall = null; controlsOn = false; canvas.classList.remove('live', 'grabbing', 'pointing'); },
  };
}
