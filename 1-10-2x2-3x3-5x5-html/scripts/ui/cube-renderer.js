import * as THREE from "three";

// Three.js отвечает за сцену и жесты, а модель Cube хранит состояние головоломки.
const views = new WeakMap();
const axisIndex = { x: 0, y: 1, z: 2 };
const axisNames = ["x", "y", "z"];
const stickerColors = {
  white: 0xffffff,
  yellow: 0xffd500,
  green: 0x009e60,
  blue: 0x0051ba,
  red: 0xc41e3a,
  orange: 0xff5800,
};
const stickerFaces = [
  { normal: [1, 0, 0], position: [0.478, 0, 0], rotation: [0, Math.PI / 2, 0] },
  { normal: [-1, 0, 0], position: [-0.478, 0, 0], rotation: [0, -Math.PI / 2, 0] },
  { normal: [0, 1, 0], position: [0, 0.478, 0], rotation: [-Math.PI / 2, 0, 0] },
  { normal: [0, -1, 0], position: [0, -0.478, 0], rotation: [Math.PI / 2, 0, 0] },
  { normal: [0, 0, 1], position: [0, 0, 0.478], rotation: [0, 0, 0] },
  { normal: [0, 0, -1], position: [0, 0, -0.478], rotation: [0, Math.PI, 0] },
];

export function renderCube(container, cube, onSwipe) {
  const view = getView(container);
  view.onSwipe = onSwipe;
  view.cube = cube;

  if (view.size !== cube.size) {
    clearCubelets(view);
    view.size = cube.size;
    setCameraDistance(view);
  }

  const stickers = cube.getStickers();
  view.stickersByPiece = new Map();
  for (const sticker of stickers) {
    if (!view.stickersByPiece.has(sticker.pieceId)) view.stickersByPiece.set(sticker.pieceId, new Map());
    view.stickersByPiece.get(sticker.pieceId).set(sticker.localNormal.join(","), sticker);
  }

  // Рисуем только кубики внешней оболочки; внутренние детали не видны.
  const visiblePieces = new Set();
  for (const piece of cube.getPieces()) {
    const pieceStickers = view.stickersByPiece.get(piece.id);
    if (!pieceStickers?.size) continue;
    visiblePieces.add(piece.id);
    let group = view.pieces.get(piece.id);
    if (!group) {
      group = createPieceGroup(view, piece, pieceStickers);
      view.pieces.set(piece.id, group);
      view.cubeRoot.add(group);
    }
    updatePiece(group, piece);
  }

  for (const [id, group] of view.pieces) {
    if (!visiblePieces.has(id)) {
      view.cubeRoot.remove(group);
      view.pieces.delete(id);
    }
  }

  resizeView(view);
}

function getView(container) {
  let view = views.get(container);
  if (view) return view;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 120);
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.domElement.className = "cube-canvas";
  renderer.domElement.setAttribute("aria-hidden", "true");
  container.replaceChildren(renderer.domElement);

  // Мягкий студийный свет подчёркивает объём и скруглённые края деталей.
  scene.add(new THREE.AmbientLight(0xffffff, 0.6));
  scene.add(new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 0.8));
  const keyLight = new THREE.DirectionalLight(0xfffaf0, 1.5);
  keyLight.position.set(6, 9, 8);
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0xbfdbfe, 0.7);
  fillLight.position.set(-8, 4, -7);
  scene.add(fillLight);

  const cubeRoot = new THREE.Group();
  scene.add(cubeRoot);
  const bodyGeometry = createBeveledBodyGeometry(0.94);
  const bodyMaterial = new THREE.MeshStandardMaterial({ color: 0x10131a, roughness: 0.26, metalness: 0.14 });
  const stickerGeometry = createRoundedStickerGeometry(0.79, 0.11);
  const stickerMaterials = new Map(Object.entries(stickerColors).map(([name, color]) => [
    name,
    new THREE.MeshStandardMaterial({ color, roughness: 0.16, metalness: 0.05 }),
  ]));

  view = {
    container,
    scene,
    camera,
    renderer,
    cubeRoot,
    bodyGeometry,
    bodyMaterial,
    stickerGeometry,
    stickerMaterials,
    pieces: new Map(),
    stickerMeshes: [],
    raycastTargets: [],
    raycaster: new THREE.Raycaster(),
    pointer: new THREE.Vector2(),
    orbit: {
      theta: Math.PI / 4,
      targetTheta: Math.PI / 4,
      phi: Math.PI / 3.1,
      targetPhi: Math.PI / 3.1,
      radius: 5.5,
      targetRadius: 5.5,
    },
    activePointers: new Map(),
    pinchStartDistance: 0,
    pinchStartRadius: 5.5,
    size: 0,
    start: null,
    preview: null,
  };
  views.set(container, view);
  renderer.setAnimationLoop(() => {
    updateCameraPosition(view);
    renderer.render(scene, camera);
  });
  updateCameraPosition(view, true);

  const canvas = renderer.domElement;
  canvas.addEventListener("pointerdown", (event) => startPointer(view, event));
  canvas.addEventListener("pointermove", (event) => movePointer(view, event));
  canvas.addEventListener("pointerup", (event) => endPointer(view, event));
  canvas.addEventListener("pointercancel", (event) => cancelPointer(view, event));
  canvas.addEventListener("wheel", (event) => zoomView(view, event), { passive: false });

  if ("ResizeObserver" in window) {
    view.resizeObserver = new ResizeObserver(() => resizeView(view));
    view.resizeObserver.observe(container);
  } else {
    window.addEventListener("resize", () => resizeView(view));
  }

  return view;
}

