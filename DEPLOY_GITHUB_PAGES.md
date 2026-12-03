# V6.2 发布到 GitHub Pages

你之前选择的发布方式是 `main` 分支、根目录 `/`。按下面方式替换网站文件即可：

1. 解压 `korean_study_v6_2.zip`。
2. 打开解压后的 `korean_study_v6_2` 文件夹。
3. 将文件夹里的内容上传到 GitHub 仓库 `sjaayh1-cmd/korean-study` 的 `main` 分支根目录；注意上传的是文件夹内部的内容，不是把整个文件夹再套一层。
4. 允许同名文件（例如 `index.html`、`manifest.webmanifest`）被新版本替换，并新增 `browser-tts.js`、`pwa.js`、`sw.js` 等文件。
5. 在仓库 Settings → Pages 中保持 Deploy from a branch、`main`、`/(root)`。
6. 等待 GitHub Pages 部署完成，再用 Android Chrome 和 Windows Chrome/Edge 打开网站。
7. 首次联网进入「离线语音与资料」，点击「下载离线语音包」。每台设备/浏览器分别下载一次。

## 上传后验证

- 首页版本应显示 V6.2。
- 离线语音页面能显示下载进度。
- 下载完成后显示「离线语音包已准备完成」。
- 断开网络，重新打开之前访问过的网站，点击词典中的「朗读」。

本次没有替你直接修改 GitHub 仓库；ZIP 是独立构建包，旧 V6.1 文件和旧仓库内容不会被本次构建覆盖。
