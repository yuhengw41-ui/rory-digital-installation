import * as THREE from "./vendor/three.module.js";

const canvas = document.querySelector("#stage");
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: true,
  powerPreference: "high-performance",
});

renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x766f64, 0.018);

const camera = new THREE.PerspectiveCamera(31, window.innerWidth / window.innerHeight, 0.1, 120);
camera.position.set(0, 0.42, 10.6);

const clock = new THREE.Clock();
const root = document.documentElement;
const pointer = new THREE.Vector2();
const pointerTarget = new THREE.Vector2();
const scrollState = { current: 0, target: 0 };
let viewportScale = window.innerWidth < 900 ? 0.78 : 1;

const cursor = {
  target: new THREE.Vector2(window.innerWidth / 2, window.innerHeight / 2),
  ring: new THREE.Vector2(window.innerWidth / 2, window.innerHeight / 2),
  dot: new THREE.Vector2(window.innerWidth / 2, window.innerHeight / 2),
  trails: [],
};

const readouts = {
  quat: document.querySelector("#readout-quat"),
  rough: document.querySelector("#readout-rough"),
  light: document.querySelector("#readout-light"),
};

window.setTimeout(() => {
  document.body.classList.add("intro-complete");
}, 3950);

const cursorRing = document.querySelector(".cursor-ring");
const cursorDot = document.querySelector(".cursor-dot");
const trailNodes = [...document.querySelectorAll(".cursor-trails span")];
trailNodes.forEach((_, index) => {
  cursor.trails.push(new THREE.Vector2(cursor.target.x - index * 2, cursor.target.y - index * 2));
});

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function smoothstep(edge0, edge1, value) {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function seeded(index) {
  const value = Math.sin(index * 127.1 + 31.7) * 43758.5453;
  return value - Math.floor(value);
}

function makeTexture(size, base, contrast, scratchCount = 0) {
  const textureCanvas = document.createElement("canvas");
  textureCanvas.width = size;
  textureCanvas.height = size;
  const ctx = textureCanvas.getContext("2d");
  const image = ctx.createImageData(size, size);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 4;
      const wave = Math.sin(x * 0.055) * 0.5 + Math.cos(y * 0.041) * 0.5;
      const grain = seeded(x * 13 + y * 29);
      const value = clamp(base + wave * contrast + grain * contrast * 1.6, 0, 255);
      image.data[i] = value;
      image.data[i + 1] = value;
      image.data[i + 2] = value;
      image.data[i + 3] = 255;
    }
  }

  ctx.putImageData(image, 0, 0);
  ctx.globalAlpha = 0.35;
  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  for (let i = 0; i < scratchCount; i += 1) {
    const x = seeded(i * 8.3) * size;
    const y = seeded(i * 13.9) * size;
    const length = 12 + seeded(i * 4.7) * 52;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + length, y + seeded(i * 2.9) * 8 - 4);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function makeWalnutTexture(size) {
  const textureCanvas = document.createElement("canvas");
  textureCanvas.width = size;
  textureCanvas.height = size;
  const ctx = textureCanvas.getContext("2d");
  ctx.fillStyle = "#17100b";
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 1) {
    const grain = 0.5 + Math.sin(y * 0.08) * 0.18 + Math.sin(y * 0.021) * 0.22;
    const tone = Math.floor(34 + grain * 38);
    ctx.strokeStyle = `rgba(${tone + 20}, ${Math.floor(tone * 0.72)}, ${Math.floor(tone * 0.42)}, 0.34)`;
    ctx.lineWidth = 1 + seeded(y * 3.7) * 2.2;
    ctx.beginPath();
    ctx.moveTo(0, y + seeded(y) * 4 - 2);
    for (let x = 0; x <= size; x += 32) {
      ctx.lineTo(x, y + Math.sin(x * 0.018 + y * 0.025) * 7);
    }
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

const concreteTexture = makeTexture(512, 126, 10, 18);
concreteTexture.repeat.set(3.2, 2);
const floorTexture = makeWalnutTexture(512);
floorTexture.repeat.set(3.4, 3.4);
const sculptureTexture = makeTexture(512, 154, 18, 34);
sculptureTexture.repeat.set(1.5, 2.4);
const roughTexture = makeTexture(256, 126, 48, 36);

const concreteMaterial = new THREE.MeshStandardMaterial({
  color: 0x8c8374,
  map: concreteTexture,
  roughness: 0.9,
  metalness: 0.02,
  bumpMap: concreteTexture,
  bumpScale: 0.025,
});

const floorMaterial = new THREE.MeshPhysicalMaterial({
  color: 0x38322b,
  map: floorTexture,
  roughnessMap: roughTexture,
  metalness: 0.02,
  roughness: 0.42,
  clearcoat: 0.36,
  clearcoatRoughness: 0.28,
});

const smokedGlassMaterial = new THREE.MeshPhysicalMaterial({
  color: 0xc0bbb0,
  map: sculptureTexture,
  roughnessMap: roughTexture,
  metalness: 0.02,
  roughness: 0.08,
  transmission: 0.2,
  thickness: 0.9,
  ior: 1.48,
  transparent: true,
  opacity: 0.58,
  depthWrite: true,
  side: THREE.DoubleSide,
  clearcoat: 1,
  clearcoatRoughness: 0.08,
  reflectivity: 1,
  emissive: 0x3a3833,
  emissiveIntensity: 0.04,
});

const titaniumMaterial = new THREE.MeshPhysicalMaterial({
  color: 0xb8b2a7,
  map: sculptureTexture,
  roughnessMap: roughTexture,
  metalness: 0.82,
  roughness: 0.24,
  clearcoat: 0.72,
  clearcoatRoughness: 0.18,
  reflectivity: 1,
});

const satinChromeMaterial = new THREE.MeshPhysicalMaterial({
  color: 0xaaa398,
  map: sculptureTexture,
  roughnessMap: roughTexture,
  metalness: 0.86,
  roughness: 0.36,
  clearcoat: 0.65,
  clearcoatRoughness: 0.24,
});

const edgeMaterial = new THREE.LineBasicMaterial({
  color: 0xf0f0eb,
  transparent: true,
  opacity: 0.24,
});

const scratchMaterial = new THREE.LineBasicMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0.18,
});

