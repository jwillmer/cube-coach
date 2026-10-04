// The 3D cube view. Renders a 54-facelet state; never owns cube logic (docs/adr/0001).
//
// Render-from-state: every cubie sits at its home position and its stickers are coloured from
// `facelets`. A turn is animated by rotating the affected cubies about the move axis; when the
// parent then passes the post-move `facelets`, every cubie snaps back home and is recoloured,
// so the view can never drift from the state.
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  type MutableRefObject,
} from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { STICKERS, locatePiece, moveGeometry, parseMoves, type PieceId } from '@shared/cube';
import type { CubeViewHandle, CubeViewProps, ViewPreset } from './types';
import { FlatCube, WebGLBoundary, webglAvailable } from './NoWebGL';
import { pickSticker, swipeToMove, type Vec2, type Vec3 } from './swipe';

// --- static geometry -----------------------------------------------------------------------

const CUBIE_SIZE = 0.96;
const STICKER_SIZE = 0.82;
const SWIPE_THRESHOLD_PX = 14;
/** Near-diagonal drags: wait for more movement while the two candidate axes score within 15 %. */
const SWIPE_AMBIGUITY = 0.15;
/** ...but decide anyway once the drag is this long. */
const SWIPE_DECIDE_PX = 48;
const SKELETON_BODY_OPACITY = 0.08;
const SKELETON_STICKER_OPACITY = 0.12;
/** Skeleton with no focus pieces: the whole cube as glass, so you can see how the layers move. */
const GLASS_BODY_OPACITY = 0.22;
const GLASS_STICKER_OPACITY = 0.5;
/** Camera directions of the preset views (the cube stays upright in all of them). */
const PRESET_DIR: Record<ViewPreset, THREE.Vector3> = {
  'front-right': new THREE.Vector3(1, 0.95, 1.55).normalize(), // U, F, R
  'front-left': new THREE.Vector3(-1, 0.95, 1.55).normalize(), // U, F, L
  below: new THREE.Vector3(1, -0.95, 1.55).normalize(), // D, F, R
};
const DEFAULT_PRESET: ViewPreset = 'front-right';
const VIEW_ANIM_MS = 350;
/**
 * Radius the camera keeps in view. With 3 the cube fills ~70 % of the shorter canvas side,
 * leaving empty space around it where a drag orbits instead of turning (and room for the arrow).
 */
const FIT_RADIUS = 3;
const FOV = 35;

interface Cubie {
  pos: Vec3;
  home: THREE.Vector3;
  stickers: number[]; // facelet indices on this cubie
}

const posKey = (p: readonly number[]) => p.join(',');

const CUBIES: Cubie[] = (() => {
  const list: Cubie[] = [];
  for (let x = -1; x <= 1; x++)
    for (let y = -1; y <= 1; y++)
      for (let z = -1; z <= 1; z++) {
        if (x === 0 && y === 0 && z === 0) continue;
        const pos: Vec3 = [x, y, z];
        const stickers = STICKERS.flatMap((s, i) => (posKey(s.pos) === posKey(pos) ? [i] : []));
        list.push({ pos, home: new THREE.Vector3(x, y, z), stickers });
      }
  return list;
})();
const CUBIE_BY_POS = new Map(CUBIES.map((c, k) => [posKey(c.pos), k]));
const STICKER_BY_KEY = new Map(STICKERS.map((s, i) => [posKey(s.pos) + '|' + posKey(s.normal), i]));

function pieceHome(id: PieceId): Vec3 {
  const p = [0, 0, 0];
  for (const f of id) {
    if (f === 'U') p[1]! += 1;
    else if (f === 'D') p[1]! -= 1;
    else if (f === 'R') p[0]! += 1;
    else if (f === 'L') p[0]! -= 1;
    else if (f === 'F') p[2]! += 1;
    else if (f === 'B') p[2]! -= 1;
  }
  return p as unknown as Vec3;
}

