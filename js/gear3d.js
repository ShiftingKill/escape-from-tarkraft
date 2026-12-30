// 3D gear for the character viewer (js/char3d.js): model loading and caching, gun assembly, the player
// mesh and the pose, all as the EFT client mod draws them. Models come from TAV (AssetWorkbench/awb/web_models.py,
// format at the top of that file). Placement mirrors the mod: CustomFeatureRenderer (vest, helmet, backpack,
// back guns), ItemModelManagerMixin.getTransformForContext + vanilla ItemInHandLayer (gun in hand),
// HumanoidModel + BodyRig + LimbBend (pose), CosmeticsClient (uniform, mask, hat).
import * as THREE from "./vendor/three-0.156.1.module.min.js";

export { THREE };

export const CATEGORIES = ["Muzzle", "Handguard", "Foregrip", "Barrel", "Optic", "Receiver", "Magazine", "Stock",
  "Pistol grip", "Mount", "Dust cover", "Stock adapter"];
export const DEFAULT_HAND = [0, 0, 0, 0.85];

// ------------------------------------------------------------------ gun assembly (awb/web_models_check.assemble)

const PRIORITY = { 10: 0, 11: 1, 2: 2, 6: 3 };
const typ = (name, prefix) => name.slice(prefix.length).split("_")[0];
const helper = (n) => /(_anchor|_anchor_mag|_eye|_optic)$/.test(n) || n.startsWith("rail_eye");

function sockets(part, prefix) {
  const out = [];
  for (const [n, m] of Object.entries(part.k || {})) {
    if (n.startsWith(prefix) && !helper(n) && m && m.length) out.push([n, m]);
  }
  return out;
}

function cz(part, name) {
  const m = (part.k || {})[name];
  return m && m.length ? (m[2] + m[5]) / 2 : null;
}

/** A barrel with rail_thread + rail_thread_anchor moves every muzzle device of the gun by the difference, so one
 *  set of muzzle files fits barrels of any length (AttachmentRails.snapMuzzleToBarrel). */
function threadMuzzle(placed) {
  for (const [b] of placed) {
    const at = b.c === 4 && (b.k || {}).rail_thread, home = b.c === 4 && (b.k || {}).rail_thread_anchor;
    if (!at || !home || !at.length || !home.length) continue;
    const d = [0, 1, 2].map((i) => (at[i] + at[i + 3] - home[i] - home[i + 3]) / 2);
    for (const p of placed) if (p[0].c === 1) p[1] = p[1].map((v, i) => v + d[i]);
    return;
  }
}

/** names: the attachment string's part names (no "null"). own / shared: name -> part. Returns [[part, [dx,dy,dz]]]
 *  in the order of names (offsets in file pixels), or null when a part is unknown. */
export function assemble(names, own, shared) {
  const placed = [], pending = [], by = new Map();
  for (const n of names) {
    const sh = shared[n], ow = own[n];
    let p;
    if (sh && sockets(sh, "plug_").length) {
      p = [sh, [0, 0, 0]];
      pending.push(p);
    } else {
      const pick = sh && sockets(sh, "rail_").length ? sh : ow || sh;
      if (!pick) return null;
      p = [pick, [0, 0, 0]];
      placed.push(p);
    }
    by.set(n, p);
  }
  const used = new Set();
  const moved = (p, m) => m.map((v, i) => v + p[1][i % 3]);
  const mid = (m, i) => (m[i] + m[i + 3]) / 2;
  let progress = true;
  while (pending.length && progress) {
    progress = false;
    for (const p of pending.slice()) {
      const [pn, pm] = sockets(p[0], "plug_")[0];
      const t = typ(pn, "plug_");
      let best = null;
      for (const o of placed) {
        for (const [sn, sm] of sockets(o[0], "rail_")) {
          if (typ(sn, "rail_") !== t) continue;
          const point = sm[5] - sm[2] < 0.25;
          if (point && used.has(o[0].n + "\u0000" + sn)) continue;
          const pri = (PRIORITY[o[0].c] ?? 9) * 100 + (sn === "rail_" + t ? 0 : 1);
          if (best === null || pri < best[0]) best = [pri, o, sn, sm, point];
        }
      }
      if (best === null) continue;
      const [, o, sn, sm, point] = best;
      const s = moved(o, sm);
      let d;
      if (point) {
        let tgt = s;
        const spot = (o[0].k || {})[sn + "_optic"];
        if (p[0].c === 5 && spot && spot.length) tgt = moved(o, spot);
        d = [0, 1, 2].map((i) => mid(tgt, i) - mid(pm, i));
      } else {
        const mag = "optic_origin" in (p[0].k || {});
        let a = null;
        for (const q of placed) {
          if (a === null && q[0].c === 6) {
            if (mag && cz(q[0], "rail_eye_mag") !== null) a = cz(q[0], "rail_eye_mag") + q[1][2];
            if (a === null && cz(q[0], "rail_eye") !== null) a = cz(q[0], "rail_eye") + q[1][2];
          }
        }
        if (a === null && mag && cz(o[0], sn + "_anchor_mag") !== null) a = cz(o[0], sn + "_anchor_mag") + o[1][2];
        if (a === null && cz(o[0], sn + "_anchor") !== null) a = cz(o[0], sn + "_anchor") + o[1][2];
        const eye = cz(p[0], pn + "_eye");
        let dz = a !== null && eye !== null ? a - eye : (a !== null ? a : s[5]) - pm[5];
        if (pm[5] - pm[2] >= s[5] - s[2]) {
          dz = (s[2] + s[5]) / 2 - (pm[2] + pm[5]) / 2;
        } else {
          if (pm[5] + dz > s[5]) dz = s[5] - pm[5];
          if (pm[2] + dz < s[2]) dz = s[2] - pm[2];
        }
        d = [mid(s, 0) - mid(pm, 0), s[4] - pm[1], dz];
      }
      p[1] = d;
      if (point) used.add(o[0].n + "\u0000" + sn);
      pending.splice(pending.indexOf(p), 1);
      placed.push(p);
      progress = true;
    }
  }
  for (const p of pending) if (own[p[0].n]) p[0] = own[p[0].n]; // no socket: the gun's own copy
  threadMuzzle(placed);
  return names.map((n) => by.get(n));
}

