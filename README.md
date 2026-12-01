# Christmas Gesture Tree Skill

**Version 2.0.1**

一个面向 WorkBuddy、Codex、pi 的通用 Agent Skill：让编程小白通过自然语言创建并运行本地手势控制 3D 圣诞树。v2 增加主题定制、照片故事和视频/GIF 导出。

## 2.0.1 修复了什么

- `npm run setup` 不再破坏已有文件：改为逐个文件复制，可安全重复执行（旧版在沙箱终端里会中途中断并删掉已复制的 `vision_wasm_internal.js`）。
- `npm run check` 会强校验 4 个 MediaPipe 文件（`vision_wasm_internal.js/.wasm`、`vision_wasm_nosimd_internal.js/.wasm`）与模型体积；文件不全时报错，而不是等到打开摄像头才失败。
- 照片故事面板的缩略图首次渲染不再空白。
- 修掉「开启摄像头 / 添加照片」在中等高度窗口（约 1024×600、1280×700、1366×768）被手势面板遮住的问题，这两颗按钮现在始终可见可点。

## 包内内容

- `SKILL.md`：Agent 工作流与安全约束
- `CHANGELOG.md`：版本变更记录
- `assets/app-template/`：完整的 Vite + Three.js + MediaPipe 本地应用模板，含 v2 创作工具
- `references/`：技术说明、手势说明和排错指南
- `agents/openai.yaml`：Codex / OpenAI Skill UI 元数据

## 最简单的使用方式

### WorkBuddy

1. 打开「技能」→「添加技能」→「上传技能」。
2. 选择本 ZIP 包。
3. 启用技能，打开一个本地工作目录。
4. 对 Agent 说：`帮我创建并启动手势圣诞树，项目放在当前目录。再帮我选择冰雪蓝主题，整理照片故事并录制一段互动视频。`

### Codex

将解压后的 `christmas-gesture-tree-skill` 目录复制到以下任一位置：

- 全局：`~/.codex/skills/christmas-gesture-tree/`
- 项目级：`<项目>/.agents/skills/christmas-gesture-tree/`

重新启动 Codex（或刷新 Skills），然后输入：`$christmas-gesture-tree 帮我创建并启动圣诞树。`

### pi

将目录复制到以下任一位置：

- 全局：`~/.pi/agent/skills/christmas-gesture-tree/`
- 通用全局：`~/.agents/skills/christmas-gesture-tree/`
- 项目级：`<项目>/.pi/skills/christmas-gesture-tree/` 或 `<项目>/.agents/skills/christmas-gesture-tree/`

然后输入：`/skill:christmas-gesture-tree 帮我创建并启动圣诞树。`

> 不同版本的 WorkBuddy/pi 可能调整技能管理入口；若客户端提供本地技能导入，优先使用客户端界面。这个包采用开放的 `SKILL.md` 目录结构，不依赖某一家 Agent 的私有 API。

## v2 新增功能

- **主题定制**：经典金色、圣诞绿、冰雪蓝、赛博朋克四套主题，切换后即时更新粒子、灯光和背景。
- **照片故事**：上传多张照片后，打开「照片故事」编辑每张照片的说明；可以按文件修改时间、文件名排序，也可以用 ↑ ↓ 自定义顺序；点击「播放故事」自动逐张聚焦并展示文字。日期使用文件修改时间，不保证等于照片拍摄时间。
- **视频录制**：点击「录制视频」开始，再点击一次停止并保存。浏览器支持 MP4 时导出 MP4，否则自动导出 WebM。
- **GIF 导出**：点击「导出 GIF」自动录制约 5 秒 480×270 的 3D 场景动画并下载。

导出的视频/GIF 包含 3D 场景、照片装饰和场景内的故事字幕，不包含网页按钮、摄像头预览等界面元素。录制和 GIF 编码均在本地浏览器完成。

## 如果想直接运行模板（不经过 Agent）

进入 `assets/app-template/`。Windows 用户可以双击 `start-windows.bat`；macOS/Linux 用户可以运行 `bash start-macos-linux.sh`。首次运行需要安装 Node.js 20+，并联网下载依赖和模型。

也可以手动运行：

```bash
npm install
npm run setup
npm run check
npm run dev
```

浏览器打开 `http://localhost:5173`，点击「开启摄像头」。首次安装需要联网下载 npm 依赖和 MediaPipe 模型/WASM；成功后应用运行在本地，不需要云服务器或模型 API Key。

## 系统要求

- Node.js 20+
- Chrome / Edge 新版本（建议开启硬件加速）
- 可用摄像头
- 支持 WebGL 的显卡/浏览器

## 隐私

摄像头帧由浏览器内的 MediaPipe 本地处理；上传照片只在当前浏览器会话中用于生成纹理。模板不包含云端上传、分析统计、用户登录或远程数据库。

## 技术参考

- MediaPipe Hand Landmarker: https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker
- MediaPipe Web setup: https://developers.google.com/edge/mediapipe/solutions/setup_web
- Three.js: https://threejs.org/docs/