function roundedSquare(size: number, radius: number): THREE.ShapeGeometry {
  const h = size / 2;
  const s = new THREE.Shape();
  s.moveTo(-h + radius, -h);
  s.lineTo(h - radius, -h);
  s.quadraticCurveTo(h, -h, h, -h + radius);
  s.lineTo(h, h - radius);
  s.quadraticCurveTo(h, h, h - radius, h);
  s.lineTo(-h + radius, h);
  s.quadraticCurveTo(-h, h, -h, h - radius);
  s.lineTo(-h, -h + radius);
  s.quadraticCurveTo(-h, -h, -h + radius, -h);
  return new THREE.ShapeGeometry(s, 4);
}

const BODY_GEOMETRY = new RoundedBoxGeometry(CUBIE_SIZE, CUBIE_SIZE, CUBIE_SIZE, 3, 0.09);
const STICKER_GEOMETRY = roundedSquare(STICKER_SIZE, 0.13);
const Z = new THREE.Vector3(0, 0, 1);
/** Sticker placement relative to its cubie. */
const STICKER_LOCAL = STICKERS.map((s) => {
  const n = new THREE.Vector3(...s.normal);
  return {
    position: n.clone().multiplyScalar(CUBIE_SIZE / 2 + 0.003),
    quaternion: new THREE.Quaternion().setFromUnitVectors(Z, n),
  };
});

const AXIS_VEC = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const AXIS_IDX = { x: 0, y: 1, z: 2 } as const;

// --- colour helpers ------------------------------------------------------------------------