// Корпус кубика с мягкими фасками — геометрия общая для всех деталей.
function createBeveledBodyGeometry(size) {
  const bevel = 0.055;
  const inner = size - bevel * 2;
  const half = inner / 2;
  const radius = 0.04;
  const shape = new THREE.Shape();
  shape.moveTo(-half + radius, -half);
  shape.lineTo(half - radius, -half);
  shape.quadraticCurveTo(half, -half, half, -half + radius);
  shape.lineTo(half, half - radius);
  shape.quadraticCurveTo(half, half, half - radius, half);
  shape.lineTo(-half + radius, half);
  shape.quadraticCurveTo(-half, half, -half, half - radius);
  shape.lineTo(-half, -half + radius);
  shape.quadraticCurveTo(-half, -half, -half + radius, -half);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: inner,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: bevel,
    bevelThickness: bevel,
  });
  geometry.center();
  return geometry;
}

// Отдельная объёмная наклейка со скруглёнными углами.
function createRoundedStickerGeometry(size, radius) {
  const half = size / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-half + radius, -half);
  shape.lineTo(half - radius, -half);
  shape.quadraticCurveTo(half, -half, half, -half + radius);
  shape.lineTo(half, half - radius);
  shape.quadraticCurveTo(half, half, half - radius, half);
  shape.lineTo(-half + radius, half);
  shape.quadraticCurveTo(-half, half, -half, half - radius);
  shape.lineTo(-half, -half + radius);
  shape.quadraticCurveTo(-half, -half, -half + radius, -half);
  return new THREE.ExtrudeGeometry(shape, {
    depth: 0.014,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.01,
    bevelThickness: 0.01,
  });
}

function createPieceGroup(view, piece, stickers) {
  const group = new THREE.Group();
  group.userData.pieceId = piece.id;
  const body = new THREE.Mesh(view.bodyGeometry, view.bodyMaterial);
  body.userData.pieceId = piece.id;
  group.add(body);
  view.raycastTargets.push(body);

  for (const face of stickerFaces) {
    const sticker = stickers.get(face.normal.join(","));
    if (!sticker) continue;
    const mesh = new THREE.Mesh(view.stickerGeometry, view.stickerMaterials.get(sticker.color));
    mesh.position.set(...face.position);
    mesh.rotation.set(...face.rotation);
    mesh.userData.pieceId = piece.id;
    group.add(mesh);
    view.stickerMeshes.push(mesh);
    view.raycastTargets.push(mesh);
  }
  return group;
}

function updatePiece(group, piece) {
  // Координаты модели идут с шагом 2, а детали в 3D стоят с шагом 1.
  group.position.set(piece.position[0] / 2, piece.position[1] / 2, piece.position[2] / 2);
  group.quaternion.setFromRotationMatrix(orientationMatrix(piece.orientation));
}

function orientationMatrix([a, b, c, d, e, f, g, h, i]) {
  return new THREE.Matrix4().set(
    a, d, g, 0,
    b, e, h, 0,
    c, f, i, 0,
    0, 0, 0, 1,
  );
}

function clearCubelets(view) {
  for (const group of view.pieces.values()) view.cubeRoot.remove(group);
  view.pieces.clear();
  view.stickerMeshes = [];
  view.raycastTargets = [];
}

function resizeView(view) {
  const { width, height } = view.container.getBoundingClientRect();
  if (!width || !height) return;
  view.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  view.renderer.setSize(width, height, false);
  view.camera.aspect = width / height;
  view.camera.updateProjectionMatrix();
}

function setCameraDistance(view) {
  // Камера автоматически отдаляется для больших размеров кубика.
  view.orbit.radius = Math.max(4.4, view.size * 1.5 + 1.4);
  view.orbit.targetRadius = view.orbit.radius;
  updateCameraPosition(view, true);
}

