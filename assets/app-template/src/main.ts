import * as THREE from 'three';
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { GIFEncoder, quantize, applyPalette } from 'gifenc';
import './style.css';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const sceneHost = $('scene');
const video = $('webcam') as HTMLVideoElement;
const cameraStartButton = $('camera-start') as HTMLButtonElement;
const photoInput = $('photo-input') as HTMLInputElement;
const toast = $('toast');

const PARTICLE_COUNT = 9200;
const TREE_HEIGHT = 8.2;
const TREE_RADIUS = 3.35;

type VisualMode = 'tree' | 'scatter';
type Gesture = 'none' | 'fist' | 'open' | 'pinch';
type ThemeKey = 'classic' | 'evergreen' | 'ice' | 'cyber';

let visualMode: VisualMode = 'tree';
let handLandmarker: HandLandmarker | null = null;
let cameraStream: MediaStream | null = null;
let cameraRunning = false;
let lastVideoTime = -1;
let currentGesture: Gesture = 'none';
let candidateGesture: Gesture = 'none';
let candidateFrames = 0;
let focusedPhoto: THREE.Group | null = null;
let toastTimer = 0;
let audioContext: AudioContext | null = null;
let audioNodes: OscillatorNode[] = [];
let soundEnabled = false;
let storyMode = false;
let storyIndex = 0;
let storyElapsed = 0;
let storySort: 'custom' | 'oldest' | 'newest' | 'name' = 'custom';
let mediaRecorder: MediaRecorder | null = null;
let recordingStream: MediaStream | null = null;
let recordedChunks: BlobPart[] = [];
let recordingStartedAt = 0;
let recordingTimer = 0;
let activeTheme: ThemeKey = 'classic';
let gifExporting = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x07111f);
scene.fog = new THREE.FogExp2(0x07111f, 0.018);

const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 100);
camera.position.set(0, 0.25, 14.8);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;
sceneHost.appendChild(renderer.domElement);

scene.add(new THREE.AmbientLight(0xffffff, 1.1));
const warmLight = new THREE.PointLight(0xffc76a, 32, 30);
warmLight.position.set(4, 5, 7);
scene.add(warmLight);
const coolLight = new THREE.PointLight(0x4e9bff, 18, 28);
coolLight.position.set(-6, -2, -5);
scene.add(coolLight);

const treeGroup = new THREE.Group();
scene.add(treeGroup);

const particleGeometry = new THREE.BufferGeometry();
const positions = new Float32Array(PARTICLE_COUNT * 3);
const treeTargets = new Float32Array(PARTICLE_COUNT * 3);
const scatterTargets = new Float32Array(PARTICLE_COUNT * 3);
const particleColors = new Float32Array(PARTICLE_COUNT * 3);
let palette = [new THREE.Color(0xf8c96b), new THREE.Color(0x6ac7a5), new THREE.Color(0xffe6ad), new THREE.Color(0xd66b68), new THREE.Color(0x8fc8ff)];

for (let i = 0; i < PARTICLE_COUNT; i++) {
  const t = Math.random();
  const y = (t - 0.5) * TREE_HEIGHT;
  const normalizedHeight = (y + TREE_HEIGHT / 2) / TREE_HEIGHT;
  const maxRadius = (1 - normalizedHeight) * TREE_RADIUS;
  const spiral = normalizedHeight * Math.PI * 18;
  const angle = Math.random() * Math.PI * 2 + spiral;
  const radius = Math.sqrt(Math.random()) * maxRadius;
  const index = i * 3;
  treeTargets[index] = Math.cos(angle) * radius;
  treeTargets[index + 1] = y;
  treeTargets[index + 2] = Math.sin(angle) * radius;

  const scatterRadius = 3.8 + Math.random() * 5.6;
  const u = Math.random() * 2 - 1;
  const phi = Math.random() * Math.PI * 2;
  const ring = Math.sqrt(1 - u * u);
  scatterTargets[index] = Math.cos(phi) * ring * scatterRadius;
  scatterTargets[index + 1] = u * scatterRadius * 0.78;
  scatterTargets[index + 2] = Math.sin(phi) * ring * scatterRadius;

  positions[index] = scatterTargets[index] * (0.75 + Math.random() * 0.4);
  positions[index + 1] = scatterTargets[index + 1] * (0.75 + Math.random() * 0.4);
  positions[index + 2] = scatterTargets[index + 2] * (0.75 + Math.random() * 0.4);

  const color = palette[Math.floor(Math.random() * palette.length)].clone();
  const brightness = 0.62 + Math.random() * 0.7;
  particleColors[index] = color.r * brightness;
  particleColors[index + 1] = color.g * brightness;
  particleColors[index + 2] = color.b * brightness;
}

particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
particleGeometry.setAttribute('color', new THREE.BufferAttribute(particleColors, 3));
const particleMaterial = new THREE.PointsMaterial({
  size: 0.047,
  vertexColors: true,
  transparent: true,
  opacity: 0.96,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  sizeAttenuation: true,
});
const particles = new THREE.Points(particleGeometry, particleMaterial);
treeGroup.add(particles);