function createCrystalGeometry(segments = 9, levels = 12, height = 4.35) {
  const positions = [];
  const indices = [];

  for (let yIndex = 0; yIndex <= levels; yIndex += 1) {
    const t = yIndex / levels;
    const y = -height * 0.5 + t * height;
    const taper = Math.pow(1 - t, 0.72);
    const baseRadius = 0.22 + taper * 0.9 + Math.sin(t * Math.PI * 3) * 0.06;

    for (let s = 0; s < segments; s += 1) {
      const angle = (s / segments) * Math.PI * 2;
      const jag = 0.82 + seeded(yIndex * 31 + s * 7) * 0.34;
      const split = s % 3 === 0 ? 1.2 : 0.92;
      const radius = baseRadius * jag * split;
      const x = Math.cos(angle) * radius * (0.76 + t * 0.24);
      const z = Math.sin(angle) * radius * (0.92 - t * 0.18);
      positions.push(x, y, z);
    }
  }

  const topIndex = positions.length / 3;
  positions.push(0.08, height * 0.56, -0.04);

  for (let yIndex = 0; yIndex < levels; yIndex += 1) {
    for (let s = 0; s < segments; s += 1) {
      const a = yIndex * segments + s;
      const b = yIndex * segments + ((s + 1) % segments);
      const c = (yIndex + 1) * segments + s;
      const d = (yIndex + 1) * segments + ((s + 1) % segments);

      if ((s + yIndex) % 2 === 0) {
        indices.push(a, c, b, b, c, d);
      } else {
        indices.push(a, c, d, a, d, b);
      }
    }
  }

  const lastRing = levels * segments;
  for (let s = 0; s < segments; s += 1) {
    indices.push(lastRing + s, topIndex, lastRing + ((s + 1) % segments));
  }

  const bottomCenter = positions.length / 3;
  positions.push(0, -height * 0.5, 0);
  for (let s = 0; s < segments; s += 1) {
    indices.push(bottomCenter, (s + 1) % segments, s);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

const hall = new THREE.Group();
scene.add(hall);

const backWall = new THREE.Mesh(new THREE.PlaneGeometry(18, 10, 10, 8), concreteMaterial);
backWall.position.set(0, 2.25, -4.8);
backWall.receiveShadow = true;
hall.add(backWall);
backWall.visible = true;

const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(12, 10, 8, 8), concreteMaterial);
leftWall.position.set(-6.4, 2.1, -0.6);
leftWall.rotation.y = Math.PI / 2;
leftWall.receiveShadow = true;
hall.add(leftWall);
leftWall.visible = false;

const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(12, 10, 8, 8), concreteMaterial);
rightWall.position.set(6.4, 2.1, -0.6);
rightWall.rotation.y = -Math.PI / 2;
rightWall.receiveShadow = true;
hall.add(rightWall);
rightWall.visible = false;

const floor = new THREE.Mesh(new THREE.PlaneGeometry(18, 14, 8, 8), floorMaterial);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -2.04;
floor.receiveShadow = true;
hall.add(floor);

const walnutLineVertices = [];
for (let x = -8.8; x <= 8.8; x += 0.62) {
  walnutLineVertices.push(x, -2.025, -6.4, x, -2.025, 5.8);
}
for (let z = -6.2; z <= 5.8; z += 1.24) {
  walnutLineVertices.push(-8.8, -2.024, z, 8.8, -2.024, z);
}
const walnutLines = new THREE.LineSegments(
  new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(walnutLineVertices, 3)),
  new THREE.LineBasicMaterial({ color: 0x8a5732, transparent: true, opacity: 0.07 }),
);
hall.add(walnutLines);
walnutLines.visible = false;

const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(16, 12), concreteMaterial);
ceiling.rotation.x = Math.PI / 2;
ceiling.position.y = 5.25;
ceiling.position.z = -0.6;
ceiling.receiveShadow = true;
hall.add(ceiling);
ceiling.visible = false;

const skylight = new THREE.Mesh(
  new THREE.PlaneGeometry(3.4, 7.8),
  new THREE.MeshBasicMaterial({ color: 0xfff7e6, transparent: true, opacity: 0.12, side: THREE.DoubleSide }),
);
skylight.position.set(2.1, 5.2, -1.1);
skylight.rotation.set(Math.PI / 2, 0, -0.28);
hall.add(skylight);