function updateCameraPosition(view, instant = false) {
  const orbit = view.orbit;
  const smoothing = instant ? 1 : 0.14;
  orbit.theta += (orbit.targetTheta - orbit.theta) * smoothing;
  orbit.phi += (orbit.targetPhi - orbit.phi) * smoothing;
  orbit.radius += (orbit.targetRadius - orbit.radius) * smoothing;
  const { theta, phi, radius } = orbit;
  view.camera.position.set(
    radius * Math.sin(phi) * Math.sin(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.cos(theta),
  );
  view.camera.lookAt(0, 0, 0);
}

function startPointer(view, event) {
  if (view.preview || view.interactionLocked) return;
  event.preventDefault();
  view.renderer.domElement.setPointerCapture(event.pointerId);
  view.activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (view.activePointers.size === 2) {
    view.start = null;
    const points = [...view.activePointers.values()];
    view.pinchStartDistance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
    view.pinchStartRadius = view.orbit.targetRadius;
    return;
  }

  const bounds = view.container.getBoundingClientRect();
  view.pointer.set(
    ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
    -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
  );
  view.raycaster.setFromCamera(view.pointer, view.camera);
  const hit = view.raycaster.intersectObjects(view.raycastTargets, false)[0];
  const piece = hit
    ? view.cube.getPieces().find((item) => item.id === hit.object.userData.pieceId)
    : null;
  const normal = hit
    ? getCardinalNormal(hit.face.normal.clone().transformDirection(hit.object.matrixWorld))
    : null;

  view.start = {
    x: event.clientX,
    y: event.clientY,
    lastX: event.clientX,
    lastY: event.clientY,
    mode: hit && piece ? "layer" : "orbit",
    piece,
    point: hit?.point.clone() || null,
    normal,
    moved: false,
  };
}

function movePointer(view, event) {
  if (view.activePointers.has(event.pointerId)) {
    view.activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  }
  if (view.activePointers.size === 2) {
    const points = [...view.activePointers.values()];
    const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
    if (view.pinchStartDistance > 0) {
      const minimum = Math.max(3.2, view.size * 0.78);
      const maximum = Math.max(9, view.size * 2.8);
      view.orbit.targetRadius = THREE.MathUtils.clamp(
        view.pinchStartRadius * view.pinchStartDistance / Math.max(distance, 1),
        minimum,
        maximum,
      );
    }
    return;
  }
  if (!view.start || view.preview) return;
  const start = view.start;
  const dx = event.clientX - start.x;
  const dy = event.clientY - start.y;
  const stepX = event.clientX - start.lastX;
  const stepY = event.clientY - start.lastY;
  start.lastX = event.clientX;
  start.lastY = event.clientY;

  if (start.mode === "orbit") {
    if (Math.hypot(dx, dy) > 3) start.moved = true;
    if (start.moved) {
      view.orbit.targetTheta -= stepX * 0.0075;
      view.orbit.targetPhi = THREE.MathUtils.clamp(view.orbit.targetPhi - stepY * 0.0075, 0.15, Math.PI - 0.15);
    }
    return;
  }

  if (Math.hypot(dx, dy) < 14) return;
  start.moved = true;
  const turn = getTurnFromSwipe(view, start, dx, dy);
  if (turn) {
    // Один жест создаёт ровно один ход, даже если палец продолжает двигаться.
    view.start = null;
    animateTurn(view, start, turn);
  }
}

function endPointer(view, event) {
  view.activePointers.delete(event.pointerId);
  view.pinchStartDistance = 0;
  view.start = null;
}

function cancelPointer(view, event) {
  // Если жест уже запустил ход, даём ему завершиться без прерывания анимации.
  if (event) view.activePointers.delete(event.pointerId);
  view.start = null;
}

// Выбирает слой по направлению свайпа, как в примере пользователя.
function getTurnFromSwipe(view, start, dx, dy) {
  const normal = start.normal;
  const tangents = [
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, 0, 1),
  ].filter((axis) => Math.abs(axis.dot(normal)) < 0.5);
  const screenPoint = projectToScreen(view, start.point);
  const drag = new THREE.Vector2(dx, dy).normalize();
  let bestTangent = null;
  let bestDot = 0;

  for (const tangent of tangents) {
    const screenTangent = projectToScreen(view, start.point.clone().add(tangent)).sub(screenPoint).normalize();
    const dot = drag.dot(screenTangent);
    if (Math.abs(dot) > Math.abs(bestDot)) {
      bestDot = dot;
      bestTangent = tangent;
    }
  }
  if (!bestTangent) return null;

  const moveDirection = bestTangent.clone().multiplyScalar(Math.sign(bestDot));
  const rotationAxis = new THREE.Vector3().crossVectors(normal, moveDirection);
  let axisNumber = 0;
  if (Math.abs(rotationAxis.y) > Math.abs(rotationAxis.x)) axisNumber = 1;
  if (Math.abs(rotationAxis.z) > Math.abs(rotationAxis.getComponent(axisNumber))) axisNumber = 2;
  const direction = Math.sign(rotationAxis.getComponent(axisNumber));
  const axis = axisNames[axisNumber];
  const layerCoordinate = start.piece.position[axisNumber];
  const layerIndex = (layerCoordinate + view.size - 1) / 2;

  return {
    axis,
    direction,
    layerCoordinate,
    layerIndex,
  };
}

