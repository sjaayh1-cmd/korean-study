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
async function prepareOfflineLearning(){
  if(!('serviceWorker' in navigator)){setPwaStatus('当前浏览器不支持 Service Worker，无法离线打开网页。请使用最新版 Chrome/Edge。','warn');return;}
  try{
    const reg=await navigator.serviceWorker.register('./sw.js',{scope:'./'});
    await navigator.serviceWorker.ready;
    let persisted=false;
    if(navigator.storage?.persist)persisted=await navigator.storage.persist();
    const cache=await caches.open('korean-study-v62-shell-1');
    const keys=await cache.keys();
    setPwaStatus(`离线网页缓存已准备：${keys.length} 个文件。${persisted?'已申请并获准持久化存储。':'浏览器未授予持久化存储；请勿清理本站点数据。'}${reg.active?' Service Worker 已启用。':''}`,'ok');
  }catch(error){setPwaStatus('离线网页准备失败：'+(error?.message||error)+'。请确认通过 HTTPS 打开网站。','warn');}
}
async function initKoreanPwa(){
  const standalone=isStandalonePwa();
  const a=document.getElementById('installPwaHero');
  const b=document.getElementById('installPwaPage');
  if(standalone){if(a){a.hidden=false;a.textContent='已添加';a.disabled=true;}if(b){b.textContent='已添加';b.disabled=true;}}
  if('serviceWorker' in navigator && (location.protocol==='https:' || location.hostname==='localhost' || location.hostname==='127.0.0.1')){
    try{
      await navigator.serviceWorker.register('./sw.js',{scope:'./'});
      await navigator.serviceWorker.ready;
      const cache=await caches.open('korean-study-v62-shell-1');
      const keys=await cache.keys();
      setPwaStatus(`网页离线缓存已启用（${keys.length} 个文件）。首次再下载离线语音包，即可在本设备断网发音。`,'ok');
      if(navigator.storage?.persist)await navigator.storage.persist();
    }catch(e){setPwaStatus('Service Worker 注册失败：'+(e?.message||e)+'。请检查 HTTPS 部署。','warn');}
  }else{
    setPwaStatus('离线使用需要 HTTPS 网站（GitHub Pages 支持）。请通过网站地址打开。','warn');
  }
}
window.addEventListener('online',()=>setPwaStatus('网络已连接。可下载或检查离线语音包。','ok'));
window.addEventListener('offline',()=>setPwaStatus('当前已离线。已缓存网页和语音模型可继续使用。','ok'));
window.addEventListener('load',initKoreanPwa);