// A small glowing star at the top of the tree.
const topStar = new THREE.Mesh(
  new THREE.OctahedronGeometry(0.34, 1),
  new THREE.MeshBasicMaterial({ color: 0xffe3a0 })
);
topStar.position.set(0, TREE_HEIGHT / 2 + 0.38, 0);
treeGroup.add(topStar);
const starGlow = new THREE.PointLight(0xffd27d, 9, 5);
starGlow.position.copy(topStar.position);
treeGroup.add(starGlow);

// Distant stars add depth without requiring external image assets.
const starGeometry = new THREE.BufferGeometry();
const starPositions = new Float32Array(1250 * 3);
for (let i = 0; i < 1250; i++) {
  const i3 = i * 3;
  starPositions[i3] = (Math.random() - 0.5) * 42;
  starPositions[i3 + 1] = (Math.random() - 0.5) * 28;
  starPositions[i3 + 2] = -8 - Math.random() * 24;
}
starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
const starField = new THREE.Points(starGeometry, new THREE.PointsMaterial({ color: 0x9db9d7, size: 0.035, transparent: true, opacity: 0.7 }));
scene.add(starField);

const photoCards: THREE.Group[] = [];
const photoTextureLoader = new THREE.TextureLoader();

const themes: Record<ThemeKey, { background: number; fog: number; warm: number; cool: number; star: number; frame: number; colors: number[] }> = {
  classic: { background: 0x07111f, fog: 0x07111f, warm: 0xffc76a, cool: 0x4e9bff, star: 0xffe3a0, frame: 0xd7ae68, colors: [0xf8c96b, 0x6ac7a5, 0xffe6ad, 0xd66b68, 0x8fc8ff] },
  evergreen: { background: 0x06170f, fog: 0x06170f, warm: 0xffd27d, cool: 0x4dba82, star: 0xffe9a6, frame: 0xc8a45e, colors: [0x2f9d68, 0x78c995, 0xffd27d, 0xf4eee0, 0xc64f50] },
  ice: { background: 0x061827, fog: 0x061827, warm: 0xa7ddff, cool: 0x4e9bff, star: 0xe6f8ff, frame: 0xa9d7ef, colors: [0x9bdcff, 0xe9f8ff, 0x4d9ee8, 0xb7c9ff, 0xffffff] },
  cyber: { background: 0x10071f, fog: 0x10071f, warm: 0xff4fd8, cool: 0x35e8ff, star: 0xff8be8, frame: 0xc46cff, colors: [0xff4fd8, 0x35e8ff, 0xa56bff, 0xffd166, 0xf5f0ff] },
};

const storyCanvas = document.createElement('canvas');
storyCanvas.width = 1024;
storyCanvas.height = 220;
const storyContext = storyCanvas.getContext('2d')!;
const storyTexture = new THREE.CanvasTexture(storyCanvas);
storyTexture.colorSpace = THREE.SRGBColorSpace;
const storyCaption = new THREE.Mesh(
  new THREE.PlaneGeometry(7.8, 1.68),
  new THREE.MeshBasicMaterial({ map: storyTexture, transparent: true, depthTest: false, depthWrite: false })
);
storyCaption.position.set(0, -4.55, 6.4);
storyCaption.renderOrder = 30;
storyCaption.visible = false;
scene.add(storyCaption);

