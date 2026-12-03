let koreanInstallPrompt = null;
const pwaStatusEl = () => document.getElementById('pwaStatus');
function setPwaStatus(message, state='ok') {
  const el=pwaStatusEl();
  if(el){el.textContent=message;el.dataset.state=state;}
}
function isStandalonePwa(){
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  koreanInstallPrompt=event;
  const a=document.getElementById('installPwaHero');
  const b=document.getElementById('installPwaPage');
  if(a)a.hidden=false;
  if(b){b.hidden=false;b.textContent='添加到手机桌面（可选）';}
});
window.addEventListener('appinstalled', () => {
  koreanInstallPrompt=null;
  const a=document.getElementById('installPwaHero');
  const b=document.getElementById('installPwaPage');
  if(a){a.hidden=false;a.textContent='已添加';a.disabled=true;}
  if(b){b.textContent='已添加';b.disabled=true;}
  setPwaStatus('学习网站已添加到桌面。此步骤可选，不影响网页离线语音。','ok');
});
async function installKoreanPwa(){
  if(isStandalonePwa()){setPwaStatus('当前已从桌面快捷方式打开。','ok');return;}
  if(koreanInstallPrompt){
    koreanInstallPrompt.prompt();
    const choice=await koreanInstallPrompt.userChoice;
    koreanInstallPrompt=null;
    setPwaStatus(choice.outcome==='accepted'?'已添加到桌面。':'暂未添加；也可以继续在浏览器中使用。',choice.outcome==='accepted'?'ok':'warn');
    return;
  }
  setPwaStatus('添加桌面快捷方式是可选项：Android Chrome 菜单「⋮」→「添加到主屏幕」。无需安装 APK。','warn');
}
const koreanShellCache = 'korean-study-v62-shell-rollback-1';
async function requireKoreanOfflinePage() {
  if (!window.isSecureContext || !navigator.serviceWorker) {
    throw new Error('请在支持离线缓存的浏览器中通过 HTTPS 打开本站');
  }
  const worker = navigator.serviceWorker;
  const hasShell = async () => Boolean(await (await caches.open(koreanShellCache)).match(new URL('./index.html', location.href)));
  if (worker.controller && await hasShell()) return (await (await caches.open(koreanShellCache)).keys()).length;
  let timer;
  let onControl;
  try {
    await Promise.race([
      (async () => {
        await worker.register('./sw.js', { scope: './', updateViaCache: 'none' });
        await worker.ready;
        await new Promise(resolve => {
          if (!timer) return;
          onControl = () => { if (worker.controller) resolve(); };
          worker.addEventListener('controllerchange', onControl);
          onControl();
        });
      })(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('离线网页初始化超时，请联网刷新后重试')), 20000);
      })
    ]);
  } finally {
    clearTimeout(timer);
    timer = null;
    if (onControl) worker.removeEventListener('controllerchange', onControl);
  }
  const cache = await caches.open(koreanShellCache);
  const keys = await cache.keys();
  if (!keys.some(key => key.url === new URL('./index.html', location.href).href)) {
    throw new Error('新版离线网页尚未缓存，请联网刷新后重试');
  }
  return keys.length;
}
async function prepareOfflineLearning() {
  setPwaStatus('正在检查离线网页缓存…', 'warn');
  try {
    const count = await requireKoreanOfflinePage();
    setPwaStatus(`离线网页缓存已启用（${count} 个文件）。请在本设备下载并测试语音包。`);
  } catch (error) {
    setPwaStatus('离线网页准备失败：' + error.message, 'warn');
  }
}
window.addEventListener('load', () => {
  if (isStandalonePwa()) {
    for (const id of ['installPwaHero', 'installPwaPage']) {
      const button = document.getElementById(id);
      if (button) { button.hidden = false; button.textContent = '已添加'; button.disabled = true; }
    }
  }
  prepareOfflineLearning();
});

