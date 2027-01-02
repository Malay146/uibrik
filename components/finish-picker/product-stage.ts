// A product whose finishes can be poured on, part by part: the body, and the
// trim, which on the kettle is its handle and knob. Each part has a coat, a
// material that holds up to five finishes at once, each with a spot it spreads
// from and how far it has got, so a preview, a pick and a change of mind can
// all be on the surface together. The finish underneath is dropped once it is
// covered. The kettle's lid comes off too. Renders only while something moves.
//
// The kettle is built here from a few curves. Pass a .glb to show your own.

import * as THREE from "three";

export type Finish = {
  id: string;
  name: string;
  color: string;
  price: number;
  /** 0 for paint, 1 for bare metal. */
  metal?: number;
  /** 0 is a mirror, 1 is chalk. */
  rough?: number;
  /** A layer of gloss on top, 0 to 1. */
  gloss?: number;
  /** How strongly wood grain shows, 0 to 1. */
  grain?: number;
};
export type Part = "body" | "trim";

const MAX = 5;
const FULL = 44; // far enough to cover everything from anywhere
const PEEK = 3.4;
const FOV = 20;
const WIDE = 31;
const TIP = 0.2;
const OPEN_TIP = 0.62;

type Layer = { finish: Finish; from: THREE.Vector3; r: number; goal: number; t: number; start: number };

// What one part is wearing.
class Coat {
  painted: THREE.Mesh[] = [];
  layers: Layer[] = [];
  shared = {
    uTint: { value: Array.from({ length: MAX }, () => new THREE.Color()) },
    uKind: { value: Array.from({ length: MAX }, () => new THREE.Vector4()) },
    uFrom: { value: Array.from({ length: MAX }, () => new THREE.Vector4()) },
    uCount: { value: 1 },
    uInto: { value: new THREE.Matrix4() },
  };

  add(l: Layer) {
    if (this.layers.length === MAX) this.layers.splice(1, 1);
    this.layers.push(l);
  }

  /** Moves every layer on. True while any is still spreading. */
  run(dt: number) {
    let more = false;
    for (const l of this.layers) {
      if (l.r === l.goal) continue;
      if (l.goal === FULL) {
        // Creeps, then runs.
        l.t = Math.min(1, l.t + dt / 1.15);
        l.r = l.t === 1 ? FULL : l.start + (FULL - l.start) * Math.pow(l.t, 1.9);
      } else {
        l.r += (l.goal - l.r) * (1 - Math.exp(-dt * (l.goal ? 8 : 11)));
        if (Math.abs(l.goal - l.r) < 0.02) l.r = l.goal;
      }
      if (l.r !== l.goal) more = true;
    }
    this.layers = this.layers.filter((l) => l.r > 0 || l.goal > 0);
    const covered = this.layers.findLastIndex((l) => l.r === FULL);
    if (covered > 0) this.layers.splice(0, covered);
    this.layers.forEach((l, i) => {
      const f = l.finish;
      this.shared.uTint.value[i]!.set(f.color);
      this.shared.uKind.value[i]!.set(f.metal ?? 0, f.rough ?? 0.5, f.gloss ?? 0, f.grain ?? 0);
      this.shared.uFrom.value[i]!.set(l.from.x, l.from.y, l.from.z, l.r);
    });
    this.shared.uCount.value = this.layers.length;
    return more;
  }
}