function drawStoryCaption(photo: THREE.Group, index: number) {
  const context = storyContext;
  context.clearRect(0, 0, storyCanvas.width, storyCanvas.height);
  const gradient = context.createLinearGradient(0, 0, storyCanvas.width, 0);
  gradient.addColorStop(0, 'rgba(5,12,23,0.05)');
  gradient.addColorStop(0.15, 'rgba(5,12,23,0.82)');
  gradient.addColorStop(0.85, 'rgba(5,12,23,0.82)');
  gradient.addColorStop(1, 'rgba(5,12,23,0.05)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, storyCanvas.width, storyCanvas.height);
  context.textAlign = 'center';
  context.fillStyle = '#e9c27a';
  context.font = '600 22px Arial, sans-serif';
  context.fillText(`A LITTLE MEMORY  ·  ${index + 1} / ${photoCards.length}`, 512, 66);
  context.fillStyle = '#fff7e8';
  context.font = '500 40px Arial, sans-serif';
  const caption = String(photo.userData.caption || photo.userData.fileName || '一段美好回忆');
  context.fillText(caption.length > 30 ? `${caption.slice(0, 30)}…` : caption, 512, 126);
  const date = new Date(Number(photo.userData.lastModified || Date.now())).toLocaleDateString('zh-CN');
  context.fillStyle = 'rgba(235,228,214,.72)';
  context.font = '22px Arial, sans-serif';
  context.fillText(`${date}   ·   Gesture Christmas`, 512, 174);
  storyTexture.needsUpdate = true;
  storyCaption.visible = true;
}

function applyTheme(theme: ThemeKey, announce = true) {
  activeTheme = theme;
  const config = themes[theme];
  palette = config.colors.map((color) => new THREE.Color(color));
  scene.background = new THREE.Color(config.background);
  (scene.fog as THREE.FogExp2).color.setHex(config.fog);
  warmLight.color.setHex(config.warm);
  coolLight.color.setHex(config.cool);
  starGlow.color.setHex(config.warm);
  (topStar.material as THREE.MeshBasicMaterial).color.setHex(config.star);
  (starField.material as THREE.PointsMaterial).color.setHex(config.cool);
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const color = palette[Math.floor(Math.random() * palette.length)];
    const brightness = 0.62 + Math.random() * 0.7;
    const index = i * 3;
    particleColors[index] = color.r * brightness;
    particleColors[index + 1] = color.g * brightness;
    particleColors[index + 2] = color.b * brightness;
  }
  (particleGeometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  for (const card of photoCards) (card.userData.frameMaterial as THREE.MeshBasicMaterial).color.setHex(config.frame);
  document.documentElement.dataset.theme = theme;
  const select = $('theme-select') as HTMLSelectElement;
  if (select.value !== theme) select.value = theme;
  if (announce) showToast(`主题已切换：${({ classic: '经典金色', evergreen: '圣诞绿', ice: '冰雪蓝', cyber: '赛博朋克' } as Record<ThemeKey, string>)[theme]}`);
}

function reflowPhotoCards() {
  photoCards.forEach((card, index) => {
    const angle = index * 2.39996;
    const y = -3.25 + (index % 6) * 1.18;
    const radius = Math.max(0.8, (1 - (y + TREE_HEIGHT / 2) / TREE_HEIGHT) * TREE_RADIUS + 0.28);
    const home = new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    card.userData.homePosition = home;
    card.userData.orderIndex = index;
    card.userData.scatterPosition = new THREE.Vector3((Math.random() - 0.5) * 11, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
  });
}

function renderStoryList() {
  const list = $('story-list');
  list.innerHTML = '';
  $('story-summary').textContent = photoCards.length ? `${photoCards.length} 张照片 · 可编辑说明和播放顺序` : '添加照片，编排你的回忆';
  if (!photoCards.length) {
    const empty = document.createElement('p');
    empty.className = 'empty-story';
    empty.textContent = '还没有照片，先点击「添加照片」吧。';
    list.appendChild(empty);
    return;
  }
  photoCards.forEach((card, index) => {
    const row = document.createElement('div');
    row.className = 'story-row';
    const thumb = document.createElement('div');
    thumb.className = 'story-thumb';
    const image = document.createElement('img');
    // Use the retained blob URL: texture.image is still undefined on the first render pass,
    // which used to leave the thumbnail with an empty src until the panel was reopened.
    image.src = String(card.userData.objectUrl || (card.userData.texture as THREE.Texture).image?.src || '');
    image.alt = String(card.userData.fileName);
    thumb.appendChild(image);
    const fields = document.createElement('div');
    fields.className = 'story-fields';
    const caption = document.createElement('input');
    caption.type = 'text';
    caption.maxLength = 50;
    caption.value = String(card.userData.caption || '');
    caption.placeholder = '写一句照片说明';
    caption.setAttribute('aria-label', `第 ${index + 1} 张照片说明`);
    caption.addEventListener('input', () => { card.userData.caption = caption.value; if (storyMode && photoCards[storyIndex] === card) drawStoryCaption(card, storyIndex); });
    const meta = document.createElement('small');
    meta.textContent = `${index + 1}. ${String(card.userData.fileName)} · ${new Date(Number(card.userData.lastModified)).toLocaleDateString('zh-CN')}`;
    fields.append(caption, meta);
    const actions = document.createElement('div');
    actions.className = 'story-row-actions';
    const up = document.createElement('button');
    up.type = 'button'; up.textContent = '↑'; up.title = '上移'; up.disabled = index === 0;
    up.addEventListener('click', () => movePhoto(index, -1));
    const down = document.createElement('button');
    down.type = 'button'; down.textContent = '↓'; down.title = '下移'; down.disabled = index === photoCards.length - 1;
    down.addEventListener('click', () => movePhoto(index, 1));
    const remove = document.createElement('button');
    remove.type = 'button'; remove.textContent = '×'; remove.title = '移除照片'; remove.className = 'remove-photo';
    remove.addEventListener('click', () => removePhoto(index));
    actions.append(up, down, remove);
    row.append(thumb, fields, actions);
    list.appendChild(row);
  });
}

function movePhoto(index: number, direction: number) {
  const next = index + direction;
  if (next < 0 || next >= photoCards.length) return;
  [photoCards[index], photoCards[next]] = [photoCards[next], photoCards[index]];
  storySort = 'custom';
  ($('story-sort') as HTMLSelectElement).value = 'custom';
  reflowPhotoCards();
  if (storyMode) showStoryFrame();
  renderStoryList(); updatePhotoCounter();
}

function removePhoto(index: number) {
  const [card] = photoCards.splice(index, 1);
  if (!card) return;
  if (focusedPhoto === card) focusedPhoto = null;
  treeGroup.remove(card);
  (card.userData.texture as THREE.Texture).dispose();
  if (card.userData.objectUrl) URL.revokeObjectURL(String(card.userData.objectUrl));
  card.children.forEach((child) => {
    const mesh = child as THREE.Mesh;
    mesh.geometry.dispose();
    const material = mesh.material as THREE.Material;
    material.dispose();
  });
  if (storyIndex >= photoCards.length) storyIndex = Math.max(0, photoCards.length - 1);
  if (!photoCards.length) stopStory();
  reflowPhotoCards();
  if (storyMode && photoCards.length) showStoryFrame();
  renderStoryList(); updatePhotoCounter();
  showToast('照片已移除');
}

function sortPhotos(sort: 'custom' | 'oldest' | 'newest' | 'name') {
  storySort = sort;
  if (sort === 'oldest') photoCards.sort((a, b) => Number(a.userData.lastModified) - Number(b.userData.lastModified));
  if (sort === 'newest') photoCards.sort((a, b) => Number(b.userData.lastModified) - Number(a.userData.lastModified));
  if (sort === 'name') photoCards.sort((a, b) => String(a.userData.fileName).localeCompare(String(b.userData.fileName), 'zh-CN'));
  reflowPhotoCards();
  if (storyMode) showStoryFrame();
  renderStoryList();
}

function showStoryFrame() {
  if (!photoCards.length) return;
  const card = photoCards[storyIndex % photoCards.length];
  focusedPhoto = card;
  setMode('tree', false, true);
  drawStoryCaption(card, storyIndex % photoCards.length);
  updatePhotoCounter();
}

function startStory() {
  if (!photoCards.length) { showToast('请先添加几张照片，再播放照片故事'); return; }
  storyMode = true; storyIndex = 0; storyElapsed = 0;
  showStoryFrame();
  $('story-play').textContent = 'Ⅱ 暂停故事';
  $('story-toggle').classList.add('active');
  showToast('照片故事开始播放');
}

function stopStory() {
  storyMode = false; storyElapsed = 0; focusedPhoto = null; storyCaption.visible = false;
  const playButton = $('story-play');
  if (playButton) playButton.textContent = '▶ 播放故事';
  $('story-toggle')?.classList.remove('active');
  updatePhotoCounter();
}

function toggleStory() {
  if (storyMode) stopStory(); else startStory();
}

function makePhotoCard(file: File, index: number) {
  const objectUrl = URL.createObjectURL(file);
  const texture = photoTextureLoader.load(objectUrl);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();

  const group = new THREE.Group();
  const frameMaterial = new THREE.MeshBasicMaterial({ color: themes[activeTheme].frame, side: THREE.DoubleSide });
  const frame = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 1.13), frameMaterial);
  frame.position.z = 0;
  const image = new THREE.Mesh(
    new THREE.PlaneGeometry(0.82, 1.03),
    new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, transparent: false })
  );
  image.position.z = 0.012;
  group.add(frame, image);

  const angle = index * 2.39996;
  const y = -3.25 + (index % 6) * 1.18;
  const radius = Math.max(0.8, (1 - (y + TREE_HEIGHT / 2) / TREE_HEIGHT) * TREE_RADIUS + 0.28);
  const home = new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
  group.position.copy(home);
  group.lookAt(home.x * 2.1, y + 0.1, home.z * 2.1);
  group.scale.setScalar(0.74);
  group.userData.homePosition = home.clone();
  group.userData.scatterPosition = new THREE.Vector3(
    (Math.random() - 0.5) * 11,
    (Math.random() - 0.5) * 8,
    (Math.random() - 0.5) * 8
  );
  group.userData.fileName = file.name;
  group.userData.caption = file.name.replace(/\.[^.]+$/, '');
  group.userData.lastModified = file.lastModified || Date.now();
  group.userData.texture = texture;
  group.userData.objectUrl = objectUrl;
  group.userData.frameMaterial = frameMaterial;
  treeGroup.add(group);
  photoCards.push(group);
}