function animateTurn(view, start, turn) {
  if (view.preview) {
    turn.onComplete?.();
    return;
  }
  beginLayerPreview(view, turn.axis, turn.layerCoordinate);
  const preview = view.preview;
  const targetAngle = turn.direction * Math.PI / 2;
  const startTime = performance.now();
  const duration = 210;
  view.animationResolve = turn.onComplete || null;

  function tick(now) {
    const progress = Math.min(1, (now - startTime) / duration);
    const eased = 1 - (1 - progress) ** 3;
    preview.pivot.rotation[turn.axis] = targetAngle * eased;
    if (progress < 1) {
      view.animationFrame = requestAnimationFrame(tick);
      return;
    }

    const completedTurn = {
      axis: turn.axis,
      layerIndex: turn.layerIndex,
      turns: 1,
      clockwise: turn.direction < 0,
    };
    finishLayerPreview(view, null);
    view.onSwipe?.(completedTurn);
    view.animationFrame = null;
    const resolve = view.animationResolve;
    view.animationResolve = null;
    resolve?.();
  }
  view.animationFrame = requestAnimationFrame(tick);
}

function beginLayerPreview(view, axis, targetCoordinate) {
  const number = axisIndex[axis];
  const pivot = new THREE.Group();
  pivot.position[number] = targetCoordinate / 2;
  view.cubeRoot.add(pivot);

  const pieces = [];
  for (const piece of view.cube.getPieces()) {
    if (piece.position[number] !== targetCoordinate) continue;
    const group = view.pieces.get(piece.id);
    if (!group) continue;
    group.position[number] -= pivot.position[number];
    view.cubeRoot.remove(group);
    pivot.add(group);
    pieces.push(group);
  }
  view.preview = { axis, pivot, pieces };
}

function finishLayerPreview(view, turn) {
  const { pivot, pieces } = view.preview;
  for (const piece of pieces) {
    pivot.remove(piece);
    view.cubeRoot.attach(piece);
  }
  view.cubeRoot.remove(pivot);
  view.preview = null;
  if (turn) view.onSwipe?.(turn);
}

function getCardinalNormal(normal) {
  const absolute = [Math.abs(normal.x), Math.abs(normal.y), Math.abs(normal.z)];
  const axis = absolute.indexOf(Math.max(...absolute));
  const result = new THREE.Vector3();
  result.setComponent(axis, Math.sign(normal.getComponent(axis)));
  return result;
}

function projectToScreen(view, point) {
  const projected = point.clone().project(view.camera);
  const bounds = view.container.getBoundingClientRect();
  return new THREE.Vector2(
    (projected.x * 0.5 + 0.5) * bounds.width,
    (-projected.y * 0.5 + 0.5) * bounds.height,
  );
}

function zoomView(view, event) {
  event.preventDefault();
  const minimum = Math.max(3.2, view.size * 0.78);
  const maximum = Math.max(9, view.size * 2.8);
  view.orbit.targetRadius = THREE.MathUtils.clamp(
    view.orbit.targetRadius * (event.deltaY > 0 ? 1.08 : 0.92),
    minimum,
    maximum,
  );
}

// Запускает анимированный ход для клавиатуры и кнопок интерфейса.
export function animateCubeTurn(container, cube, turn, onTurn) {
  const view = getView(container);
  view.cube = cube;
  view.onSwipe = onTurn;
  const layerCoordinate = 2 * turn.layerIndex - (cube.size - 1);

  return new Promise((resolve) => {
    animateTurn(view, null, {
      axis: turn.axis,
      layerCoordinate,
      layerIndex: turn.layerIndex,
      direction: turn.clockwise ? -1 : 1,
      onComplete: resolve,
    });
  });
}

// Останавливает очередь при сбросе или смене головоломки.
export function cancelCubeTurn(container) {
  const view = views.get(container);
  if (!view?.preview) return;
  if (view.animationFrame) cancelAnimationFrame(view.animationFrame);
  view.animationFrame = null;
  finishLayerPreview(view, null);
  if (view.cube) renderCube(container, view.cube, view.onSwipe);
  const resolve = view.animationResolve;
  view.animationResolve = null;
  resolve?.();
}

// Блокирует ручные жесты, пока проигрывается очередь ходов.
export function setCubeInteractionLocked(container, locked) {
  const view = views.get(container);
  if (view) view.interactionLocked = locked;
}

export function isCubeAnimating(container) {
  return Boolean(views.get(container)?.preview);
}