const panelLineMaterial = new THREE.LineBasicMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0,
});

function addWallLines() {
  const vertices = [];
  for (let x = -8; x <= 8; x += 1) {
    vertices.push(x, -2.2, -4.78, x, 6.2, -4.78);
  }
  for (let y = -2; y <= 6; y += 1) {
    vertices.push(-8.6, y, -4.77, 8.6, y, -4.77);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  const lines = new THREE.LineSegments(geometry, panelLineMaterial);
  hall.add(lines);
}
addWallLines();

const portalMaterial = concreteMaterial.clone();
portalMaterial.color = new THREE.Color(0x71695d);
const portal = new THREE.Group();
portal.position.set(4.2, -0.12, -1.1);
portal.rotation.y = -0.03;
const portalLeft = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.9, 0.62), portalMaterial);
portalLeft.position.set(-1.32, 0.32, 0);
const portalRight = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.9, 0.62), portalMaterial);
portalRight.position.set(1.32, 0.32, 0);
const portalTop = new THREE.Mesh(new THREE.BoxGeometry(3.08, 0.42, 0.62), portalMaterial);
portalTop.position.set(0, 2.55, 0);
const portalReveal = new THREE.Mesh(
  new THREE.PlaneGeometry(2.5, 4.2),
  new THREE.MeshBasicMaterial({ color: 0xfff2d8, transparent: true, opacity: 0.08, side: THREE.DoubleSide }),
);
portalReveal.position.set(0, 0.25, -0.34);
[portalLeft, portalRight, portalTop].forEach((mesh) => {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  portal.add(mesh);
});
portal.add(portalReveal);
hall.add(portal);

const sculpture = new THREE.Group();
sculpture.name = "rory-smoked-glass-black-chrome-sculpture";
sculpture.position.set(0.14, -0.08, -0.28);
scene.add(sculpture);

const glassSpine = new THREE.Mesh(new THREE.BoxGeometry(0.32, 4.72, 1.18), smokedGlassMaterial.clone());
glassSpine.position.set(0.1, 0.04, 0.08);
glassSpine.rotation.set(0.1, -0.3, 0.13);
glassSpine.castShadow = true;
glassSpine.receiveShadow = true;
sculpture.add(glassSpine);

const glassEdgeMaterial = edgeMaterial.clone();
glassEdgeMaterial.opacity = 0.3;
for (let i = 0; i < 10; i += 1) {
  const height = 2.25 + seeded(i * 4.2) * 1.75;
  const width = 0.56 + seeded(i * 3.1) * 0.48;
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.13, height, width), smokedGlassMaterial.clone());
  plate.material.opacity = 0.58 + seeded(i * 9.3) * 0.18;
  plate.position.set(-0.78 + i * 0.18, -0.12 + seeded(i * 8.4) * 0.44, -0.38 + i * 0.09);
  plate.rotation.set(0.18 - i * 0.035, 0.82 - i * 0.15, -0.56 + i * 0.105);
  plate.castShadow = true;
  plate.receiveShadow = true;
  plate.userData.seed = i;
  sculpture.add(plate);

  const plateEdge = new THREE.LineSegments(new THREE.EdgesGeometry(plate.geometry), glassEdgeMaterial.clone());
  plateEdge.position.copy(plate.position);
  plateEdge.rotation.copy(plate.rotation);
  plateEdge.scale.copy(plate.scale);
  plateEdge.userData.follow = plate;
  sculpture.add(plateEdge);
}

const chromeRibMaterial = titaniumMaterial.clone();
const ribs = new THREE.Group();
for (let i = 0; i < 6; i += 1) {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.72 + i * 0.18, -1.9, -0.16 + i * 0.04),
    new THREE.Vector3(-0.48 + i * 0.14, -0.72 + seeded(i) * 0.22, 0.58 - i * 0.1),
    new THREE.Vector3(0.12 + i * 0.05, 0.62 + seeded(i * 2) * 0.32, -0.34 + i * 0.06),
    new THREE.Vector3(0.66 - i * 0.08, 1.92, 0.18 - i * 0.04),
  ]);
  const rib = new THREE.Mesh(new THREE.TubeGeometry(curve, 86, 0.024 + i * 0.002, 8, false), chromeRibMaterial.clone());
  rib.castShadow = true;
  rib.receiveShadow = true;
  rib.userData.seed = 12 + i;
  ribs.add(rib);
}
sculpture.add(ribs);

for (let i = 0; i < 4; i += 1) {
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.9 + i * 0.3, 0.74), satinChromeMaterial.clone());
  blade.position.set(0.58 - i * 0.34, -0.02 + i * 0.16, 0.28 - i * 0.08);
  blade.rotation.set(-0.12 + i * 0.08, -0.54 + i * 0.2, 0.32 - i * 0.12);
  blade.castShadow = true;
  blade.receiveShadow = true;
  blade.userData.seed = 24 + i;
  sculpture.add(blade);
}

const base = new THREE.Mesh(new THREE.BoxGeometry(2.76, 0.16, 1.32), titaniumMaterial.clone());
base.position.set(0, -2.12, 0.03);
base.castShadow = true;
base.receiveShadow = true;
sculpture.add(base);