/** Mesh placements of a build: [[hash, x, y, z, quads]] in baked blocks (what the fixtures hold). */
export function placements(built) {
  const out = [];
  for (const [part, d] of built) {
    if (!part.m) continue;
    const [h, ox, oy, oz, nq] = part.m;
    out.push([h, ox - d[0] / 16, oy + d[1] / 16, oz + d[2] / 16, nq]);
  }
  return out;
}

export const partNames = (att) => String(att).split("_").filter((x) => x && x !== "null");

// ------------------------------------------------------------------ fetching

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Limiter {
  constructor(n) { this.n = n; this.busy = 0; this.queue = []; }
  run(fn) {
    return new Promise((resolve, reject) => {
      const go = async () => {
        this.busy++;
        try { resolve(await fn()); } catch (e) { reject(e); } finally {
          this.busy--;
          const next = this.queue.shift();
          if (next) next();
        }
      };
      if (this.busy < this.n) go(); else this.queue.push(go);
    });
  }
}

async function gunzipIfNeeded(buf) {
  const b = new Uint8Array(buf);
  if (b[0] === 0x1f && b[1] === 0x8b) {
    const s = new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
    return await new Response(s).arrayBuffer();
  }
  return buf; // a server already decompressed it
}

/** "TKM1" mesh -> { pos: Float32Array (4 corners a quad), uv: Float32Array, batches: [[texHex, quads]] } */
export function decodeMesh(buf, step) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, false) !== 0x544b4d31) throw new Error("not a TKM1 mesh");
  const nb = dv.getUint32(4, true), nq = dv.getUint32(8, true);
  const batches = [];
  for (let i = 0; i < nb; i++) {
    batches.push([dv.getUint32(12 + i * 8, true).toString(16).padStart(8, "0"), dv.getUint32(16 + i * 8, true)]);
  }
  const off = 12 + nb * 8;
  const q = new Uint16Array(buf, off, nq * 12);
  const u = new Uint16Array(buf, off + nq * 24, nq * 8);
  const pos = new Float32Array(nq * 12);
  for (let i = 0; i < pos.length; i++) pos[i] = q[i] * step;
  const uv = new Float32Array(nq * 8);
  for (let i = 0; i < uv.length; i++) uv[i] = u[i] / 65535;
  return { pos, uv, batches, quads: nq };
}