function showToast(message: string) {
  toast.textContent = message;
  toast.classList.add('visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('visible'), 3000);
}

function updatePhotoCounter() {
  $('photo-count').textContent = `${photoCards.length} 张照片`;
  $('focus-label').textContent = focusedPhoto ? `正在查看：${focusedPhoto.userData.fileName}` : (photoCards.length ? '捏合手指聚焦照片' : '等待你的回忆');
}

function setMode(mode: VisualMode, fromGesture = false, preserveFocus = false) {
  const changed = visualMode !== mode;
  visualMode = mode;
  if (!preserveFocus && focusedPhoto) focusedPhoto = null;
  if (mode === 'tree') {
    $('tree-mode').classList.add('active');
    $('scatter-mode').classList.remove('active');
    if (fromGesture && changed) showToast('✊ 粒子正在汇聚成圣诞树');
  } else {
    if (focusedPhoto) focusedPhoto = null;
    $('scatter-mode').classList.add('active');
    $('tree-mode').classList.remove('active');
    if (fromGesture && changed) showToast('🖐️ 星云已绽放');
  }
  updatePhotoCounter();
}

function focusPhotoFromHand(handX: number, handY: number) {
  if (storyMode) stopStory();
  if (!photoCards.length) {
    showToast('先点击「添加照片」，把回忆挂上圣诞树吧');
    return;
  }
  const mirroredX = 1 - handX;
  const pointer = new THREE.Vector2(mirroredX * 2 - 1, -(handY * 2 - 1));
  let nearest: THREE.Group | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const card of photoCards) {
    const world = new THREE.Vector3();
    card.getWorldPosition(world);
    const projected = world.project(camera);
    const distance = Math.hypot(projected.x - pointer.x, projected.y - pointer.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      nearest = card;
    }
  }
  focusedPhoto = nearest;
  if (focusedPhoto) {
    setMode('tree', false, true);
    $('focus-label').textContent = `正在查看：${focusedPhoto.userData.fileName}`;
    showToast('🤏 照片已聚焦');
  }
}