const edges = new THREE.LineSegments(new THREE.EdgesGeometry(glassSpine.geometry, 14), glassEdgeMaterial.clone());
edges.position.copy(glassSpine.position);
edges.rotation.copy(glassSpine.rotation);
sculpture.add(edges);

const scratchVertices = [];
for (let i = 0; i < 110; i += 1) {
  const y = -1.85 + seeded(i * 11) * 3.7;
  const x = -0.78 + seeded(i * 17) * 1.56;
  const z = 0.44 + seeded(i * 19) * 0.42;
  const len = 0.06 + seeded(i * 23) * 0.28;
  scratchVertices.push(x, y, z, x + len, y + seeded(i * 29) * 0.06 - 0.03, z + 0.012);
}
const scratchGeometry = new THREE.BufferGeometry();
scratchGeometry.setAttribute("position", new THREE.Float32BufferAttribute(scratchVertices, 3));
const scratches = new THREE.LineSegments(scratchGeometry, scratchMaterial);
sculpture.add(scratches);

const reflectedCore = new THREE.Group();
sculpture.children.forEach((child) => {
  if (!child.isMesh || child === base) return;
  const reflection = child.clone();
  reflection.material = child.material.clone();
  reflection.material.transparent = true;
  reflection.material.opacity = 0.08;
  reflection.scale.y *= -0.22;
  reflection.position.y = -3.62 - child.position.y * 0.08;
  reflection.castShadow = false;
  reflection.receiveShadow = false;
  reflectedCore.add(reflection);
});
sculpture.add(reflectedCore);

const beamGroup = new THREE.Group();
scene.add(beamGroup);
const beamMaterial = new THREE.MeshBasicMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0.026,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  side: THREE.DoubleSide,
});

for (let i = 0; i < 3; i += 1) {
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(0.72 + i * 0.18, 8.4), beamMaterial.clone());
  beam.position.set(1.9 + i * 0.38, 1.52 - i * 0.1, -1.74 + i * 0.12);
  beam.rotation.set(1.12, 0.08, -0.72);
  beam.userData.phase = i * 0.6;
  beamGroup.add(beam);
}

const grid = (() => {
  const vertices = [];
  const width = 13.8;
  const height = 6.8;
  const steps = 8;
  for (let i = 0; i <= steps; i += 1) {
    const x = (i / steps - 0.5) * width;
    const y = (i / steps - 0.5) * height + 1.3;
    vertices.push(x, -2.0, -0.6, x, 4.9, -4.65);
    vertices.push(-width / 2, y, -4.62, width / 2, y, -4.62);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  return new THREE.LineSegments(
    geometry,
    new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.012 }),
  );
})();
scene.add(grid);
grid.visible = false;

const particleCount = 28;
const particleGeometry = new THREE.BufferGeometry();
const particlePositions = new Float32Array(particleCount * 3);
const particleSeeds = new Float32Array(particleCount);
for (let i = 0; i < particleCount; i += 1) {
  const i3 = i * 3;
  particlePositions[i3] = -5.2 + seeded(i * 5) * 10.4;
  particlePositions[i3 + 1] = -0.8 + seeded(i * 7) * 5.6;
  particlePositions[i3 + 2] = -4.2 + seeded(i * 9) * 4.8;
  particleSeeds[i] = seeded(i * 13);
}
particleGeometry.setAttribute("position", new THREE.BufferAttribute(particlePositions, 3));
particleGeometry.setAttribute("aSeed", new THREE.BufferAttribute(particleSeeds, 1));

const particleMaterial = new THREE.ShaderMaterial({
  uniforms: {
    uTime: { value: 0 },
    uScroll: { value: 0 },
  },
  transparent: true,
  depthWrite: false,
  vertexShader: `
    uniform float uTime;
    uniform float uScroll;
    attribute float aSeed;
    varying float vSeed;

    void main() {
      vSeed = aSeed;
      vec3 p = position;
      p.x += sin(uTime * 0.16 + aSeed * 6.0) * 0.08;
      p.y += cos(uTime * 0.12 + p.x * 0.2) * 0.05;
      p.z += uScroll * 0.8;
      vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
      gl_PointSize = (1.0 + aSeed * 1.4) * (7.0 / -mvPosition.z);
      gl_Position = projectionMatrix * mvPosition;
    }
  `,
  fragmentShader: `
    varying float vSeed;

    void main() {
      vec2 uv = gl_PointCoord - 0.5;
      float d = length(uv);
      float alpha = smoothstep(0.5, 0.08, d) * (0.08 + vSeed * 0.18);
      gl_FragColor = vec4(vec3(0.9), alpha);
    }
  `,
});
const particles = new THREE.Points(particleGeometry, particleMaterial);
scene.add(particles);
particles.visible = false;

function makeManagedMaterial(material) {
  material.transparent = true;
  material.userData.baseOpacity = material.opacity ?? 1;
  return material;
}

function setGroupOpacity(group, opacity) {
  group.visible = opacity > 0.01;
  group.traverse((object) => {
    if (!object.material) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.forEach((material) => {
      material.transparent = true;
      const base = material.userData.baseOpacity ?? material.opacity ?? 1;
      material.opacity = base * opacity;
      material.needsUpdate = true;
    });
  });
}