/** Quads (4 corners each) -> indexed BufferGeometry with one flat normal a quad and a group per batch. */
export function quadGeometry(pos, uv, batches) {
  const nq = pos.length / 12;
  const nrm = new Float32Array(pos.length);
  const idx = new Uint32Array(nq * 6);
  for (let i = 0; i < nq; i++) {
    const o = i * 12;
    const ax = pos[o + 3] - pos[o], ay = pos[o + 4] - pos[o + 1], az = pos[o + 5] - pos[o + 2];
    let bx = pos[o + 6] - pos[o], by = pos[o + 7] - pos[o + 1], bz = pos[o + 8] - pos[o + 2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    if (nx * nx + ny * ny + nz * nz < 1e-20) { // first edge collapsed: use the other diagonal
      bx = pos[o + 9] - pos[o]; by = pos[o + 10] - pos[o + 1]; bz = pos[o + 11] - pos[o + 2];
      const cx = pos[o + 6] - pos[o], cy = pos[o + 7] - pos[o + 1], cz2 = pos[o + 8] - pos[o + 2];
      nx = cy * bz - cz2 * by; ny = cz2 * bx - cx * bz; nz = cx * by - cy * bx;
    }
    const l = Math.hypot(nx, ny, nz) || 1;
    for (let k = 0; k < 4; k++) { nrm[o + k * 3] = nx / l; nrm[o + k * 3 + 1] = ny / l; nrm[o + k * 3 + 2] = nz / l; }
    const v = i * 4, j = i * 6;
    idx[j] = v; idx[j + 1] = v + 1; idx[j + 2] = v + 2; idx[j + 3] = v; idx[j + 4] = v + 2; idx[j + 5] = v + 3;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  let start = 0;
  batches.forEach(([, n], i) => { g.addGroup(start * 6, n * 6, i); start += n; });
  g.computeBoundingSphere();
  return g;
}

// ------------------------------------------------------------------ material: vanilla entity lighting
// Two fixed lights (Lighting.DIFFUSE_LIGHT_0 / 1), 0.6 diffuse each + 0.4 ambient, worked in the texture's own
// (gamma) space like the game. Cutout at alpha 0.1, both sides lit (the face's normal flips on its back).

const L0 = new THREE.Vector3(0.2, 1.0, -0.7).normalize();
const L1 = new THREE.Vector3(-0.2, 1.0, 0.7).normalize();
const VERT = `
varying vec2 vUv; varying vec3 vN;
void main() {
  vUv = uv;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}`;
const FRAG = `
uniform sampler2D map; uniform vec3 L0; uniform vec3 L1; uniform vec3 tint;
varying vec2 vUv; varying vec3 vN;
void main() {
  vec4 c = texture2D(map, vUv);
  if (c.a < 0.1) discard;
  vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
  float l = min(1.0, 0.4 + 0.6 * (max(0.0, dot(L0, n)) + max(0.0, dot(L1, n))));
  gl_FragColor = vec4(c.rgb * l * tint, 1.0);
}`;

export function makeMaterial(tex) {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: tex }, L0: { value: L0 }, L1: { value: L1 }, tint: { value: new THREE.Color(1.0, 0.985, 0.955) } },
    vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide,
  });
}