function distance2D(a: any, b: any) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function classifyHand(landmarks: any[]): Gesture {
  const wrist = landmarks[0];
  const thumbTip = landmarks[4];
  const indexTip = landmarks[8];
  const pinchDistance = distance2D(thumbTip, indexTip);
  if (pinchDistance < 0.065) return 'pinch';

  const fingerPairs = [[8, 6], [12, 10], [16, 14], [20, 18]];
  let extendedCount = 0;
  for (const [tipIndex, pipIndex] of fingerPairs) {
    const tipDistance = distance2D(landmarks[tipIndex], wrist);
    const pipDistance = distance2D(landmarks[pipIndex], wrist);
    if (tipDistance > pipDistance * 1.13) extendedCount++;
  }
  if (extendedCount >= 4) return 'open';
  if (extendedCount <= 1) return 'fist';
  return 'none';
}

function applyGesture(gesture: Gesture, landmarks: any[]) {
  const palm = landmarks[9] || landmarks[0];
  const mirroredX = 1 - palm.x;
  targetRotationY = (mirroredX - 0.5) * 2.1;
  targetRotationX = (palm.y - 0.5) * 0.58;

  if ((gesture === 'fist' || gesture === 'open') && storyMode) stopStory();
  if (gesture === 'fist') setMode('tree', true);
  if (gesture === 'open') setMode('scatter', true);
  if (gesture === 'pinch' && currentGesture !== 'pinch') {
    const pinchX = (landmarks[4].x + landmarks[8].x) / 2;
    const pinchY = (landmarks[4].y + landmarks[8].y) / 2;
    focusPhotoFromHand(pinchX, pinchY);
  }
  currentGesture = gesture;
  updateGestureUI(gesture);
}

function updateGestureUI(gesture: Gesture) {
  const labels: Record<Gesture, string> = {
    none: '正在追踪手掌',
    fist: '握拳 · 聚合成树',
    open: '张手 · 星云绽放',
    pinch: '捏合 · 照片聚焦',
  };
  $('gesture-readout').textContent = labels[gesture];
  $('hand-dot').classList.toggle('active', gesture !== 'none');
  document.querySelectorAll<HTMLElement>('.gesture-item').forEach((item) => {
    const activeGesture = gesture === 'none' ? 'move' : gesture;
    item.classList.toggle('detected', item.dataset.gesture === activeGesture);
  });
}

async function startCamera() {
  if (cameraRunning) {
    stopCamera();
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    showToast('当前浏览器无法访问摄像头，请使用最新版 Chrome 或 Edge');
    return;
  }
  cameraStartButton.disabled = true;
  cameraStartButton.textContent = '正在启动…';
  try {
    if (!handLandmarker) {
      showToast('正在加载本地手势识别模型…');
      const vision = await FilesetResolver.forVisionTasks('/wasm');
      try {
        handLandmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: '/models/hand_landmarker.task', delegate: 'GPU' },
          runningMode: 'VIDEO',
          numHands: 1,
          minHandDetectionConfidence: 0.55,
          minHandPresenceConfidence: 0.55,
          minTrackingConfidence: 0.5,
        });
      } catch (gpuError) {
        console.warn('GPU delegate unavailable; retrying with CPU.', gpuError);
        handLandmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: '/models/hand_landmarker.task', delegate: 'CPU' },
          runningMode: 'VIDEO',
          numHands: 1,
          minHandDetectionConfidence: 0.55,
          minHandPresenceConfidence: 0.55,
          minTrackingConfidence: 0.5,
        });
      }
    }
    cameraStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 } },
    });
    video.srcObject = cameraStream;
    await video.play();
    cameraRunning = true;
    $('camera-placeholder').classList.add('hidden');
    $('camera-state').textContent = '已连接';
    $('camera-state').classList.add('connected');
    $('app-status').textContent = '摄像头已连接 · 本地识别';
    cameraStartButton.innerHTML = '<span>◼</span> 关闭摄像头';
    showToast('摄像头已开启，把手放到画面中试试');
    lastVideoTime = -1;
  } catch (error: any) {
    console.error(error);
    const message = String(error?.message || error);
    if (message.includes('hand_landmarker.task') || message.includes('Failed to fetch')) {
      showToast('识别模型未准备好，请在项目目录运行 npm run setup');
    } else if (error?.name === 'NotAllowedError') {
      showToast('摄像头权限被拒绝，请在浏览器地址栏旁允许摄像头');
    } else {
      showToast(`启动失败：${error?.name || '未知错误'}。请检查摄像头权限和模型文件`);
    }
  } finally {
    cameraStartButton.disabled = false;
    if (!cameraRunning) cameraStartButton.innerHTML = '<span>✋</span> 开启摄像头';
  }
}