function setHomeState(object) {
  object.traverse((child) => {
    child.userData.homePosition = child.position.clone();
    child.userData.homeRotation = child.rotation.clone();
    child.userData.homeScale = child.scale.clone();
  });
}

setHomeState(sculpture);

const identityGroup = new THREE.Group();
identityGroup.position.set(0, 0.2, -0.35);
scene.add(identityGroup);

const identityCount = 520;
const identityGeometry = new THREE.BufferGeometry();
const identityPositions = new Float32Array(identityCount * 3);
const identityTargets = new Float32Array(identityCount * 3);
for (let i = 0; i < identityCount; i += 1) {
  const i3 = i * 3;
  identityPositions[i3] = (seeded(i * 5) - 0.5) * 1.2;
  identityPositions[i3 + 1] = (seeded(i * 7) - 0.5) * 1.2;
  identityPositions[i3 + 2] = (seeded(i * 9) - 0.5) * 1.2;

  const lane = i % 5;
  const t = Math.floor(i / 5) / Math.ceil(identityCount / 5);
  const angle = t * Math.PI * 2 + lane * 0.28;
  const radius = 1.15 + lane * 0.22 + Math.sin(t * Math.PI * 6) * 0.08;
  identityTargets[i3] = Math.cos(angle) * radius;
  identityTargets[i3 + 1] = -1.45 + lane * 0.62 + Math.sin(angle * 2.0) * 0.12;
  identityTargets[i3 + 2] = Math.sin(angle) * radius * 0.36 - 0.4;
}
identityGeometry.setAttribute("position", new THREE.BufferAttribute(identityPositions, 3));
const identityMaterial = new THREE.PointsMaterial({
  color: 0xffffff,
  size: 0.018,
  transparent: true,
  opacity: 0,
  depthWrite: false,
});
makeManagedMaterial(identityMaterial);
const identityCloud = new THREE.Points(identityGeometry, identityMaterial);
identityGroup.add(identityCloud);

const workCardMaterial = makeManagedMaterial(new THREE.MeshPhysicalMaterial({
  color: 0x111111,
  metalness: 0.36,
  roughness: 0.28,
  clearcoat: 0.82,
  clearcoatRoughness: 0.18,
  opacity: 0.84,
}));
const workEdgeMaterial = makeManagedMaterial(new THREE.LineBasicMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0.24,
}));
const worksGroup = new THREE.Group();
worksGroup.position.set(0.25, -0.02, -0.55);
scene.add(worksGroup);
for (let i = 0; i < 6; i += 1) {
  const card = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 1.72), workCardMaterial.clone());
  card.position.set((i % 3 - 1) * 1.28, 0.88 - Math.floor(i / 3) * 1.82, -0.45 - i * 0.08);
  card.rotation.set(-0.08 + seeded(i) * 0.12, -0.34 + i * 0.12, 0.06 - i * 0.025);
  card.userData.seed = i;
  worksGroup.add(card);

  const edge = new THREE.LineSegments(new THREE.EdgesGeometry(card.geometry), workEdgeMaterial.clone());
  edge.position.copy(card.position);
  edge.rotation.copy(card.rotation);
  edge.userData.follow = card;
  worksGroup.add(edge);
}
setHomeState(worksGroup);

const labGroup = new THREE.Group();
labGroup.position.set(-0.08, 0.15, -0.7);
scene.add(labGroup);
const labLineMaterial = makeManagedMaterial(new THREE.LineBasicMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0.18,
}));
for (let lane = 0; lane < 10; lane += 1) {
  const vertices = [];
  const x = -2.8 + lane * 0.62;
  for (let i = 0; i < 22; i += 1) {
    const y = -1.9 + i * 0.18;
    const z = -0.3 + Math.sin(i * 0.7 + lane) * 0.12;
    vertices.push(x, y, z, x + 0.36 + seeded(i * lane + 2) * 0.4, y + 0.08, z - 0.08);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  const stream = new THREE.LineSegments(geometry, labLineMaterial.clone());
  stream.userData.seed = lane;
  labGroup.add(stream);
}
setHomeState(labGroup);

const galleryGroup = new THREE.Group();
galleryGroup.position.set(0.05, 0.18, -0.62);
scene.add(galleryGroup);
const frameMaterial = makeManagedMaterial(new THREE.MeshBasicMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0.28,
  side: THREE.DoubleSide,
}));
const archiveMaterial = makeManagedMaterial(new THREE.MeshPhysicalMaterial({
  color: 0x0e0e0e,
  metalness: 0.08,
  roughness: 0.42,
  clearcoat: 0.48,
  opacity: 0.5,
}));
for (let i = 0; i < 7; i += 1) {
  const frame = new THREE.Group();
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.82), archiveMaterial.clone());
  const border = new THREE.LineSegments(new THREE.EdgesGeometry(panel.geometry), frameMaterial.clone());
  frame.add(panel, border);
  const row = i % 2;
  frame.position.set(-2.8 + i * 0.92, 0.9 - row * 1.24, -0.2 - i * 0.28);
  frame.rotation.set(0, 0.34 - i * 0.11, 0);
  frame.userData.seed = i;
  galleryGroup.add(frame);
}
setHomeState(galleryGroup);