export class ProductStage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 10, 400);
  private rig = new THREE.Group();
  private ray = new THREE.Raycaster();
  private made: { dispose(): void }[] = [];
  private coats: Record<Part, Coat> = { body: new Coat(), trim: new Coat() };
  private lid: THREE.Group | null = null;
  private lift = { at: 0, v: 0, goal: 0 };
  private ripple = { uStir: { value: 0 }, uTime: { value: 0 } };
  private yaw = { at: -1.5, v: 0 };
  private rest: number | null = -0.42; // where it comes to rest on arrival; null once it has been turned by hand
  private tip = { at: TIP, goal: TIP };
  private held = false;
  private raf = 0;
  private last = 0;
  private visible = true;
  private dead = false;
  private io: IntersectionObserver;
  still = false;

  constructor(canvas: HTMLCanvasElement) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true }));
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.toneMapping = THREE.NeutralToneMapping;
    const pmrem = new THREE.PMREMGenerator(r);
    const studio = softboxes();
    this.scene.environment = this.keep(pmrem.fromScene(studio.scene, 0.025)).texture;
    studio.dispose();
    pmrem.dispose();
    this.scene.add(this.rig, this.ground());
    this.io = new IntersectionObserver(([e]) => {
      this.visible = !!e?.isIntersecting;
      this.draw();
    });
    this.io.observe(canvas);
  }

  /** Put the product on the stage: your .glb, or the kettle. */
  async load(url?: string, paint?: string, trim?: string) {
    const body = this.paintwork(this.coats.body);
    const second = this.paintwork(this.coats.trim);
    if (!url) this.rig.add(this.kettle(body, second));
    else {
      const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
      const { scene } = await new GLTFLoader().loadAsync(url);
      const box = new THREE.Box3().setFromObject(scene);
      const size = box.getSize(new THREE.Vector3());
      const k = Math.min((WIDE * 0.86) / Math.hypot(size.x, size.z), 15 / size.y);
      const mid = box.getCenter(new THREE.Vector3());
      scene.position.set(-mid.x, -box.min.y, -mid.z);
      const fit = new THREE.Group();
      fit.scale.setScalar(k);
      fit.add(scene);
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        this.made.push(m.geometry);
        const was = m.material as THREE.Material;
        this.made.push(was);
        // With no name given, all of it takes the finish.
        const named = (n?: string) => !!n && (m.name === n || was.name === n);
        const part = named(trim) ? "trim" : !paint || named(paint) ? "body" : null;
        if (!part) return;
        m.material = part === "trim" ? second : body;
        this.coats[part].painted.push(m);
      });
      if (this.dead) return this.dispose();
      this.rig.add(fit);
    }
    this.draw();
  }

  /** Wear a finish. It spreads from `side`, -1 (left) to 1 (right); without one it is simply there. */
  wear(part: Part, finish: Finish, side?: number) {
    const coat = this.coats[part];
    const top = coat.layers.at(-1);
    if (side === undefined || !coat.layers.length || this.still) {
      coat.layers = [{ finish, from: new THREE.Vector3(), r: FULL, goal: FULL, t: 1, start: FULL }];
      return this.draw();
    }
    for (const l of coat.layers) if (l.goal !== FULL) l.goal = 0;
    // A preview that is already out carries on from where it is.
    if (top?.finish.id === finish.id) {
      if (top.goal !== FULL) Object.assign(top, { goal: FULL, t: 0, start: top.r });
    } else coat.add({ finish, from: this.touch(part, side), r: 0, goal: FULL, t: 0, start: 0 });
    // The push of it, as if by a hand.
    if (!this.held && (this.rest === null || Math.abs(this.rest - this.yaw.at) < 0.05)) {
      this.yaw.v += (side * 0.9 || 0.5) * (part === "trim" ? 0.3 : 1);
      this.rest = null;
    }
    this.draw();
  }

  /** Show a little of a finish, or null to take it back. */
  peek(part: Part, finish: Finish | null, side = 0) {
    const coat = this.coats[part];
    if (this.still) return;
    const top = coat.layers.at(-1);
    for (const l of coat.layers) if (l.goal !== FULL) l.goal = 0;
    if (finish && top) {
      const under = [...coat.layers].reverse().find((l) => l.goal === FULL);
      if (top.finish.id === finish.id && top.goal !== FULL) top.goal = PEEK;
      else if (under?.finish.id !== finish.id) coat.add({ finish, from: this.touch(part, side), r: 0, goal: PEEK, t: 0, start: 0 });
    }
    this.draw();
  }

  /** Turn a part to the front, the short way round. */
  show(part: Part) {
    const to = part === "trim" ? 0.62 : -0.42;
    this.rest = to + Math.round((this.yaw.at - to) / (2 * Math.PI)) * 2 * Math.PI;
    this.yaw.v = 0;
    this.draw();
  }

  /** What is under a point, in clip space. */
  at(x: number, y: number): Part | "lid" | null {
    this.pose();
    this.ray.setFromCamera(new THREE.Vector2(x, y), this.camera);
    const hit = this.ray.intersectObject(this.rig, true)[0]?.object;
    if (!hit) return null;
    if (this.lid && hit.parent === this.lid) return "lid";
    return this.coats.trim.painted.includes(hit as THREE.Mesh) ? "trim" : "body";
  }

  /** The lid: 0 is on, 1 is off and tipped back. */
  raise(to: number) {
    if (this.lift.goal === to) return;
    this.lift.goal = to;
    if (to === 1) this.ripple.uStir.value = 1;
    if (!this.held) this.tip.goal = to > 0.5 ? OPEN_TIP : TIP;
    this.draw();
  }

  drag(dx: number, dy: number, dt: number) {
    this.held = true;
    this.rest = null;
    this.yaw.at += dx * 0.0105;
    const v = (dx * 0.0105) / Math.max(0.004, dt);
    this.yaw.v += (v - this.yaw.v) * 0.5;
    this.tip.goal = Math.max(0.04, Math.min(0.75, this.tip.goal + dy * 0.004));
    this.draw();
  }

  drop(moving: boolean) {
    this.held = false;
    this.yaw.v = moving ? Math.max(-12, Math.min(12, this.yaw.v)) : 0;
    this.tip.goal = this.lift.goal > 0.5 ? OPEN_TIP : TIP;
    this.draw();
  }

  resize(w: number, h: number) {
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.draw();
  }

  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.io.disconnect();
    for (const m of this.made) m.dispose();
    this.made = [];
    this.renderer.dispose();
  }

  private keep<T extends { dispose(): void }>(v: T) {
    this.made.push(v);
    return v;
  }

  // A spot on the part, on the side being pointed from, in the product's own space.
  private touch(part: Part, side: number) {
    this.pose();
    const { painted } = this.coats[part];
    if (part === "body")
      for (const k of [1, 0.75, 0.5, 0.25, 0]) {
        this.ray.setFromCamera(new THREE.Vector2(side * 0.3 * k, -0.3), this.camera);
        const hit = this.ray.intersectObjects(painted, false)[0];
        if (hit) return this.rig.worldToLocal(hit.point);
      }
    // Trim is too slim to aim at: take the point of it furthest to that side and nearest the front.
    const p = new THREE.Vector3();
    const best = new THREE.Vector3(side * 6, 2, 6);
    let most = -Infinity;
    const mesh = painted[0];
    const at = mesh?.geometry.attributes.position;
    for (let i = 0; at && i < at.count; i += 23) {
      p.fromBufferAttribute(at, i).applyMatrix4(mesh!.matrixWorld);
      const score = side * p.x + p.z * 0.4 - p.y * 0.2;
      if (score > most) {
        most = score;
        best.copy(p);
      }
    }
    return most > -Infinity ? this.rig.worldToLocal(best) : best;
  }

  private paintwork(coat: Coat) {
    const m = this.keep(new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.12, side: THREE.DoubleSide }));
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, coat.shared);
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nuniform mat4 uInto;\nvarying vec3 vOn;\nvarying vec3 vOwn;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvOwn = position;\nvOn = (uInto * modelMatrix * vec4(position, 1.0)).xyz;");
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", `#include <common>\n${POUR}`)
        .replace(
          "#include <map_fragment>",
          /* glsl */ `
          vec3 tint = uTint[0];
          vec4 kind = uKind[0];
          float bead = 0.0;
          vec2 lean = vec2(0.0);
          float rough3 = wobble(vOn);
          for (int i = 1; i < ${MAX}; i++) {
            if (i >= uCount) break;
            float r = uFrom[i].w;
            if (r <= 0.0) continue;
            float f = r - length(vOn - uFrom[i].xyz) + rough3 * min(r * 0.3, 2.2);
            float px = max(fwidth(f), 1e-4);
            float on = smoothstep(-1.2 * px, 1.2 * px, f);
            tint = mix(tint, uTint[i], on);
            kind = mix(kind, uKind[i], on);
            // The edge stands a little proud, like paint still wet.
            float x = clamp(f / 0.7, 0.0, 1.0);
            bead = mix(bead, 8.0 * x * x * (1.0 - x) * (1.0 - x), on);
            lean = mix(lean, 22.9 * x * (1.0 - x) * (1.0 - 2.0 * x) * vec2(dFdx(f), dFdy(f)), on);
          }
          // Wood runs lengthwise: broad rings, then fine fibres, darker in the pores.
          if (kind.w > 0.0) {
            float ring = 0.5 + 0.5 * sin((vOwn.z * 2.1 + n3(vOwn * vec3(0.3, 0.3, 1.1) + 4.0) * 2.6) * 6.283);
            float fibre = n3(vOwn * vec3(1.3, 1.3, 24.0));
            tint *= mix(1.0, 0.62 + 0.34 * ring + 0.26 * fibre, kind.w);
            kind.y += 0.12 * kind.w * (0.5 - fibre);
          }
          diffuseColor.rgb = tint;`,
        )
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(kind.y, 0.12, bead * 0.8);")
        .replace("#include <metalnessmap_fragment>", "float metalnessFactor = kind.x;")
        .replace(
          "#include <normal_fragment_maps>",
          /* glsl */ `#include <normal_fragment_maps>
          { vec3 dx = dFdx(vViewPosition); vec3 dy = dFdy(vViewPosition);
            vec3 r1 = cross(dy, normal); vec3 r2 = cross(normal, dx);
            float det = dot(dx, r1);
            vec3 g = sign(det) * (lean.x * r1 + lean.y * r2);
            normal = normalize(abs(det) * normal + g * 0.3 + 1e-9 * normal); }`,
        )
        .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.clearcoat = clamp(max(kind.z, bead), 0.0, 1.0);");
    };
    return m;
  }

  private kettle(paint: THREE.Material, trim: THREE.Material) {
    const g = new THREE.Group();
    const black = this.keep(new THREE.MeshPhysicalMaterial({ color: "#17181a", roughness: 0.5 }));
    const steel = this.keep(new THREE.MeshPhysicalMaterial({ color: "#c9ccd0", metalness: 1, roughness: 0.3, vertexColors: true, side: THREE.DoubleSide }));
    const under = this.keep(new THREE.MeshPhysicalMaterial({ color: "#8d9094", metalness: 1, roughness: 0.35 }));
    const lid = (this.lid = new THREE.Group());
    g.add(lid);
    const put = (geometry: THREE.BufferGeometry, m: THREE.Material, into = g) => {
      const mesh = new THREE.Mesh(this.keep(geometry), m);
      if (m === paint) this.coats.body.painted.push(mesh);
      if (m === trim) this.coats.trim.painted.push(mesh);
      into.add(mesh);
      return mesh;
    };
    const v = (x: number, y: number) => new THREE.Vector2(x, y);
    const turned = (draw: (p: THREE.Path) => void, n = 120) => {
      const p = new THREE.Path();
      draw(p);
      return new THREE.LatheGeometry(p.getPoints(18), n);
    };

    // The body: wide at the foot, drawn in to the collar.
    put(
      turned((p) => {
        p.moveTo(0.001, 0.12);
        p.lineTo(6.9, 0.12);
        p.quadraticCurveTo(7.75, 0.14, 7.72, 1);
        p.bezierCurveTo(7.62, 3.6, 6.9, 6.4, 5.75, 8.4);
        p.quadraticCurveTo(5.3, 9.16, 4.72, 9.2);
        p.lineTo(4.6, 9.1);
      }),
      paint,
    );
    // Inside it is bare steel, darker the deeper it goes, and it has been filled.
    const inner = turned((p) => {
      p.moveTo(4.6, 9.1);
      p.lineTo(4.52, 8.7);
      p.bezierCurveTo(5.9, 7.4, 7.2, 3.6, 7.3, 1.2);
      p.quadraticCurveTo(7.2, 0.5, 6.4, 0.45);
      p.lineTo(0.001, 0.45);
    });
    const depth = inner.attributes.position!;
    const shade = new Float32Array(depth.count * 3);
    for (let i = 0; i < depth.count; i++) shade.fill(0.12 + 0.88 * Math.max(0, (depth.getY(i) - 3) / 6) ** 1.6, i * 3, i * 3 + 3);
    inner.setAttribute("color", new THREE.BufferAttribute(shade, 3));
    put(inner, steel);
    const water = this.keep(new THREE.MeshPhysicalMaterial({ color: "#5f7f8c", roughness: 0.04, metalness: 0, transparent: true, opacity: 0.72, envMapIntensity: 1.3 }));
    water.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.ripple);
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vPool;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvPool = position.xz;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vPool;\nuniform float uStir;\nuniform float uTime;").replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `#include <normal_fragment_maps>
        { float d = length(vPool) + 1e-3;
          float wave = sin(d * 4.2 - uTime * 11.0) * exp(-d * 0.22) + 0.4 * sin(vPool.x * 1.7 + uTime * 5.0);
          normal = normalize(normal + vec3(vPool.x / d, 0.0, vPool.y / d) * wave * 0.34 * uStir); }`,
      );
    };
    put(new THREE.CircleGeometry(6.2, 64).rotateX(-Math.PI / 2).translate(0, 6.1, 0), water);
    // The handle comes first in its coat, as that is where a finish starts.
    this.grip(trim, put);
    // The lid sits inside the collar with a fine dark gap.
    put(new THREE.CylinderGeometry(4.56, 4.3, 0.34, 96).translate(0, 8.86, 0), under, lid);
    put(
      turned((p) => {
        p.moveTo(4.5, 9);
        p.lineTo(4.5, 9.3);
        p.quadraticCurveTo(4.46, 9.48, 4.2, 9.53);
        p.quadraticCurveTo(2.2, 9.92, 0.001, 9.96);
      }),
      paint,
      lid,
    );
    put(
      turned((p) => {
        p.moveTo(0.62, 9.85);
        p.lineTo(0.56, 10.5);
        p.quadraticCurveTo(1.24, 10.56, 1.3, 11.05);
        p.quadraticCurveTo(1.28, 11.66, 0.001, 11.72);
      }, 64),
      trim,
      lid,
    );
    // The spout leaves low, climbs close to the body and turns over at the top.
    const spout = new THREE.CatmullRomCurve3([v(6.3, 1.9), v(8.3, 2.15), v(10.1, 3.35), v(10.75, 5.5), v(10.6, 7.9), v(11.1, 9.9), v(12.6, 10.95), v(14.1, 10.55)].map((p) => new THREE.Vector3(p.x, p.y, 0)));
    put(tube(spout, (t) => 1.25 - 0.78 * Math.pow(t, 0.62), 1, 110), paint);
    const mouth = put(new THREE.CircleGeometry(0.43, 32), black);
    const end = spout.getTangent(1);
    mouth.position.copy(spout.getPoint(1)).addScaledVector(end, 0.005);
    mouth.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), end);
    g.position.x = -0.8;
    return g;
  }

  private grip(trim: THREE.Material, put: (g: THREE.BufferGeometry, m: THREE.Material) => void) {
    const v = (x: number, y: number) => new THREE.Vector2(x, y);
    // The handle: a slim neck into a long grip.
    const bend = [v(-5.35, 8.35), v(-7.2, 9.35), v(-9.6, 9.75), v(-11.6, 9.05), v(-12.5, 7.1), v(-12.45, 4.6), v(-11.9, 2.4)].map((p) => new THREE.Vector3(p.x, p.y, 0));
    const curve = new THREE.CatmullRomCurve3(bend);
    const round = (t: number) => Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (t - 0.96) / 0.04), 2)));
    put(tube(curve, (t) => (0.5 + 0.42 * Math.min(1, t * 3.2) - 0.14 * t) * round(t), 1.25, 110), trim);
  }

  // A soft contact shadow, so it stands on something.
  private ground() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const c = canvas.getContext("2d")!;
    const fade = c.createRadialGradient(64, 64, 10, 64, 64, 64);
    fade.addColorStop(0, "rgba(0,0,0,.5)");
    fade.addColorStop(0.5, "rgba(0,0,0,.26)");
    fade.addColorStop(0.75, "rgba(0,0,0,.07)");
    fade.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = fade;
    c.fillRect(0, 0, 128, 128);
    const map = this.keep(new THREE.CanvasTexture(canvas));
    const m = this.keep(new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
    const mesh = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(22, 20)), m);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0;
    return mesh;
  }

  private pose() {
    this.rig.rotation.y = this.yaw.at;
    this.rig.updateMatrixWorld();
    const far = WIDE / 2 / Math.tan((FOV * Math.PI) / 360) / Math.max(0.6, this.camera.aspect) * (1 + 0.12 * this.lift.at);
    const a = this.tip.at;
    const e = this.lift.at;
    if (this.lid) {
      // Up, away from the viewer and tipped back, whichever way the kettle is turned.
      const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw.at);
      const back = turn.clone().invert();
      const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0.45, 0, -0.9).normalize(), 0.3 * e);
      this.lid.quaternion.copy(back).multiply(tilt).multiply(turn);
      // It turns about its own middle, not the kettle's foot.
      const mid = new THREE.Vector3(0, 9, 0);
      this.lid.position.copy(mid).sub(mid.clone().applyQuaternion(this.lid.quaternion));
      this.lid.position.add(new THREE.Vector3(0.5 * e * e, 3.9 * e, -3 * e * e).applyQuaternion(back));
    }
    const look = 5.4 + 1.1 * e;
    this.camera.position.set(0, look + Math.sin(a) * far, Math.cos(a) * far);
    this.camera.lookAt(0, look, 0);
    this.camera.updateMatrixWorld();
  }

  private draw() {
    if (this.raf || !this.visible || this.dead) return;
    this.raf = requestAnimationFrame(this.frame);
  }

  private frame = (now: number) => {
    this.raf = 0;
    const dt = this.last && now - this.last < 100 ? (now - this.last) / 1000 : 1 / 60;
    this.last = now;
    let more = false;

    if (!this.held) {
      if (this.rest !== null) {
        const gap = this.rest - this.yaw.at;
        this.yaw.at = this.still || Math.abs(gap) < 0.001 ? this.rest : this.yaw.at + gap * (1 - Math.exp(-dt * 3.4));
        if (this.yaw.at !== this.rest) more = true;
      } else if (this.yaw.v) {
        this.yaw.at += this.yaw.v * dt;
        this.yaw.v *= Math.exp(-dt * 2.6);
        if (this.still || Math.abs(this.yaw.v) < 0.01) this.yaw.v = 0;
        else more = true;
      }
    }
    const tip = this.tip.goal - this.tip.at;
    this.tip.at = this.still || Math.abs(tip) < 0.001 ? this.tip.goal : this.tip.at + tip * (1 - Math.exp(-dt * 9));
    if (this.tip.at !== this.tip.goal) more = true;

    const lid = this.lift;
    for (let i = 0; i < 4; i++) {
      lid.v += ((lid.goal - lid.at) * 150 - lid.v * 20) * (dt / 4);
      lid.at += lid.v * (dt / 4);
    }
    if (this.still || (Math.abs(lid.goal - lid.at) < 0.0008 && Math.abs(lid.v) < 0.01)) {
      lid.at = lid.goal;
      lid.v = 0;
    } else more = true;
    // Never down through the collar.
    lid.at = Math.max(0, lid.at);

    for (const c of Object.values(this.coats)) if (c.run(dt)) more = true;

    // Opening it sends rings across the water; turning it keeps them going.
    const { uStir, uTime } = this.ripple;
    if (lid.at > 0.02) {
      uStir.value = Math.max(Math.min(1, Math.abs(this.yaw.v) * 0.25), uStir.value * Math.exp(-dt * 1.3));
      uTime.value = (uTime.value + dt) % 600;
      if (uStir.value > 0.015) more = true;
      else uStir.value = 0;
    }
    this.pose();
    for (const c of Object.values(this.coats)) c.shared.uInto.value.copy(this.rig.matrixWorld).invert();
    this.renderer.render(this.scene, this.camera);
    if (more) this.draw();
    else this.last = 0;
  };
}

const POUR = /* glsl */ `
uniform vec3 uTint[${MAX}];
uniform vec4 uKind[${MAX}];
uniform vec4 uFrom[${MAX}];
uniform int uCount;
varying vec3 vOn;
varying vec3 vOwn;
float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float wobble(vec3 p) { return (n3(p * 0.3) - 0.5) * 2.0 + (n3(p * 0.7 + 9.0) - 0.5) * 0.5; }`;

// A tube that changes width along its length. `deep` stretches it front to back.
function tube(curve: THREE.Curve<THREE.Vector3>, radius: (t: number) => number, deep: number, steps: number) {
  const around = 28;
  const at: number[] = [];
  const index: number[] = [];
  const up = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = curve.getPointAt(t);
    const side = new THREE.Vector3().crossVectors(curve.getTangentAt(t), up).normalize();
    for (let j = 0; j <= around; j++) {
      const a = (j / around) * Math.PI * 2;
      const r = radius(t);
      at.push(p.x + side.x * Math.cos(a) * r, p.y + side.y * Math.cos(a) * r, Math.sin(a) * r * deep);
      if (i < steps && j < around) {
        const k = i * (around + 1) + j;
        index.push(k, k + 1, k + around + 1, k + 1, k + around + 2, k + around + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  // Close the seam, where the first and last point of a ring meet.
  const n = g.attributes.normal!;
  for (let i = 0; i <= steps; i++) {
    const [a, b] = [i * (around + 1), i * (around + 1) + around];
    const m = new THREE.Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
    n.setXYZ(a, m.x, m.y, m.z);
    n.setXYZ(b, m.x, m.y, m.z);
  }
  return g;
}

// A product photographer's room: one big soft light above, strips either side.
function softboxes() {
  const scene = new THREE.Scene();
  const geometry = new THREE.BoxGeometry();
  const made: { dispose(): void }[] = [geometry];
  const box = (x: number, y: number, z: number, w: number, h: number, light: number) => {
    const m = new THREE.MeshBasicMaterial();
    m.color.setScalar(light);
    made.push(m);
    const b = new THREE.Mesh(geometry, m);
    b.position.set(x, y, z);
    b.scale.set(w, h, 0.1);
    b.lookAt(0, 0, 0);
    scene.add(b);
  };
  // The walls fall off towards the floor, which is what gives bare metal its shape.
  const walls = new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true });
  const shell = new THREE.BoxGeometry(1, 1, 1, 1, 12, 1);
  const y = shell.attributes.position!;
  const shade = new Float32Array(y.count * 3);
  for (let i = 0; i < y.count; i++) shade.fill(0.16 + 0.95 * Math.pow(y.getY(i) + 0.5, 1.5), i * 3, i * 3 + 3);
  shell.setAttribute("color", new THREE.BufferAttribute(shade, 3));
  made.push(walls, shell);
  const room = new THREE.Mesh(shell, walls);
  room.scale.setScalar(40);
  scene.add(room);
  box(0, 16, 4, 18, 12, 5);
  box(-16, 5, 6, 5, 18, 7);
  box(16, 4, 3, 3, 18, 6);
  box(0, -17, 0, 40, 40, 0.3);
  box(0, 7, -17, 26, 5, 3);
  // Black flags beside the strips, for a crisp dark line in the metal.
  box(-9.5, 4, 14, 2.4, 20, 0.05);
  box(12.5, 4, 12, 2, 20, 0.05);
  return { scene, dispose: () => made.forEach((m) => m.dispose()) };
}