export function pixelTexture(src) {
  const t = src instanceof THREE.Texture ? src : new THREE.Texture(src);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.flipY = false; // the exporter's v runs down, like the image
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

// ------------------------------------------------------------------ the store: index, parts, meshes, textures

const KEEP_UNUSED = 48; // meshes / textures kept after their last user is gone (switching back is instant)

export class GearStore {
  constructor(base) {
    this.base = String(base).replace(/\/?$/, "/");
    this.limit = new Limiter(6);
    this.json = new Map();     // rel -> Promise<json|null>
    this.meshes = new Map();   // hash -> {promise, value, refs, used}
    this.textures = new Map(); // hex -> {promise, value, refs, used}
    this.clock = 0;
    this.bytes = 0;
    this.disposed = false;
  }

  async fetchBuf(rel) {
    return this.limit.run(async () => {
      for (let i = 0; i < 2; i++) {
        try {
          const r = await fetch(this.base + rel, { credentials: "omit" });
          if (r.ok) {
            const b = await r.arrayBuffer();
            this.bytes += b.byteLength;
            return b;
          }
          if (r.status === 404) return null;
        } catch { /* retry once */ }
        if (i === 0) await sleep(500);
      }
      return null;
    });
  }

  getJson(rel) {
    if (!this.json.has(rel)) {
      this.json.set(rel, this.fetchBuf(rel).then((b) => (b ? JSON.parse(new TextDecoder().decode(b)) : null)).catch(() => null));
    }
    return this.json.get(rel);
  }

  index() {
    if (!this._index) {
      this._index = this.getJson("index.json").then((idx) => {
        if (!idx) return null;
        const map = (list) => new Map((list || []).map((r) => [r.i, r]));
        idx.byHead = map(idx.head); idx.byChest = map(idx.chest); idx.byPack = map(idx.pack);
        idx.byUniform = map(idx.uniform); idx.byMask = map(idx.mask); idx.byHat = map(idx.hat);
        idx.byGun = new Map((idx.guns || []).map((g) => [g.a, g]));
        return idx;
      });
    }
    return this._index;
  }

  async folder(gi) {
    const key = `g/${gi}.json`;
    if (!this._folders) this._folders = new Map();
    if (!this._folders.has(key)) {
      this._folders.set(key, this.getJson(key).then((rows) => Object.fromEntries((rows || []).map((p) => [p.n, p]))));
    }
    return this._folders.get(key);
  }

  shared() {
    if (!this._shared) this._shared = this.getJson("g/shared.json").then((rows) => Object.fromEntries((rows || []).map((p) => [p.n, p])));
    return this._shared;
  }

  /** att -> { att (the build drawn), placements } or null. Unknown builds fall back to the first known build
   *  with the same receiver; an unknown receiver is not drawn. */
  async gun(att) {
    const idx = await this.index();
    if (!idx || typeof att !== "string") return null;
    const rc = att.split("_")[5];
    const gi = idx.recv[rc];
    if (gi === undefined) return null;
    const [own, shared] = await Promise.all([this.folder(gi), this.shared()]);
    // iron sights (13, 14) and "nomount" may be newer than the exported models: a part without a model is left out there
    const names = att.split("_").filter((x, i) => x && x !== "null" && (own[x] || shared[x] || (i < 12 && x !== "nomount")));
    let built = assemble(names, own, shared), used = att;
    if (!built) {
      const alt = (idx.guns || []).find((g) => g.a.split("_")[5] === rc);
      built = alt ? assemble(partNames(alt.a), own, shared) : null;
      used = alt ? alt.a : null;
    }
    if (!built) return null;
    return { att: used, receiver: rc, placements: placements(built) };
  }

  // ---- refcounted GPU resources
  _get(map, key, make) {
    let e = map.get(key);
    if (!e) {
      e = { refs: 0, used: 0, value: null };
      e.promise = make().then((v) => { e.value = v; if (this.disposed) this._free(v); return v; }).catch(() => null);
      map.set(key, e);
    }
    e.refs++;
    e.used = ++this.clock;
    return e.promise;
  }

  _put(map, key) {
    const e = map.get(key);
    if (!e) return;
    e.refs = Math.max(0, e.refs - 1);
    e.used = ++this.clock;
    this._trim(map);
  }

  _trim(map) {
    const idle = [...map.entries()].filter(([, e]) => e.refs === 0 && e.value);
    if (idle.length <= KEEP_UNUSED) return;
    idle.sort((a, b) => a[1].used - b[1].used);
    for (const [k, e] of idle.slice(0, idle.length - KEEP_UNUSED)) {
      this._free(e.value);
      map.delete(k);
    }
  }

  _free(v) {
    if (!v) return;
    if (v.geo) v.geo.dispose();
    if (v.tex) v.tex.dispose();
    if (v.mat) v.mat.dispose();
  }

  texture(hex) {
    return this._get(this.textures, hex, async () => {
      const buf = await this.fetchBuf(`t/${hex}.webp`);
      if (!buf) return null;
      const bmp = await createImageBitmap(new Blob([buf], { type: "image/webp" }));
      const tex = pixelTexture(bmp);
      return { tex, mat: makeMaterial(tex) };
    });
  }

  mesh(hash) {
    return this._get(this.meshes, hash, async () => {
      const buf = await this.fetchBuf(`m/${hash}.bin`);
      if (!buf) return null;
      const idx = await this.index();
      const m = decodeMesh(await gunzipIfNeeded(buf), idx.step);
      return { geo: quadGeometry(m.pos, m.uv, m.batches), batches: m.batches };
    });
  }

  /** A drawable for one mesh entry [hash, ox, oy, oz, ...] (placed at its origin). Resolves to
   *  { obj, release } or null. Textures missing from the export fall back to nothing (those quads are skipped). */
  async instance(entry) {
    const [hash, ox, oy, oz] = entry;
    const m = await this.mesh(hash);
    if (!m) { this._put(this.meshes, hash); return null; }
    const texHex = m.batches.map((b) => b[0]);
    const texs = await Promise.all(texHex.map((h) => this.texture(h)));
    const blank = new THREE.MeshBasicMaterial({ visible: false });
    const mats = texs.map((t) => (t ? t.mat : blank));
    const obj = new THREE.Mesh(m.geo, mats);
    obj.position.set(ox, oy, oz);
    obj.matrixAutoUpdate = true;
    let done = false;
    const release = () => {
      if (done) return;
      done = true;
      blank.dispose();
      this._put(this.meshes, hash);
      texHex.forEach((h) => this._put(this.textures, h));
    };
    return { obj, release };
  }

  stats() {
    const live = (map) => [...map.values()].filter((e) => e.value).length;
    return { meshes: live(this.meshes), textures: live(this.textures), bytes: this.bytes };
  }

  dispose() {
    this.disposed = true;
    for (const map of [this.meshes, this.textures]) {
      for (const e of map.values()) this._free(e.value);
      map.clear();
    }
  }
}

// ------------------------------------------------------------------ pose stack (PoseStack: every call post-multiplies)

export class Pose {
  constructor(m) { this.m = m ? m.clone() : new THREE.Matrix4(); }
  clone() { return new Pose(this.m); }
  translate(x, y, z) { this.m.multiply(new THREE.Matrix4().makeTranslation(x, y, z)); return this; }
  rotX(a) { if (a) this.m.multiply(new THREE.Matrix4().makeRotationX(a)); return this; }
  rotY(a) { if (a) this.m.multiply(new THREE.Matrix4().makeRotationY(a)); return this; }
  rotZ(a) { if (a) this.m.multiply(new THREE.Matrix4().makeRotationZ(a)); return this; }
  scale(x, y = x, z = x) { this.m.multiply(new THREE.Matrix4().makeScale(x, y, z)); return this; }
  /** ModelPart.translateAndRotate: pivot in pixels, then rotationZYX. */
  part(p) { return this.translate(p.x / 16, p.y / 16, p.z / 16).rotZ(p.zRot).rotY(p.yRot).rotX(p.xRot); }
  apply(v) { return new THREE.Vector3(v[0], v[1], v[2]).applyMatrix4(this.m); }
}

const DEG = Math.PI / 180;

/** LivingEntityRenderer for a player facing +Z (the camera): rotY(180 - bodyRot), scale(-1,-1,1), 0.9375, -1.501. */
export function entityPose() {
  return new Pose().rotY(Math.PI).scale(-1, -1, 1).scale(0.9375).translate(0, -1.501, 0);
}

/** CustomFeatureRenderer.renderCustomTorsoFollowingModel (pre: the back-gun transform before it). */
export function torsoPose(root, body, isObj, pre) {
  const p = pre ? pre.clone() : root.clone();
  p.part({ x: body.x, y: body.y, z: body.z, xRot: body.xRot, yRot: body.yRot, zRot: body.zRot });
  p.rotX(Math.PI).rotY(Math.PI);
  return isObj ? p.translate(0, -1.49, 0) : p.translate(-0.5, -1.49, -0.5);
}

/** CustomFeatureRenderer.renderCustomHeadFollowingModel. */
export function headPose(root, head, isObj) {
  const p = root.clone().part(head);
  p.rotY(Math.PI).rotX(Math.PI);
  return isObj ? p.translate(0, -1.47, 0) : p.translate(-0.5, -1.49, -0.5);
}

/** The two back-gun slots of CustomFeatureRenderer.submit (1 = left side, 2 = right side). */
export function backGunPose(root, body, slot) {
  const pre = root.clone().translate(slot === 1 ? 0.3 : -0.2, 0.1, -0.7).rotX(90 * DEG).rotY(180 * DEG);
  pre.translate(-0.29, 0.25, 0.2).scale(0.65);
  return torsoPose(root, body, false, pre);
}

/** Right hand, third person: HumanoidModel.translateToHand (root has no pose, then the arm), ItemInHandLayer
 *  (xRot -90, yRot 180, translate(1/16, 0.125, -0.625)), ItemTransform.apply (t, rotation 0, s) and the item's
 *  -0.5 block offset. hand = [tx, ty, tz, scale] from index.json (DEFAULT_HAND when the receiver is not listed). */
export function handPose(root, arm, hand) {
  const [tx, ty, tz, s] = hand || DEFAULT_HAND;
  const p = root.clone().part(arm);
  p.rotX(-90 * DEG).rotY(180 * DEG).translate(1 / 16, 0.125, -0.625);
  return p.translate(tx, ty, tz).scale(s).translate(-0.5, -0.5, -0.5);
}

// ------------------------------------------------------------------ the pose (HumanoidModel + mixins, standing still)

export const RIG = {
  GUN_BLADE: 0.18, BREATH_TICKS: 72, BREATH_LEAN: 0.010, BREATH_SHOULDER_PX: 0.22, BREATH_ARM: 0.012,
  SWAY_TICKS: 170, SWAY_ROLL: 0.014, SWAY_TWIST: 0.035,
  ELBOW_REST: 0.15, ELBOW_GUN: 0.20, KNEE_REST: 0.03, ELBOW_Y: 4, HAND_Y: 10, KNEE_Y: 6, FOOT_Y: 12,
};

/** BodyRig.phase: the per-player breathing / sway phase from the UUID (Java long arithmetic). */
export function rigPhase(uuid, salt) {
  if (!uuid || !/^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(uuid)) return 0;
  const hex = uuid.replace(/-/g, "");
  const msb = BigInt.asIntN(64, BigInt("0x" + hex.slice(0, 16)));
  const lsb = BigInt.asIntN(64, BigInt("0x" + hex.slice(16)));
  const h = BigInt.asIntN(64, msb * 31n + lsb + BigInt(salt) * BigInt.asIntN(64, 0x9E3779B97F4A7C15n));
  const u = BigInt.asUintN(64, h) >> 11n;
  return Number(u % 10000n) / 10000 * Math.PI * 2;
}

const part = (x, y, z) => ({ x, y, z, xRot: 0, yRot: 0, zRot: 0 });

/** Parts of a player standing still. gun: holding a gun (vanilla BOW_AND_ARROW + the rig's bladed stance).
 *  age: ticks (breathing, sway, arm bob). Returns { head, body, rightArm, leftArm, rightLeg, leftLeg, elbow, knee }. */
export function standingPose(gun, age, uuid) {
  const P = { head: part(0, 0, 0), body: part(0, 0, 0), rightArm: part(-5, 2, 0), leftArm: part(5, 2, 0),
    rightLeg: part(-1.9, 12, 0), leftLeg: part(1.9, 12, 0) };
  const { head, body, rightArm: ra, leftArm: la, rightLeg } = P;
  // arm pose (WeaponRenderingMixin: a gun is BOW_AND_ARROW for both arms; poseRightArm sets both)
  if (gun) {
    ra.yRot = -0.1 + head.yRot;
    la.yRot = 0.1 + head.yRot + 0.4;
    ra.xRot = -Math.PI / 2 + head.xRot;
    la.xRot = -Math.PI / 2 + head.xRot;
  } else {
    ra.yRot = 0;
    la.yRot = 0;
  }
  // AnimationUtils.bobModelPart (right 1, left -1)
  const bz = Math.cos(age * 0.09) * 0.05 + 0.05, bx = Math.sin(age * 0.067) * 0.05;
  ra.zRot += bz; ra.xRot += bx;
  la.zRot -= bz; la.xRot -= bx;
  // BodyRig.life, standing still (speed 0, looking straight ahead)
  let twist = gun ? RIG.GUN_BLADE : 0, lean = 0, roll = 0;
  const b = age * Math.PI * 2 / RIG.BREATH_TICKS + rigPhase(uuid, 1);
  const breath = Math.sin(b);
  const s = age * Math.PI * 2 / RIG.SWAY_TICKS + rigPhase(uuid, 2);
  lean += breath * RIG.BREATH_LEAN;
  roll += Math.sin(s) * RIG.SWAY_ROLL;
  twist += Math.sin(s * 0.7 + 1.0) * RIG.SWAY_TWIST;
  const lift = (0.5 + 0.5 * breath) * RIG.BREATH_SHOULDER_PX;
  ra.y -= lift; la.y -= lift;
  const drift = breath * (gun ? RIG.BREATH_ARM * 0.5 : RIG.BREATH_ARM);
  ra.xRot += drift; la.xRot += drift;
  const follow = gun ? 0 : 1;
  // BodyRig.torso
  if (twist !== 0) {
    const c = Math.cos(twist), sn = Math.sin(twist);
    body.yRot += twist;
    for (const p of [ra, la]) { const x = p.x, z = p.z; p.x = x * c + z * sn; p.z = -x * sn + z * c; }
    ra.yRot += twist * follow;
    la.yRot += twist * follow;
  }
  const hipY = rightLeg.y;
  if (lean !== 0) {
    const c = Math.cos(lean), sn = Math.sin(lean);
    for (const p of [body, ra, la, head]) { const dy = p.y - hipY, dz = p.z; p.y = hipY + dy * c - dz * sn; p.z = dy * sn + dz * c; }
    body.xRot += lean;
    ra.xRot += lean * follow;
    la.xRot += lean * follow;
  }
  if (roll !== 0) {
    const c = Math.cos(roll), sn = Math.sin(roll);
    for (const p of [body, ra, la, head]) { const dx = p.x, dy = p.y - hipY; p.x = dx * c - dy * sn; p.y = hipY + dx * sn + dy * c; }
    body.zRot += roll; ra.zRot += roll; la.zRot += roll; head.zRot += roll * 0.6;
  }
  // LimbBend.apply, standing: elbows rest (+ gun), knees rest
  P.elbow = RIG.ELBOW_REST + (gun ? RIG.ELBOW_GUN : 0);
  P.knee = RIG.KNEE_REST;
  return P;
}

// ------------------------------------------------------------------ player mesh (vanilla PlayerModel, 64x64)

/** ModelPart.Cube faces: [corner indices, u0, v0, u1, v1] with the box-UV layout. Corners: bit0 x, bit1 y, bit2 z. */
function cubeQuads(x0, y0, z0, w, h, d, u, v, grow, out) {
  const X0 = x0 - grow, Y0 = y0 - grow, Z0 = z0 - grow, X1 = x0 + w + grow, Y1 = y0 + h + grow, Z1 = z0 + d + grow;
  const c = (i) => [i & 1 ? X1 : X0, i & 2 ? Y1 : Y0, i & 4 ? Z1 : Z0];
  const v0 = c(0), v1 = c(1), v2 = c(3), v3 = c(2), v4 = c(4), v5 = c(5), v6 = c(7), v7 = c(6);
  const f4 = u, f5 = u + d, f6 = u + d + w, f7 = u + d + w + w, f8 = u + d + w + d, f9 = u + d + w + d + w;
  const f10 = v, f11 = v + d, f12 = v + d + h;
  // vertex order and UV corners as ModelPart.Polygon: [0]=(u1,v0) [1]=(u0,v0) [2]=(u0,v1) [3]=(u1,v1)
  const faces = [
    [[v5, v4, v0, v1], f5, f10, f6, f11], // DOWN (model -Y = the top of the part on screen)
    [[v2, v3, v7, v6], f6, f11, f7, f10], // UP
    [[v0, v4, v7, v3], f4, f11, f5, f12], // WEST
    [[v1, v0, v3, v2], f5, f11, f6, f12], // NORTH (front, -Z)
    [[v5, v1, v2, v6], f6, f11, f8, f12], // EAST
    [[v4, v5, v6, v7], f8, f11, f9, f12], // SOUTH (back)
  ];
  for (const [vs, a, b, cc, dd] of faces) {
    out.push({ p: vs, uv: [[cc, b], [a, b], [a, dd], [cc, dd]] });
  }
}

/** LimbBend.draw for one limb: side faces split at the joint, then every corner moved (part-local pixels). */
function bendQuads(quads, kind, bend) {
  if (!(bend > 0)) return quads;
  const jy = kind === "knee" ? RIG.KNEE_Y : RIG.ELBOW_Y, end = kind === "knee" ? RIG.FOOT_Y : RIG.HAND_Y;
  const lu = jy, lf = end - jy;
  const comp = Math.atan2(lf * Math.sin(bend), lu + lf * Math.cos(bend));
  const reach = lu * Math.cos(comp) + lf * Math.cos(bend - comp);
  const k = reach > 1e-3 ? (lu + lf) / reach : 1;
  const sg = kind === "knee" ? 1 : -1;
  const ua = -sg * comp, la = sg * (bend - comp), ma = 0.5 * (ua + la);
  const cu = Math.cos(ua), su = Math.sin(ua), cl = Math.cos(la), sl = Math.sin(la), cm = Math.cos(ma), sm = Math.sin(ma);
  const miter = 1 / Math.cos(0.5 * bend);
  const jpy = jy * k * cu, jpz = jy * k * su;
  const EPS = 1e-4;
  const deform = ([x, y, z]) => {
    const q = z, d = y - jy;
    let ny, nz;
    if (d < -EPS) { const a = y > 0 ? y * k : y; ny = a * cu - q * su; nz = a * su + q * cu; }
    else if (d > EPS) { const a = d * k; ny = jpy + a * cl - q * sl; nz = jpz + a * sl + q * cl; }
    else { const r = q * miter; ny = jpy - r * sm; nz = jpz + r * cm; }
    return [x, ny, nz];
  };
  const out = [];
  for (const f of quads) {
    let above = 0, below = 0;
    for (const p of f.p) { const d = p[1] - jy; if (d < -EPS) above++; else if (d > EPS) below++; }
    if (above === 0 || below === 0) { out.push({ p: f.p.map(deform), uv: f.uv }); continue; }
    const up = [], lo = [];
    for (let i = 0; i < 4; i++) {
      const p = f.p[i], q = f.p[(i + 1) % 4], pu = f.uv[i], qu = f.uv[(i + 1) % 4];
      const dp = p[1] - jy, dq = q[1] - jy;
      if (dp <= EPS) up.push([p, pu]);
      if (dp >= -EPS) lo.push([p, pu]);
      if ((dp < -EPS && dq > EPS) || (dp > EPS && dq < -EPS)) {
        const t = (jy - p[1]) / (q[1] - p[1]);
        const m = [p[0] + (q[0] - p[0]) * t, jy, p[2] + (q[2] - p[2]) * t];
        const mu = [pu[0] + (qu[0] - pu[0]) * t, pu[1] + (qu[1] - pu[1]) * t];
        up.push([m, mu]); lo.push([m, mu]);
      }
    }
    for (const half of [up, lo]) if (half.length === 4) out.push({ p: half.map((e) => deform(e[0])), uv: half.map((e) => e[1]) });
  }
  return out;
}

/** Geometry (pixels) of one part: its cubes, grown by g, bent like LimbBend. tex: texture size (64). */
function partGeometry(boxes, grow, kind, bend) {
  let quads = [];
  for (const [x, y, z, w, h, d, u, v, extra] of boxes) cubeQuads(x, y, z, w, h, d, u, v, grow + (extra || 0), quads);
  if (kind) quads = bendQuads(quads, kind, bend);
  const pos = new Float32Array(quads.length * 12), uv = new Float32Array(quads.length * 8);
  quads.forEach((f, i) => {
    f.p.forEach((p, k) => { pos.set(p, i * 12 + k * 3); });
    f.uv.forEach((t, k) => { uv[i * 8 + k * 2] = t[0] / 64; uv[i * 8 + k * 2 + 1] = t[1] / 64; });
  });
  return quadGeometry(pos, uv, [["skin", quads.length]]);
}

/** PlayerModel.createMesh boxes: [x, y, z, w, h, d, u, v, extra grow]; overlay layers 0.25 out (head hat 0.5). */
export function playerBoxes(slim) {
  const aw = slim ? 3 : 4;
  return {
    head: [[-4, -8, -4, 8, 8, 8, 0, 0], [-4, -8, -4, 8, 8, 8, 32, 0, 0.5]],
    body: [[-4, 0, -2, 8, 12, 4, 16, 16], [-4, 0, -2, 8, 12, 4, 16, 32, 0.25]],
    rightArm: [[slim ? -2 : -3, -2, -2, aw, 12, 4, 40, 16], [slim ? -2 : -3, -2, -2, aw, 12, 4, 40, 32, 0.25]],
    leftArm: [[-1, -2, -2, aw, 12, 4, 32, 48], [-1, -2, -2, aw, 12, 4, 48, 48, 0.25]],
    rightLeg: [[-2, 0, -2, 4, 12, 4, 0, 16], [-2, 0, -2, 4, 12, 4, 0, 32, 0.25]],
    leftLeg: [[-2, 0, -2, 4, 12, 4, 16, 48], [-2, 0, -2, 4, 12, 4, 0, 48, 0.25]],
  };
}

export const PARTS = ["head", "body", "rightArm", "leftArm", "rightLeg", "leftLeg"];
const LIMB = { rightArm: "elbow", leftArm: "elbow", rightLeg: "knee", leftLeg: "knee" };

/** Geometries of every part for a skin (grow 0) or the uniform (CosmeticsClient: 0.3 out, no head). */
export function playerGeometries(slim, grow, elbow, knee) {
  const boxes = playerBoxes(slim);
  const out = {};
  for (const n of PARTS) {
    if (grow > 0 && n === "head") continue;
    const kind = LIMB[n];
    out[n] = partGeometry(boxes[n], grow, kind, kind === "elbow" ? elbow : kind === "knee" ? knee : 0);
  }
  return out;
}

// ------------------------------------------------------------------ skins

/** A 64x64 skin canvas from any loaded image: legacy 64x32 skins get their left limbs, base layers are opaque
 *  and a fully opaque hat layer is cleared (SkinTextureDownloader). */
export function normalizeSkin(img) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.imageSmoothingEnabled = false;
  const legacy = img.height === 32 || img.height * 2 === img.width;
  if (legacy) {
    g.drawImage(img, 0, 0, 64, 32);
    const mirror = (sx, sy, w, h, dx, dy) => {
      g.save(); g.translate(dx + w, dy); g.scale(-1, 1); g.drawImage(c, sx, sy, w, h, 0, 0, w, h); g.restore();
    };
    // ProcessLegacySkin copies each face of the right leg / arm, mirrored, to the left limb
    for (const [ox, oy, dx, dy] of [[0, 16, 16, 48], [40, 16, 32, 48]]) {
      mirror(ox + 4, oy, 4, 4, dx + 4, dy); mirror(ox + 8, oy, 4, 4, dx + 8, dy);
      mirror(ox, oy + 4, 4, 12, dx + 8, dy + 4); mirror(ox + 4, oy + 4, 4, 12, dx + 4, dy + 4);
      mirror(ox + 8, oy + 4, 4, 12, dx, dy + 4); mirror(ox + 12, oy + 4, 4, 12, dx + 12, dy + 4);
    }
  } else {
    g.drawImage(img, 0, 0, 64, 64);
  }
  const d = g.getImageData(0, 0, 64, 64);
  const px = d.data;
  const opaque = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) px[(y * 64 + x) * 4 + 3] = 255; };
  if (legacy) {
    let solid = true;
    for (let y = 0; y < 16 && solid; y++) for (let x = 32; x < 64; x++) if (px[(y * 64 + x) * 4 + 3] < 128) { solid = false; break; }
    if (solid) for (let y = 0; y < 16; y++) for (let x = 32; x < 64; x++) px[(y * 64 + x) * 4 + 3] = 0;
  }
  opaque(0, 0, 32, 16); opaque(0, 16, 64, 32); opaque(16, 48, 48, 64);
  g.putImageData(d, 0, 0);
  return c;
}

/** Placeholder skin (same look as portal.js defaultSkin). */
export function defaultSkin() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  g.fillStyle = "#c9a27e"; g.fillRect(0, 0, 32, 16);
  g.fillStyle = "#4b5a68"; g.fillRect(16, 16, 40, 16);
  g.fillStyle = "#33404c"; g.fillRect(0, 16, 16, 16);
  g.fillStyle = "#33404c"; g.fillRect(16, 48, 16, 16);
  g.fillStyle = "#4b5a68"; g.fillRect(32, 48, 16, 16);
  g.fillStyle = "#3b2f25"; g.fillRect(8, 8, 8, 2);
  g.fillStyle = "#222"; g.fillRect(9, 12, 2, 1); g.fillRect(13, 12, 2, 1);
  return c;
}

export function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image failed"));
    img.src = url;
  });
}