const futureGroup = new THREE.Group();
futureGroup.position.set(0, -0.1, -0.78);
scene.add(futureGroup);
const futureLineMaterial = makeManagedMaterial(new THREE.MeshBasicMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0.42,
}));
for (let i = 0; i < 5; i += 1) {
  const beam = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 1.2 + i * 0.62), futureLineMaterial.clone());
  beam.position.set(-2.4 + i * 1.18, -0.48 + i * 0.32, -0.1 - i * 0.34);
  beam.rotation.set(0, -0.74, 0.2);
  beam.userData.seed = i;
  futureGroup.add(beam);
}
setHomeState(futureGroup);

const contactGroup = new THREE.Group();
contactGroup.position.set(0, 0.2, -0.8);
scene.add(contactGroup);
const contactMaterial = makeManagedMaterial(new THREE.MeshBasicMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0.22,
  blending: THREE.AdditiveBlending,
  side: THREE.DoubleSide,
}));
for (let i = 0; i < 8; i += 1) {
  const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.04, 5.2), contactMaterial.clone());
  bar.position.set(-2.6 + i * 0.74, 0, -0.4 - Math.abs(i - 3.5) * 0.12);
  bar.rotation.set(0.05, -0.25 + i * 0.07, 0);
  bar.userData.seed = i;
  contactGroup.add(bar);
}
setHomeState(contactGroup);

const stagedGroups = [
  identityGroup,
  worksGroup,
  labGroup,
  galleryGroup,
  futureGroup,
  contactGroup,
];
stagedGroups.forEach((group) => setGroupOpacity(group, 0));

const skylightSpot = new THREE.SpotLight(0xffffff, 12.5, 16, 0.34, 0.68, 1.45);
skylightSpot.position.set(3.35, 5.0, 0.35);
skylightSpot.target.position.set(-0.2, -1.7, -0.25);
skylightSpot.castShadow = true;
skylightSpot.shadow.mapSize.set(2048, 2048);
scene.add(skylightSpot, skylightSpot.target);

const sideSpot = new THREE.SpotLight(0xf1f1ec, 3.8, 11, 0.42, 0.8, 1.4);
sideSpot.position.set(-4.2, 2.2, 3.2);
sideSpot.target.position.set(0, -0.4, 0);
scene.add(sideSpot, sideSpot.target);

const rimLight = new THREE.DirectionalLight(0xffffff, 1.9);
rimLight.position.set(-2.8, 3.2, 4.4);
scene.add(rimLight);

const lowFill = new THREE.PointLight(0xffffff, 0.34, 7, 2);
lowFill.position.set(-1.2, -1.4, 2.5);
scene.add(lowFill);

const floorWarmth = new THREE.PointLight(0x8a5732, 0.72, 7, 2.2);
floorWarmth.position.set(0.2, -1.72, 2.6);
scene.add(floorWarmth);

function updatePointer(event) {
  cursor.target.set(event.clientX, event.clientY);
  pointerTarget.x = (event.clientX / window.innerWidth - 0.5) * 2;
  pointerTarget.y = -(event.clientY / window.innerHeight - 0.5) * 2;
  root.style.setProperty("--px", pointerTarget.x.toFixed(4));
  root.style.setProperty("--py", pointerTarget.y.toFixed(4));
}

function updateScroll() {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  scrollState.target = max > 0 ? window.scrollY / max : 0;
}

function setViewport() {
  const { innerWidth, innerHeight } = window;
  viewportScale = innerWidth < 900 ? 0.78 : 1;
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}

window.addEventListener("resize", setViewport);
window.addEventListener("scroll", updateScroll, { passive: true });
window.addEventListener("pointermove", updatePointer, { passive: true });
updateScroll();

const magneticTargets = [...document.querySelectorAll("a, .contact-link")];

function updateMagneticTargets() {
  let hovering = false;
  magneticTargets.forEach((target) => {
    const rect = target.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = cursor.target.x - cx;
    const dy = cursor.target.y - cy;
    const distance = Math.hypot(dx, dy);
    const strength = clamp(1 - distance / 120, 0, 1);

    if (strength > 0) {
      target.style.transform = `translate3d(${dx * 0.12 * strength}px, ${dy * 0.12 * strength}px, 0)`;
    } else {
      target.style.transform = "";
    }

    hovering = hovering || strength > 0.34;
  });
  document.body.classList.toggle("is-hovering", hovering);
}

function updateCursor() {
  cursor.ring.lerp(cursor.target, 0.14);
  cursor.dot.lerp(cursor.target, 0.44);
  cursorRing.style.transform = `translate3d(${cursor.ring.x}px, ${cursor.ring.y}px, 0) translate3d(-50%, -50%, 0)`;
  cursorDot.style.transform = `translate3d(${cursor.dot.x}px, ${cursor.dot.y}px, 0) translate3d(-50%, -50%, 0)`;

  cursor.trails.forEach((trail, index) => {
    const anchor = index === 0 ? cursor.dot : cursor.trails[index - 1];
    trail.lerp(anchor, 0.28 - index * 0.025);
    trailNodes[index].style.transform = `translate3d(${trail.x}px, ${trail.y}px, 0) translate3d(-50%, -50%, 0)`;
    trailNodes[index].style.opacity = `${0.34 - index * 0.045}`;
  });
}

