# V6.2 升级审计报告

## 本次修改
- 移除网站对 Windows 本地 `/api/tts` 服务的依赖。
- 移除 Android 系统 TTS / 第三方 APK 的安装说明与发音调用。
- 新增 `browser-tts.js`：Transformers.js + Supertonic 3 ONNX 浏览器端推理。
- 使用 WASM CPU 与 q8 latent denoiser，目标兼容 Android Chrome 与 Windows Chrome/Edge。
- 新增一键下载状态、下载进度、浏览器缓存、持久化存储申请、10 种音色预缓存。
- 新增短词 WAV 本地缓存（最多 160 条）。
- 更新 Service Worker：缓存网页壳、Transformers.js CDN 运行文件和音色文件；模型权重由 Transformers.js Browser Cache 缓存。
- 延世课程、TOPIK、词典页面与各自学习记录代码未作内容改写。

## 资源参数
- 模型：`open-world-group/Supertonic-3-ONNX`
- Revision：`0642207fc25f1a390cde0d7a4536de477d372b4a`
- 精度组合：text_encoder fp32 / latent_denoiser q8 / voice_decoder fp32
- 预计首次下载约 210 MB，建议 Wi-Fi 和至少 300 MB 可用空间。

## 静态检查
- 已对 `browser-tts.js`、`pwa.js`、`sw.js` 运行 Node.js 语法检查。
- 已检查 HTML 标签结构和必要脚本引用。
- 已检查 ZIP 内含主站、TOPIK 词库、TOPIK 学习库、扩展学习页、PWA 清单、Service Worker 与离线 TTS 模块。

## 尚未完成的真机验收
当前构建环境没有 Android/Windows 浏览器和可用音频设备，且无法在此处下载约 210 MB 模型权重。因此不能声称已完成真实模型推理或断网播放测试。需要部署 HTTPS 后，在 Android 与 Windows 各自首次下载，再关闭网络验证。旧款/低内存手机可能运行缓慢或内存不足。

## 备份
原 V6.1 项目包保留为独立备份；本目录为 V6.2 新副本，不覆盖原目录。
