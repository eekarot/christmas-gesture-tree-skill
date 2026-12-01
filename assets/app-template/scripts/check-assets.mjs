import { access, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const model = path.join(root, 'public', 'models', 'hand_landmarker.task');
const wasmDir = path.join(root, 'public', 'wasm');

// FilesetResolver picks the SIMD build on modern browsers and falls back to the nosimd pair.
// A copy that is missing any of these looks healthy to a loose check but fails at runtime.
const requiredWasm = [
  ['vision_wasm_internal.js', 50_000],
  ['vision_wasm_internal.wasm', 1_000_000],
  ['vision_wasm_nosimd_internal.js', 50_000],
  ['vision_wasm_nosimd_internal.wasm', 1_000_000],
];

try {
  await access(model);
  const modelInfo = await stat(model);
  if (modelInfo.size < 1_000_000) throw new Error('model file is too small');

  const problems = [];
  for (const [name, minSize] of requiredWasm) {
    const file = path.join(wasmDir, name);
    try {
      const info = await stat(file);
      if (info.size < minSize) problems.push(`${name} 只有 ${info.size} 字节，疑似复制不完整`);
    } catch {
      problems.push(`${name} 缺失`);
    }
  }
  if (problems.length) throw new Error(problems.join('；'));

  const wasmFiles = (await readdir(wasmDir)).filter((name) => /\.(js|wasm)$/.test(name));
  console.log(`✓ Local model: ${(modelInfo.size / 1024 / 1024).toFixed(1)} MB`);
  console.log(`✓ MediaPipe WASM assets: ${wasmFiles.length} files (all required files present)`);
} catch (error) {
  console.error('Local recognition assets are incomplete. Run npm run setup and retry.');
  console.error(error.message);
  process.exit(1);
}
