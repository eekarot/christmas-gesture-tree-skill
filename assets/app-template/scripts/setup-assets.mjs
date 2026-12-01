import { copyFile, mkdir, access, stat, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packageWasm = path.join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const publicWasm = path.join(root, 'public', 'wasm');
const modelDir = path.join(root, 'public', 'models');
const modelPath = path.join(modelDir, 'hand_landmarker.task');
const modelUrl = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

await mkdir(path.join(root, 'public'), { recursive: true });
await mkdir(modelDir, { recursive: true });

try {
  await access(packageWasm);
} catch {
  console.error('未找到 MediaPipe WASM 文件。请先在项目目录运行 npm install。');
  process.exit(1);
}

// Copy file by file with copyFile (no fs.rm), so re-running this script is safe and idempotent.
await mkdir(publicWasm, { recursive: true });
const wasmNames = (await readdir(packageWasm)).filter((name) => /\.(js|wasm)$/.test(name));
if (!wasmNames.length) {
  console.error('node_modules 中的 MediaPipe WASM 目录为空，请重新运行 npm install。');
  process.exit(1);
}
for (const name of wasmNames) {
  await copyFile(path.join(packageWasm, name), path.join(publicWasm, name));
}
console.log(`✓ MediaPipe WASM 已复制到 public/wasm（${wasmNames.length} 个文件）`);

let modelExists = false;
try {
  const info = await stat(modelPath);
  modelExists = info.size > 1_000_000;
} catch {
  // Model is not present yet.
}

if (!modelExists) {
  console.log('正在下载 Hand Landmarker 模型（首次安装需要联网，约数 MB）…');
  const response = await fetch(modelUrl, { redirect: 'follow' });
  if (!response.ok) {
    throw new Error(`模型下载失败：HTTP ${response.status}。请检查网络后重新运行 npm run setup。`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength < 1_000_000) {
    throw new Error('下载到的模型文件异常（文件过小），请检查网络代理后重试。');
  }
  await writeFile(modelPath, bytes);
  console.log(`✓ 模型下载完成（${(bytes.byteLength / 1024 / 1024).toFixed(1)} MB）`);
} else {
  console.log('✓ 已存在有效的 Hand Landmarker 模型，跳过下载');
}

console.log('\n本地识别资源准备完成。运行 npm run check 验证，再运行 npm run dev 启动。');