function formatQuat(quaternion) {
  return `${quaternion.x.toFixed(2)} / ${quaternion.y.toFixed(2)} / ${quaternion.z.toFixed(2)} / ${quaternion.w.toFixed(2)}`;
}

function sceneWeight(progress, index) {
  return smoothstep(0, 1, Math.max(0, 1 - Math.abs(progress - index)));
}

function animate() {
  const elapsed = clock.getElapsedTime();
  const intro = clamp(elapsed / 3.8, 0, 1);
  const awaken = smoothstep(0.08, 0.42, intro);
  const scan = smoothstep(0.28, 0.62, intro);
  const release = smoothstep(0.67, 0.75, intro) * (1 - smoothstep(0.88, 1, intro));

  pointer.lerp(pointerTarget, 0.055);
  scrollState.current += (scrollState.target - scrollState.current) * 0.055;
  const scroll = scrollState.current;
  const phase = Math.sin(scroll * Math.PI);
  const sceneProgress = scroll * 6;
  const weights = Array.from({ length: 7 }, (_, index) => sceneWeight(sceneProgress, index));
  const [
    entranceWeight,
    identityWeight,
    worksWeight,
    labWeight,
    galleryWeight,
    futureWeight,
    contactWeight,
  ] = weights;
  const compositionShift =
    identityWeight * 0.78 -
    worksWeight * 0.36 +
    labWeight * 0.18 -
    galleryWeight * 0.88 +
    futureWeight * 0.48;

  updateCursor();
  updateMagneticTargets();

  sculpture.rotation.x = pointer.y * 0.08 + scroll * 0.28 - 0.04;
  sculpture.rotation.y = -0.12 + elapsed * 0.022 + pointer.x * 0.18 + scroll * 0.5 + (1 - awaken) * 0.44;
  sculpture.rotation.z = pointer.x * -0.025 + Math.sin(scroll * Math.PI * 2) * 0.04;
  sculpture.position.x = pointer.x * 0.12 + Math.sin(scroll * Math.PI * 1.5) * 0.18 + compositionShift * viewportScale;
  sculpture.position.y = -0.03 + pointer.y * 0.07 + phase * 0.12 + (1 - viewportScale) * 0.25;
  const sculpturePresence = 0.84 + entranceWeight * 0.16 - identityWeight * 0.12 - worksWeight * 0.1 - labWeight * 0.2 + contactWeight * 0.08;
  sculpture.scale.setScalar((0.5 + awaken * 0.2 + release * 0.05 + phase * 0.05) * sculpturePresence * viewportScale);

  glassSpine.rotation.y = -0.28 + pointer.x * 0.06 - scroll * 0.18;
  glassSpine.material.opacity = 0.74 + scan * 0.08 + phase * 0.04;
  edges.material.opacity = 0.22 + scan * 0.08 + phase * 0.04;
  scratches.material.opacity = 0.12 + scan * 0.08;

  sculpture.children.forEach((child, index) => {
    if (child.userData.follow) {
      child.position.copy(child.userData.follow.position);
      child.rotation.copy(child.userData.follow.rotation);
      child.scale.copy(child.userData.follow.scale);
      return;
    }
    if (child.userData.homePosition) {
      const seed = child.userData.seed ?? index * 0.31;
      const spread = identityWeight * 0.46 + contactWeight * 0.64;
      child.position.set(
        child.userData.homePosition.x + Math.sin(seed + 0.4) * spread,
        child.userData.homePosition.y + Math.cos(seed + 1.1) * spread * 0.44,
        child.userData.homePosition.z + Math.sin(seed + 2.2) * spread * 0.5,
      );
      child.rotation.set(
        child.userData.homeRotation.x + Math.sin(seed + elapsed * 0.1) * spread * 0.22,
        child.userData.homeRotation.y + Math.cos(seed + elapsed * 0.12) * spread * 0.34,
        child.userData.homeRotation.z + Math.sin(seed * 1.7) * spread * 0.18,
      );
    }
    if (child.userData.seed !== undefined) {
      child.rotation.z += Math.sin(elapsed * 0.26 + child.userData.seed) * 0.0004;
      child.position.z += Math.sin(elapsed * 0.2 + child.userData.seed) * 0.0008;
    }
  });

  particleMaterial.uniforms.uTime.value = elapsed;
  particleMaterial.uniforms.uScroll.value = scroll;
  particles.rotation.y = pointer.x * 0.018 + elapsed * 0.004;
  grid.position.x = pointer.x * -0.12;
  grid.position.y = pointer.y * -0.04;
  grid.material.opacity = 0.006 + phase * 0.006;

  setGroupOpacity(identityGroup, identityWeight);
  setGroupOpacity(worksGroup, worksWeight);
  setGroupOpacity(labGroup, labWeight);
  setGroupOpacity(galleryGroup, galleryWeight);
  setGroupOpacity(futureGroup, futureWeight);
  setGroupOpacity(contactGroup, contactWeight);

  const identityPosition = identityGeometry.attributes.position.array;
  for (let i = 0; i < identityCount; i += 1) {
    const i3 = i * 3;
    const drift = Math.sin(elapsed * 0.42 + i * 0.013) * 0.03;
    identityPosition[i3] += (identityTargets[i3] + pointer.x * 0.1 - identityPosition[i3]) * (0.026 + identityWeight * 0.035);
    identityPosition[i3 + 1] += (identityTargets[i3 + 1] + pointer.y * 0.08 + drift - identityPosition[i3 + 1]) * (0.026 + identityWeight * 0.035);
    identityPosition[i3 + 2] += (identityTargets[i3 + 2] + Math.sin(elapsed * 0.2 + i) * 0.03 - identityPosition[i3 + 2]) * (0.026 + identityWeight * 0.035);
  }
  identityGeometry.attributes.position.needsUpdate = true;
  identityGroup.rotation.y = elapsed * 0.045 + pointer.x * 0.12;
  identityGroup.rotation.x = pointer.y * 0.05;

  worksGroup.children.forEach((object) => {
    if (object.userData.follow) {
      object.position.copy(object.userData.follow.position);
      object.rotation.copy(object.userData.follow.rotation);
      object.scale.copy(object.userData.follow.scale);
      return;
    }
    if (!object.userData.homePosition) return;
    const seed = object.userData.seed ?? 0;
    const hoverPulse = Math.max(0, 1 - Math.abs(pointer.x * 2.2 - (seed % 3 - 1))) * worksWeight;
    object.position.y = object.userData.homePosition.y + Math.sin(elapsed * 0.55 + seed) * 0.045 + hoverPulse * 0.08;
    object.rotation.y = object.userData.homeRotation.y + pointer.x * 0.12 + worksWeight * Math.sin(elapsed * 0.2 + seed) * 0.05;
    object.scale.setScalar(1 + hoverPulse * 0.055);
  });
  worksGroup.rotation.y = pointer.x * 0.08 - 0.08;

  labGroup.children.forEach((stream) => {
    const seed = stream.userData.seed ?? 0;
    stream.position.y = Math.sin(elapsed * 0.45 + seed) * 0.08;
    stream.position.z = Math.cos(elapsed * 0.3 + seed) * 0.08;
  });
  labGroup.rotation.y = -0.24 + pointer.x * 0.08;

  galleryGroup.children.forEach((frame) => {
    const seed = frame.userData.seed ?? 0;
    frame.position.y = frame.userData.homePosition.y + Math.sin(elapsed * 0.28 + seed) * 0.04;
    frame.rotation.y = frame.userData.homeRotation.y + pointer.x * 0.1;
  });
  galleryGroup.rotation.y = 0.18 + pointer.x * 0.08;

  futureGroup.children.forEach((beam) => {
    const seed = beam.userData.seed ?? 0;
    beam.scale.z = 0.5 + futureWeight * (0.7 + seed * 0.12);
    beam.position.y = beam.userData.homePosition.y + Math.sin(elapsed * 0.32 + seed) * 0.03;
  });
  futureGroup.rotation.y = -0.42 + pointer.x * 0.1;

  contactGroup.children.forEach((bar) => {
    const seed = bar.userData.seed ?? 0;
    bar.scale.y = 0.2 + contactWeight * (0.9 + Math.sin(elapsed * 0.4 + seed) * 0.12);
    bar.rotation.y = -0.25 + seed * 0.07 + pointer.x * 0.06;
  });

  beamGroup.children.forEach((beam) => {
    beam.material.opacity = 0.014 + Math.sin(elapsed * 0.42 + beam.userData.phase + scroll * 5) * 0.004 + release * 0.018;
    beam.position.x = 1.9 + beam.userData.phase * 0.3 + pointer.x * 0.08;
  });

  hall.position.x = pointer.x * -0.06;
  hall.position.y = pointer.y * -0.025;

  skylightSpot.position.x = 3.35 + pointer.x * 0.42;
  skylightSpot.position.z = 0.35 + pointer.y * 0.18;
  skylightSpot.intensity = 7.6 + awaken * 3.2 + release * 4.5 + entranceWeight * 2 + galleryWeight * 1.2 + contactWeight * 3;
  sideSpot.intensity = 2.2 + labWeight * 2.4 + futureWeight * 1.8;
  rimLight.intensity = 1.25 + Math.abs(pointer.x) * 0.8 + worksWeight * 1.2 + galleryWeight * 1.1;
  lowFill.intensity = 0.14 + release * 0.36 + identityWeight * 0.42;

  const shakeX = release * Math.sin(elapsed * 64) * 0.022;
  const shakeY = release * Math.cos(elapsed * 58) * 0.014;
  camera.position.x += (pointer.x * 0.1 + shakeX - camera.position.x) * 0.045;
  camera.position.y += (0.38 + pointer.y * 0.055 + phase * 0.08 + shakeY - camera.position.y) * 0.045;
  camera.position.z += (10.6 + (1 - viewportScale) * 1.1 - awaken * 0.72 - release * 0.62 - scroll * 0.74 - camera.position.z) * 0.052;
  camera.lookAt(0.05 + compositionShift * 0.18, -0.08 + contactWeight * 0.12, -0.1);

  if (readouts.quat) {
    readouts.quat.textContent = formatQuat(sculpture.quaternion);
    readouts.rough.textContent = (0.18 + Math.abs(pointer.x) * 0.06 + phase * 0.08).toFixed(2);
    readouts.light.textContent = `${Math.round((0.32 + skylightSpot.intensity / 16) * 100)}%`;
  }

  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

animate();