let colourCtx: CanvasRenderingContext2D | null | undefined;
/** Any CSS colour → a THREE.Color (falls back when the browser can't express it as rgb/hex). */
function cssColour(css: string, fallback: string): THREE.Color {
  if (colourCtx === undefined) colourCtx = document.createElement('canvas').getContext('2d');
  let value = css.trim() || fallback;
  if (colourCtx) {
    colourCtx.fillStyle = fallback;
    colourCtx.fillStyle = value;
    value = String(colourCtx.fillStyle);
  }
  if (!/^(#|rgb)/i.test(value)) value = fallback;
  return new THREE.Color().setStyle(value, THREE.SRGBColorSpace);
}

function accentColour(): THREE.Color {
  const v = getComputedStyle(document.documentElement).getPropertyValue('--accent');
  return cssColour(v, '#f5b400');
}

function setTranslucent(m: THREE.Material, translucent: boolean, opacity: number) {
  if (m.transparent !== translucent) m.needsUpdate = true;
  m.transparent = translucent;
  m.opacity = translucent ? opacity : 1;
  m.depthWrite = !translucent;
}

/** First token of a move string, or null if it isn't a valid move. */
function firstToken(move: string | null): string | null {
  if (!move) return null;
  try {
    return parseMoves(move)[0] ?? null;
  } catch {
    return null;
  }
}

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

// --- highlight arrow -----------------------------------------------------------------------

class ArcCurve extends THREE.Curve<THREE.Vector3> {
  constructor(
    private centre: THREE.Vector3,
    private u: THREE.Vector3,
    private v: THREE.Vector3,
    private radius: number,
    private from: number,
    private to: number,
  ) {
    super();
  }
  override getPoint(t: number, target = new THREE.Vector3()) {
    const a = this.from + (this.to - this.from) * t;
    return target
      .copy(this.centre)
      .addScaledVector(this.u, Math.cos(a) * this.radius)
      .addScaledVector(this.v, Math.sin(a) * this.radius);
  }
}

const ARROW_RADIUS = 2.3;
// The arc sweeps across the camera side and ends just past it, so the head is seen side-on.
const ARROW_BEFORE = (100 * Math.PI) / 180;
const ARROW_AFTER = (25 * Math.PI) / 180;

function LayerArrow({ token, colour }: { token: string; colour: THREE.Color }) {
  const camera = useThree((s) => s.camera);
  const parts = useMemo(() => {
    const g = moveGeometry(token);
    // Direction: a half turn shows the direction of its plain move.
    let sign: number = g.quarterTurns;
    if (g.quarterTurns === 2) {
      sign = moveGeometry(token.replace(/2'?$/, '')).quarterTurns;
      if (token.endsWith("2'")) sign = -sign;
    }
    const axis = AXIS_VEC[g.axis];
    const u = g.axis === 'x' ? AXIS_VEC.y : g.axis === 'y' ? AXIS_VEC.z : AXIS_VEC.x;
    const v = new THREE.Vector3().crossVectors(axis, u); // u × v = axis (right-handed)
    const c = g.layers.reduce<number>((a, b) => a + b, 0) / g.layers.length;
    const centre = axis.clone().multiplyScalar(c);
    // Centre the arc on the side of the cube facing the camera.
    const cam = camera.position.clone().normalize();
    const mid = Math.atan2(cam.dot(v), cam.dot(u));
    const from = mid - sign * ARROW_BEFORE;
    const to = mid + sign * ARROW_AFTER;
    const curve = new ArcCurve(centre, u, v, ARROW_RADIUS, from, to);
    const tube = new THREE.TubeGeometry(curve, 64, 0.055, 10, false);
    const end = curve.getPoint(1);
    const tangent = u
      .clone()
      .multiplyScalar(-Math.sin(to))
      .addScaledVector(v, Math.cos(to))
      .multiplyScalar(sign)
      .normalize();
    const headQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
    const headPos = end.clone().addScaledVector(tangent, 0.2);
    return { tube, headQ, headPos };
  }, [token, camera]);
  useEffect(() => () => parts.tube.dispose(), [parts]);
  return (
    <group renderOrder={10}>
      <mesh geometry={parts.tube} raycast={() => null}>
        <meshBasicMaterial color={colour} toneMapped={false} />
      </mesh>
      <mesh position={parts.headPos} quaternion={parts.headQ} raycast={() => null}>
        <coneGeometry args={[0.2, 0.48, 20]} />
        <meshBasicMaterial color={colour} toneMapped={false} />
      </mesh>
    </group>
  );
}

// --- scene ---------------------------------------------------------------------------------

interface Anim {
  cubies: number[];
  axis: THREE.Vector3;
  angle: number;
  duration: number;
  start: number | null;
  resolve: () => void;
  timer: ReturnType<typeof setTimeout>;
}

interface Gesture {
  pointerId: number;
  x: number;
  y: number;
  index: number;
  done: boolean;
}

interface SceneApi {
  animateMove(move: string, ms: number): Promise<void>;
  resetView(): void;
  setView(preset: ViewPreset): void;
}

interface CamAnim {
  from: THREE.Quaternion; // rotation taking +z to the start direction
  to: THREE.Quaternion;
  fromDist: number;
  toDist: number;
  start: number | null;
}

function Scene(props: CubeViewProps & { apiRef: MutableRefObject<SceneApi | null> }) {
  const { facelets, colours, body, skeleton, focus, highlightMove, lockView = false, apiRef } = props;
  const { camera, gl, size, invalidate } = useThree();
  const controls = useRef<OrbitControlsImpl | null>(null);
  const groups = useRef<(THREE.Group | null)[]>([]);
  const anim = useRef<Anim | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const latest = useRef(props);
  latest.current = props;

  const bodyMats = useMemo(
    () => CUBIES.map(() => new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.05 })),
    [],
  );
  const stickerMats = useMemo(
    () =>
      STICKERS.map(
        () => new THREE.MeshPhysicalMaterial({ roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.25 }),
      ),
    [],
  );
  useEffect(
    () => () => {
      bodyMats.forEach((m) => m.dispose());
      stickerMats.forEach((m) => m.dispose());
    },
    [bodyMats, stickerMats],
  );

  const token = firstToken(highlightMove);
  const accent = useMemo(() => accentColour(), []);

  // --- layer rotations ---
  const resetRotations = useCallback(() => {
    for (const [k, c] of CUBIES.entries()) {
      const g = groups.current[k];
      if (!g) continue;
      g.position.copy(c.home);
      g.quaternion.identity();
    }
    invalidate();
  }, [invalidate]);

  const finishAnim = useCallback(() => {
    const a = anim.current;
    if (!a) return;
    anim.current = null;
    clearTimeout(a.timer);
    applyRotation(a, a.angle);
    a.resolve();
    invalidate();
  }, [invalidate]);

  function applyRotation(a: Anim, angle: number) {
    const q = new THREE.Quaternion().setFromAxisAngle(a.axis, angle);
    for (const k of a.cubies) {
      const g = groups.current[k];
      if (!g) continue;
      g.position.copy(CUBIES[k]!.home).applyQuaternion(q);
      g.quaternion.copy(q);
    }
  }

  // A new state arrived: snap every cubie home (the colours below show the result).
  useLayoutEffect(() => {
    finishAnim();
    resetRotations();
  }, [facelets, finishAnim, resetRotations]);

  useFrame(() => {
    const a = anim.current;
    if (!a) return;
    const now = performance.now();
    if (a.start === null) a.start = now;
    const t = Math.min(1, (now - a.start) / a.duration);
    if (t >= 1) finishAnim();
    else {
      applyRotation(a, a.angle * easeInOut(t));
      invalidate();
    }
  });

  // --- colours, skeleton, highlight ---
  useLayoutEffect(() => {
    const bodyColour = cssColour(body, '#111111');
    const solid = new Set<number>();
    if (skeleton) {
      for (const id of focus) {
        try {
          const k = CUBIE_BY_POS.get(posKey(pieceHome(locatePiece(facelets, id).position)));
          if (k !== undefined) solid.add(k);
        } catch {
          // Piece not on the cube (invalid painted state): nothing to show.
        }
      }
    }
    const lit = new Set<number>();
    if (token) {
      const g = moveGeometry(token);
      CUBIES.forEach((c, k) => {
        if ((g.layers as number[]).includes(c.pos[AXIS_IDX[g.axis]])) lit.add(k);
      });
    }
    const colourCache = new Map<string, THREE.Color>();
    const glass = skeleton && solid.size === 0;
    const bodyOpacity = glass ? GLASS_BODY_OPACITY : SKELETON_BODY_OPACITY;
    const stickerOpacity = glass ? GLASS_STICKER_OPACITY : SKELETON_STICKER_OPACITY;
    CUBIES.forEach((c, k) => {
      const ghost = skeleton && !solid.has(k);
      const bm = bodyMats[k]!;
      bm.color.copy(bodyColour);
      bm.emissive.copy(accent);
      bm.emissiveIntensity = lit.has(k) ? 0.45 : 0;
      setTranslucent(bm, ghost, bodyOpacity);
      for (const i of c.stickers) {
        const face = facelets[i] as keyof typeof colours;
        let col = colourCache.get(face);
        if (!col) {
          col = cssColour(colours[face] ?? '#888', '#888888');
          colourCache.set(face, col);
        }
        const sm = stickerMats[i]!;
        sm.color.copy(col);
        setTranslucent(sm, ghost, stickerOpacity);
      }
    });
    invalidate();
  }, [facelets, colours, body, skeleton, focus, token, accent, bodyMats, stickerMats, invalidate]);

  // --- camera ---
  const fitDistance = useMemo(() => {
    const vHalf = THREE.MathUtils.degToRad(FOV / 2);
    const hHalf = Math.atan(Math.tan(vHalf) * (size.width / Math.max(1, size.height)));
    return FIT_RADIUS / Math.sin(Math.min(vHalf, hHalf));
  }, [size.width, size.height]);

  // Preset views: the camera swings along the sphere (slerp) and returns to the fit distance.
  const camAnim = useRef<CamAnim | null>(null);
  /** The preset the view shows (or is heading to); null once the user orbits away. */
  const currentPreset = useRef<ViewPreset | null>(props.viewPreset ?? DEFAULT_PRESET);
  const applyCamera = useCallback(
    (dir: THREE.Vector3, dist: number) => {
      camera.position.copy(dir).multiplyScalar(dist);
      camera.up.set(0, 1, 0);
      camera.lookAt(0, 0, 0);
      const c = controls.current;
      if (c) {
        c.target.set(0, 0, 0);
        c.update();
      }
      invalidate();
    },
    [camera, invalidate],
  );
  const setView = useCallback(
    (preset: ViewPreset, animate = true) => {
      currentPreset.current = preset;
      const to = PRESET_DIR[preset];
      const from = camera.position.clone().normalize();
      if (!animate || from.angleTo(to) < 1e-3) {
        camAnim.current = null;
        applyCamera(to, fitDistance);
        return;
      }
      camAnim.current = {
        from: new THREE.Quaternion().setFromUnitVectors(Z, from),
        to: new THREE.Quaternion().setFromUnitVectors(Z, to),
        fromDist: camera.position.length(),
        toDist: fitDistance,
        start: null,
      };
      invalidate();
    },
    [camera, fitDistance, applyCamera, invalidate],
  );
  useFrame(() => {
    const a = camAnim.current;
    if (!a) return;
    const now = performance.now();
    if (a.start === null) a.start = now;
    const t = Math.min(1, (now - a.start) / VIEW_ANIM_MS);
    const k = easeInOut(t);
    const dir = Z.clone().applyQuaternion(a.from.clone().slerp(a.to, k));
    applyCamera(dir, a.fromDist + (a.toDist - a.fromDist) * k);
    if (t >= 1) camAnim.current = null;
  });

  const presetProp = useRef(props.viewPreset); // last preset prop seen
  const resetView = useCallback(() => {
    setView(DEFAULT_PRESET);
    latest.current.onViewPresetChange?.(DEFAULT_PRESET);
  }, [setView]);

  // Keep the cube fitted when the container resizes (keeps the current viewing direction).
  const fitted = useRef(false);
  useLayoutEffect(() => {
    if (!fitted.current) {
      fitted.current = true;
      setView(currentPreset.current ?? DEFAULT_PRESET, false);
      return;
    }
    if (camAnim.current) camAnim.current.toDist = fitDistance;
    camera.position.setLength(fitDistance);
    controls.current?.update();
    invalidate();
  }, [fitDistance, camera, setView, invalidate]);

  // The parent changed the preset: animate there.
  useEffect(() => {
    if (props.viewPreset === presetProp.current) return;
    presetProp.current = props.viewPreset;
    if (props.viewPreset) setView(props.viewPreset);
  }, [props.viewPreset, setView]);

  // The user orbiting (or zooming) leaves the preset; a mere tap on the background does not.
  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    let user = false;
    const onStart = () => {
      user = true;
    };
    const onEnd = () => {
      user = false;
    };
    const onChange = () => {
      if (!user || currentPreset.current === null) return;
      camAnim.current = null;
      currentPreset.current = null;
      latest.current.onViewPresetChange?.(null);
    };
    c.addEventListener('start', onStart);
    c.addEventListener('end', onEnd);
    c.addEventListener('change', onChange);
    return () => {
      c.removeEventListener('start', onStart);
      c.removeEventListener('end', onEnd);
      c.removeEventListener('change', onChange);
    };
  }, []);

  // Locked view: OrbitControls off entirely (no orbit, zoom or pan).
  useEffect(() => {
    if (controls.current) controls.current.enabled = !lockView && !gesture.current;
  }, [lockView]);

  // --- imperative API ---
  apiRef.current = {
    resetView,
    setView: (preset) => setView(preset),
    animateMove(move, ms) {
      finishAnim();
      resetRotations(); // start from the current facelets
      const t = firstToken(move);
      if (!t) return Promise.reject(new Error(`Not a move: ${move}`));
      const g = moveGeometry(t);
      const cubies = CUBIES.flatMap((c, k) =>
        (g.layers as number[]).includes(c.pos[AXIS_IDX[g.axis]]) ? [k] : [],
      );
      const angle = (g.quarterTurns * Math.PI) / 2;
      return new Promise<void>((resolve) => {
        const a: Anim = {
          cubies,
          axis: AXIS_VEC[g.axis],
          angle,
          duration: Math.max(1, ms),
          start: null,
          resolve: () => {
            resolve();
            // If no new state arrives (parent declined, or the move left the facelets equal),
            // the home pose is already the truth: snap back.
            const before = latest.current.facelets;
            setTimeout(() => {
              if (!anim.current && latest.current.facelets === before) resetRotations();
            }, 300);
          },
          // rAF stops in background tabs; never leave the caller hanging.
          timer: setTimeout(() => finishAnim(), ms + 400),
        };
        anim.current = a;
        if (ms <= 0) finishAnim();
        else invalidate();
      });
    },
  };
  useEffect(() => () => finishAnim(), [finishAnim]);

  // --- swipe-to-turn and double-tap ---
  const project = useCallback(
    (p: Vec3): Vec2 => {
      const v = new THREE.Vector3(...p).project(camera);
      const r = gl.domElement.getBoundingClientRect();
      return [(v.x * r.width) / 2, (-v.y * r.height) / 2];
    },
    [camera, gl],
  );

  /**
   * Turning wins over orbiting: a press on the cube or within the 1.25× turn zone around it
   * picks a sticker (see pickSticker); only presses clearly outside it orbit.
   */
  const activePointers = useRef(new Set<number>());
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const pickAt = useCallback(
    (clientX: number, clientY: number): number | null => {
      const r = gl.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const o = raycaster.ray.origin;
      const d = raycaster.ray.direction;
      const hit = pickSticker([o.x, o.y, o.z], [d.x, d.y, d.z]);
      if (!hit) return null;
      const k = posKey(hit.pos) + '|' + posKey(hit.normal);
      return STICKER_BY_KEY.get(k) ?? null;
    },
    [gl, camera, raycaster],
  );

  useEffect(() => {
    const host = gl.domElement.parentElement ?? gl.domElement;
    let tap: { id: number; x: number; y: number; t: number } | null = null;
    let lastTap: { x: number; y: number; t: number } | null = null;

    const pointers = activePointers.current;
    const endGesture = () => {
      gesture.current = null;
      if (controls.current) controls.current.enabled = !latest.current.lockView;
    };
    // Capture phase on the canvas' parent: runs before OrbitControls sees the press, so a
    // press in the turn zone can switch orbiting off first.
    const down = (ev: PointerEvent) => {
      pointers.add(ev.pointerId);
      tap = pointers.size === 1 ? { id: ev.pointerId, x: ev.clientX, y: ev.clientY, t: ev.timeStamp } : null;
      // A second finger turns a pending swipe into pinch/orbit.
      if (pointers.size > 1) {
        if (gesture.current && !gesture.current.done) endGesture();
        return;
      }
      if (gesture.current || latest.current.interactive === false) return;
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      const index = pickAt(ev.clientX, ev.clientY);
      if (index === null) return; // clearly outside the cube: orbit (unless locked)
      gesture.current = { pointerId: ev.pointerId, x: ev.clientX, y: ev.clientY, index, done: false };
      if (controls.current) controls.current.enabled = false;
    };
    const move = (ev: PointerEvent) => {
      const g = gesture.current;
      if (!g || g.done || ev.pointerId !== g.pointerId) return;
      const dx = ev.clientX - g.x;
      const dy = ev.clientY - g.y;
      const len = Math.hypot(dx, dy);
      if (len < SWIPE_THRESHOLD_PX) return;
      const s = STICKERS[g.index]!;
      const m = swipeToMove(s.pos, s.normal, [dx, dy], project, len < SWIPE_DECIDE_PX ? SWIPE_AMBIGUITY : 0);
      if (!m && len < SWIPE_DECIDE_PX) return; // too diagonal to tell yet
      g.done = true;
      if (m) latest.current.onSwipeMove?.(m);
    };
    const up = (ev: PointerEvent) => {
      pointers.delete(ev.pointerId);
      const onSticker = gesture.current?.pointerId === ev.pointerId;
      if (onSticker) endGesture();
      // Double-tap / double-click on the background resets the view.
      if (tap && tap.id === ev.pointerId && !onSticker) {
        const still = Math.hypot(ev.clientX - tap.x, ev.clientY - tap.y) < 8;
        const quick = ev.timeStamp - tap.t < 300;
        if (still && quick) {
          if (lastTap && ev.timeStamp - lastTap.t < 350 && Math.hypot(ev.clientX - lastTap.x, ev.clientY - lastTap.y) < 30) {
            lastTap = null;
            if (!latest.current.lockView) apiRef.current?.resetView();
          } else lastTap = { x: ev.clientX, y: ev.clientY, t: ev.timeStamp };
        } else lastTap = null;
      }
      tap = null;
    };
    const cancel = (ev: PointerEvent) => {
      pointers.delete(ev.pointerId);
      if (gesture.current?.pointerId === ev.pointerId) endGesture();
      tap = null;
    };
    host.addEventListener('pointerdown', down, true);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    return () => {
      host.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
  }, [gl, project, pickAt, apiRef]);

  return (
    <>
      <ambientLight intensity={0.9} />
      <hemisphereLight args={['#ffffff', '#5a5a66', 0.9]} />
      <directionalLight position={[4, 8, 6]} intensity={2.2} />
      <directionalLight position={[-6, -3, -5]} intensity={0.6} />
      <group>
        {CUBIES.map((c, k) => (
          <group
            key={k}
            ref={(g) => {
              groups.current[k] = g;
            }}
            position={c.home}
          >
            <mesh geometry={BODY_GEOMETRY} material={bodyMats[k]} />
            {c.stickers.map((i) => (
              <mesh
                key={i}
                geometry={STICKER_GEOMETRY}
                material={stickerMats[i]}
                position={STICKER_LOCAL[i]!.position}
                quaternion={STICKER_LOCAL[i]!.quaternion}
              />
            ))}
          </group>
        ))}
      </group>
      {token && <LayerArrow token={token} colour={accent} />}
      <OrbitControls
        ref={controls as never}
        makeDefault
        enabled={!lockView}
        enablePan={false}
        enableDamping
        dampingFactor={0.12}
        rotateSpeed={0.8}
        minDistance={fitDistance * 0.55}
        maxDistance={fitDistance * 1.8}
      />
    </>
  );
}

const CubeView = forwardRef<CubeViewHandle, CubeViewProps>(function CubeView(props, ref) {
  const api = useRef<SceneApi | null>(null);
  useImperativeHandle(
    ref,
    () => ({
      // Without a 3D view (no WebGL) a turn just takes its time, so the player keeps its rhythm.
      animateMove: (move, ms) =>
        api.current?.animateMove(move, ms) ?? new Promise<void>((done) => window.setTimeout(done, ms)),
      resetView: () => api.current?.resetView(),
      setView: (preset) => api.current?.setView(preset),
    }),
    [],
  );
  return (
    <div
      className={props.className}
      style={{ position: 'relative', width: '100%', height: '100%', touchAction: 'none' }}
    >
      {!webglAvailable ? (
        <FlatCube facelets={props.facelets} />
      ) : (
      <WebGLBoundary fallback={<FlatCube facelets={props.facelets} />}>
      <Canvas
        frameloop="demand"
        flat
        dpr={[1, 2]}
        gl={{ alpha: true, antialias: true }}
        camera={{ fov: FOV, near: 0.1, far: 100, position: [4, 4, 6] }}
        style={{ touchAction: 'none' }}
      >
        <Scene {...props} apiRef={api} />
      </Canvas>
      </WebGLBoundary>
      )}
    </div>
  );
});

export default CubeView;