function stopCamera() {
  cameraRunning = false;
  if (cameraStream) {
    cameraStream.getTracks().forEach((track) => track.stop());
    cameraStream = null;
  }
  video.srcObject = null;
  $('camera-placeholder').classList.remove('hidden');
  $('camera-state').textContent = '未连接';
  $('camera-state').classList.remove('connected');
  $('app-status').textContent = '本地运行 · 等待手势';
  cameraStartButton.innerHTML = '<span>✋</span> 开启摄像头';
  currentGesture = 'none';
  updateGestureUI('none');
}

let targetRotationY = 0;
let targetRotationX = 0;
let pointerDown = false;
let lastPointerX = 0;
let lastPointerY = 0;

function addPhotos(files: FileList | File[]) {
  const validFiles = Array.from(files).filter((file) => file.type.startsWith('image/'));
  if (!validFiles.length) {
    showToast('请选择 JPG、PNG、WEBP 等图片文件');
    return;
  }
  const remaining = Math.max(0, 18 - photoCards.length);
  validFiles.slice(0, remaining).forEach((file, index) => makePhotoCard(file, photoCards.length + index));
  if (validFiles.length > remaining) showToast('最多支持 18 张照片，已添加前面的照片');
  else showToast(`已添加 ${Math.min(validFiles.length, remaining)} 张照片，试试捏合手指聚焦`);
  reflowPhotoCards(); renderStoryList(); updatePhotoCounter();
}

function updateRecordClock() {
  if (!recordingStartedAt) return;
  const seconds = Math.floor((Date.now() - recordingStartedAt) / 1000);
  $('record-timer').textContent = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

function toggleRecording() {
  if (gifExporting) { showToast('GIF 正在生成，请稍候'); return; }
  if (mediaRecorder?.state === 'recording') { mediaRecorder.stop(); return; }
  if (!('MediaRecorder' in window) || typeof renderer.domElement.captureStream !== 'function') {
    showToast('当前浏览器不支持画面录制，请使用最新版 Chrome 或 Edge'); return;
  }
  const stream = renderer.domElement.captureStream(30);
  const candidates = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  const mimeType = candidates.find((type) => MediaRecorder.isTypeSupported(type));
  try {
    recordingStream = stream;
    recordedChunks = [];
    mediaRecorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    mediaRecorder.ondataavailable = (event) => { if (event.data.size) recordedChunks.push(event.data); };
    mediaRecorder.onstop = () => {
      const type = mediaRecorder?.mimeType || mimeType || 'video/webm';
      const extension = type.includes('mp4') ? 'mp4' : 'webm';
      const blob = new Blob(recordedChunks, { type });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.download = `christmas-memory-${new Date().toISOString().replace(/[:.]/g, '-')}.${extension}`;
      document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
      recordingStream?.getTracks().forEach((track) => track.stop());
      recordingStream = null; mediaRecorder = null; recordedChunks = []; recordingStartedAt = 0;
      window.clearInterval(recordingTimer);
      $('record-status').hidden = true;
      $('record-toggle').textContent = '● 录制视频';
      $('record-toggle').classList.remove('recording');
      showToast(`视频已导出为 ${extension.toUpperCase()}，保存在下载文件夹`);
    };
    mediaRecorder.start(1000);
    recordingStartedAt = Date.now();
    $('record-status').hidden = false;
    $('record-toggle').textContent = '■ 停止并保存';
    $('record-toggle').classList.add('recording');
    updateRecordClock();
    recordingTimer = window.setInterval(updateRecordClock, 500);
    showToast(mimeType?.includes('mp4') ? '开始录制，结束后自动保存 MP4' : '开始录制，当前浏览器将保存为 WebM');
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop());
    recordingStream = null;
    console.error(error);
    showToast('无法启动录制，请检查浏览器录制权限');
  }
}

const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

