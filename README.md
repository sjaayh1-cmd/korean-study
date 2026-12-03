# 韩语学习中心 V6.2（纯网站离线语音版）

## 使用方式

1. 将本目录中的网站文件部署到 HTTPS 静态网站（当前项目采用 GitHub Pages：`main` 分支、根目录 `/`）。
2. 用 Android Chrome 或 Windows Chrome/Edge 打开网站。
3. 首次联网进入「离线语音与资料」，点击「下载离线语音包」，等待完成。
4. 之后在延世课程、词典中点击「朗读」。首次生成的短词读音会额外保存在本地；模型和运行时也保存在浏览器缓存中。
5. 断网后重新打开此前访问过的网站，即可使用已缓存页面与模型发音。

不需要 APK、Python、Node.js、BAT 文件或额外桌面程序。桌面快捷方式/PWA 添加为可选项，不是语音功能的前置条件。

## 离线语音技术

- Runtime：Transformers.js 3.8.1 + ONNX Runtime Web（WASM CPU），通过 jsDelivr ES module CDN 加载并由 Service Worker 缓存运行文件。
- Model：`open-world-group/Supertonic-3-ONNX`，revision `0642207fc25f1a390cde0d7a4536de477d372b4a`。
- Precision：text encoder `fp32`、latent denoiser `q8`、voice decoder `fp32`。模型卡建议该组合用于 WASM 设备，减少内存占用；模型支持韩语。
- Estimated first download：约 210 MB（模型文件大小和浏览器缓存开销会变化）。建议 Wi-Fi 和至少 300 MB 可用空间。
- Model cache：Transformers.js Browser Cache + WASM cache；Service Worker 缓存网页运行时和语音风格文件；短词生成的 WAV 读音最多保留最近 160 条。
- Local privacy：合成在当前设备执行，输入文本不发送到 TTS 云端 API。首次下载会从 Hugging Face 下载模型，从 jsDelivr 下载浏览器运行库。

## 重要限制

- 每台设备、每个浏览器都要首次下载一次；Android 与 Windows 不共享本地缓存。
- 必须通过 HTTPS（GitHub Pages 可用）；直接双击 HTML 文件不支持 Service Worker。
- 断网发音需要先成功完成一次模型下载。若浏览器清除本站点数据或系统清理缓存，可能需要重新下载。
- WASM CPU 推理兼容性较广，但速度受设备性能影响。旧手机可能耗时较长或因内存不足失败。
- 当前执行环境无法启动真实 Android/Windows 浏览器或下载 200MB 模型，因此此构建已完成静态代码检查，但真实设备断网发音仍需验收。

## 原有学习数据

本次只替换语音架构与离线说明；延世课程、TOPIK 页面、词典与原学习记录代码保持原样。延世与 TOPIK 记录仍独立保存在各自浏览器本地。

## 许可

- Supertonic 3 模型：OpenRAIL-M（按模型卡许可条款使用）。
- Transformers.js：Apache-2.0。
- ONNX Runtime Web：MIT。
- 本项目未将第三方模型权重复制进网站压缩包；首次下载由浏览器直接从模型仓库取得。