async function exportGif() {
  const button = $('gif-export') as HTMLButtonElement;
  if (button.disabled) return;
  if (mediaRecorder?.state === 'recording') { showToast('请先结束视频录制，再导出 GIF'); return; }
  button.disabled = true;
  gifExporting = true;
  const width = 480, height = 270, frameCount = 40, delay = 125;
  const capture = document.createElement('canvas');
  capture.width = width; capture.height = height;
  const context = capture.getContext('2d', { willReadFrequently: true });
  if (!context) { button.disabled = false; gifExporting = false; showToast('当前浏览器无法创建 GIF 画布'); return; }
  const gif = GIFEncoder();
  let sharedPalette: ReturnType<typeof quantize> | null = null;
  const oldText = button.textContent;
  button.textContent = '正在生成 0%';
  $('record-status').hidden = false;
  showToast('正在录制约 5 秒的 3D 画面并生成 GIF…');
  $('record-timer').textContent = 'GIF';
  try {
    for (let frame = 0; frame < frameCount; frame++) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      context.drawImage(renderer.domElement, 0, 0, width, height);
      const rgba = context.getImageData(0, 0, width, height).data;
      if (!sharedPalette) sharedPalette = quantize(rgba, 128);
      const indexed = applyPalette(rgba, sharedPalette);
      gif.writeFrame(indexed, width, height, { ...(frame === 0 ? { palette: sharedPalette, repeat: 0 } : {}), delay });
      button.textContent = `正在生成 ${Math.round(((frame + 1) / frameCount) * 100)}%`;
      await wait(delay);
    }
    gif.finish();
    const gifBytes = new Uint8Array(gif.bytes());
    const blob = new Blob([gifBytes.buffer as ArrayBuffer], { type: 'image/gif' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = `christmas-tree-${new Date().toISOString().replace(/[:.]/g, '-')}.gif`;
    document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    showToast('GIF 已生成并保存到下载文件夹');
  } catch (error) {
    console.error(error);
    showToast('GIF 生成失败，请尝试缩短录制时间或使用最新版 Chrome / Edge');
  } finally {
    button.disabled = false;
    gifExporting = false;
    button.textContent = oldText || '✦ 导出 GIF';
    $('record-status').hidden = true;
  }
}

function toggleSound() {
  if (soundEnabled) {
    audioNodes.forEach((node) => { try { node.stop(); } catch { /* already stopped */ } });
    audioNodes = [];
    soundEnabled = false;
    $('sound-toggle').classList.remove('sound-on');
    showToast('环境音已关闭');
    return;
  }
  try {
    audioContext = audioContext || new AudioContext();
    if (audioContext.state === 'suspended') void audioContext.resume();
    const master = audioContext.createGain();
    master.gain.value = 0.018;
    master.connect(audioContext.destination);
    [130.81, 196, 261.63].forEach((frequency, index) => {
      const oscillator = audioContext!.createOscillator();
      const gain = audioContext!.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.value = index === 0 ? 0.5 : 0.22;
      oscillator.connect(gain);
      gain.connect(master);
      oscillator.start();
      audioNodes.push(oscillator);
    });
    soundEnabled = true;
    $('sound-toggle').classList.add('sound-on');
    showToast('轻柔环境音已开启');
  } catch {
    showToast('当前浏览器暂不支持环境音');
  }
}

cameraStartButton.addEventListener('click', () => void startCamera());
$('upload-trigger').addEventListener('click', () => photoInput.click());
photoInput.addEventListener('change', () => {
  if (photoInput.files) addPhotos(photoInput.files);
  photoInput.value = '';
});
$('tree-mode').addEventListener('click', () => { if (storyMode) stopStory(); setMode('tree'); });
$('scatter-mode').addEventListener('click', () => { if (storyMode) stopStory(); setMode('scatter'); });
$('reset-view').addEventListener('click', () => {
  if (storyMode) stopStory();
  targetRotationY = 0;
  targetRotationX = 0;
  treeGroup.rotation.set(0, 0, 0);
  focusedPhoto = null;
  setMode('tree');
  showToast('视角已重置');
});
$('sound-toggle').addEventListener('click', toggleSound);
$('theme-select').addEventListener('change', (event) => applyTheme((event.target as HTMLSelectElement).value as ThemeKey));
$('story-toggle').addEventListener('click', () => {
  const panel = $('story-panel');
  panel.toggleAttribute('hidden');
  renderStoryList();
});
$('story-close').addEventListener('click', () => $('story-panel').setAttribute('hidden', ''));
$('story-sort').addEventListener('change', (event) => sortPhotos((event.target as HTMLSelectElement).value as typeof storySort));
$('story-play').addEventListener('click', toggleStory);
$('record-toggle').addEventListener('click', toggleRecording);
$('gif-export').addEventListener('click', () => void exportGif());

renderer.domElement.addEventListener('pointerdown', (event) => {
  pointerDown = true;
  lastPointerX = event.clientX;
  lastPointerY = event.clientY;
  renderer.domElement.setPointerCapture(event.pointerId);
});
renderer.domElement.addEventListener('pointermove', (event) => {
  if (!pointerDown) return;
  targetRotationY += (event.clientX - lastPointerX) * 0.006;
  targetRotationX += (event.clientY - lastPointerY) * 0.003;
  lastPointerX = event.clientX;
  lastPointerY = event.clientY;
});
renderer.domElement.addEventListener('pointerup', () => { pointerDown = false; });
renderer.domElement.addEventListener('pointercancel', () => { pointerDown = false; });
window.addEventListener('keydown', (event) => {
  if (event.code === 'Space' && !(event.target instanceof HTMLInputElement)) {
    event.preventDefault();
    setMode(visualMode === 'tree' ? 'scatter' : 'tree');
  }
  if (event.key.toLowerCase() === 'r') {
    targetRotationY = 0;
    targetRotationX = 0;
  }
});

function handleCameraFrame() {
  if (cameraRunning && handLandmarker && video.readyState >= 2 && video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    try {
      const result = handLandmarker.detectForVideo(video, performance.now());
      if (result.landmarks?.length) {
        const landmarks = result.landmarks[0];
        const gesture = classifyHand(landmarks);
        if (gesture === candidateGesture) candidateFrames++;
        else {
          candidateGesture = gesture;
          candidateFrames = 1;
        }
        // Require a few consecutive frames before changing visual state.
        if (candidateFrames >= 3) {
          applyGesture(gesture, landmarks);
        }
      } else {
        candidateGesture = 'none';
        candidateFrames = 0;
        currentGesture = 'none';
        $('gesture-readout').textContent = '请将手放入摄像头画面';
        $('hand-dot').classList.remove('active');
        document.querySelectorAll('.gesture-item').forEach((item) => item.classList.remove('detected'));
      }
    } catch (error) {
      console.warn('Hand tracking frame skipped:', error);
    }
  }
}

const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.04);
  const time = clock.elapsedTime;
  handleCameraFrame();
  if (storyMode) {
    storyElapsed += delta;
    if (storyElapsed >= 4.2 && photoCards.length > 1) { storyElapsed = 0; storyIndex = (storyIndex + 1) % photoCards.length; showStoryFrame(); }
  }

  const positionAttribute = particleGeometry.getAttribute('position') as THREE.BufferAttribute;
  const array = positionAttribute.array as Float32Array;
  const target = visualMode === 'tree' ? treeTargets : scatterTargets;
  const easing = 1 - Math.pow(0.001, delta);
  for (let i = 0; i < PARTICLE_COUNT * 3; i++) {
    array[i] += (target[i] - array[i]) * easing;
  }
  positionAttribute.needsUpdate = true;

  treeGroup.rotation.y += (targetRotationY - treeGroup.rotation.y) * Math.min(1, delta * 3.2);
  treeGroup.rotation.x += (targetRotationX - treeGroup.rotation.x) * Math.min(1, delta * 2.5);
  topStar.rotation.y += delta * 0.7;
  topStar.rotation.x = Math.sin(time * 0.8) * 0.12;
  starField.rotation.y = time * 0.006;

  for (const card of photoCards) {
    const home = card.userData.homePosition as THREE.Vector3;
    const scattered = card.userData.scatterPosition as THREE.Vector3;
    const targetPosition = card === focusedPhoto ? new THREE.Vector3(0, 0.05, 5.4) : (visualMode === 'tree' ? home : scattered);
    const targetScale = card === focusedPhoto ? 2.15 : (visualMode === 'tree' ? 0.74 : 0.88);
    card.position.lerp(targetPosition, Math.min(1, delta * (card === focusedPhoto ? 4.2 : 2.3)));
    const scale = card.scale.x + (targetScale - card.scale.x) * Math.min(1, delta * 3.5);
    card.scale.setScalar(scale);
    if (card === focusedPhoto) {
      card.quaternion.slerp(camera.quaternion, Math.min(1, delta * 3.5));
    } else if (visualMode === 'tree') {
      const lookTarget = new THREE.Vector3(home.x * 2.1, home.y + 0.1, home.z * 2.1);
      const dummy = new THREE.Object3D();
      dummy.position.copy(home);
      dummy.lookAt(lookTarget);
      card.quaternion.slerp(dummy.quaternion, Math.min(1, delta * 1.8));
    }
  }

  renderer.render(scene, camera);
}

function resize() {
  const width = sceneHost.clientWidth || window.innerWidth;
  const height = sceneHost.clientHeight || window.innerHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
}
window.addEventListener('resize', resize);
resize();
applyTheme('classic', false);
renderStoryList();
updatePhotoCounter();
animate();

window.addEventListener('beforeunload', () => {
  stopCamera();
  photoCards.forEach((card) => { if (card.userData.objectUrl) URL.revokeObjectURL(String(card.userData.objectUrl)); });
  if (mediaRecorder?.state === 'recording') mediaRecorder.stop();
  recordingStream?.getTracks().forEach((track) => track.stop());
  window.clearInterval(recordingTimer);
  handLandmarker?.close();
  renderer.dispose();
});
