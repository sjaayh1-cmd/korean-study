/* Korean Study Center V6.2 — browser-only offline TTS.
 * Transformers.js + Supertonic 3 ONNX (q8 latent denoiser, fp32 encoder/decoder).
 * First run downloads model assets into the browser Cache API; inference stays on-device.
 */
(() => {
  'use strict';
  const MODEL_ID = 'open-world-group/Supertonic-3-ONNX';
  const MODEL_REVISION = '0642207fc25f1a390cde0d7a4536de477d372b4a';
  const TRANSFORMERS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
  const VOICE_CACHE = 'korean-study-v62-voice-styles';
  const AUDIO_CACHE = 'korean-study-v62-word-audio';
  const VOICES = ['M1','M2','M3','M4','M5','F1','F2','F3','F4','F5'];
  let transformerModule = null;
  let pipelinePromise = null;
  let synthesizer = null;
  let activeSource = null;
  let audioContext = null;
  let activeObjectUrl = null;

  const byId = id => document.getElementById(id);
  const statusEl = () => byId('ttsPackStatus') || byId('speechStatus');
  function setStatus(message, state='ok') {
    const targets = [statusEl(), byId('speechStatus')].filter(Boolean);
    for (const el of new Set(targets)) { el.textContent = message; el.dataset.state = state; }
  }
  function setProgress(value, visible=true) {
    const el = byId('ttsPackProgress');
    if (!el) return;
    el.hidden = !visible;
    el.value = Math.max(0, Math.min(100, Number(value) || 0));
  }
  function selectedVoice() {
    const value = byId('voice')?.value || 'M1';
    return VOICES.includes(value) ? value : 'M1';
  }
  function selectedSpeed() {
    return Math.max(0.7, Math.min(1.2, Number(byId('rate')?.value || 0.9)));
  }
  function voiceUrl(voice) {
    return `https://huggingface.co/${MODEL_ID}/resolve/${MODEL_REVISION}/voices/${voice}.bin`;
  }

  async function ensureServiceWorkerControl() {
    if (!('serviceWorker' in navigator)) return false;
    if (!(location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      throw new Error('离线语音需要 HTTPS 网站；请通过 GitHub Pages 地址打开。');
    }
    await navigator.serviceWorker.register('./sw.js', { scope: './' });
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await Promise.race([
        new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true })),
        new Promise(resolve => setTimeout(resolve, 1800))
      ]);
    }
    return Boolean(navigator.serviceWorker.controller);
  }

  async function requestPersistentStorage() {
    try {
      if (navigator.storage?.persist) await navigator.storage.persist();
      if (navigator.storage?.estimate) {
        const { usage=0, quota=0 } = await navigator.storage.estimate();
        const free = Math.max(0, quota - usage);
        if (quota && free < 230 * 1024 * 1024) {
          setStatus('浏览器可用空间可能不足 230 MB。请先释放手机/电脑存储空间，再重新下载。', 'warn');
        }
      }
    } catch (_) { /* Storage persistence is best-effort. */ }
  }

  async function cacheVoiceStyles() {
    const cache = await caches.open(VOICE_CACHE);
    for (let i = 0; i < VOICES.length; i++) {
      const voice = VOICES[i];
      const url = voiceUrl(voice);
      const request = new Request(url, { mode: 'cors' });
      if (!await cache.match(request)) {
        if (!navigator.onLine) throw new Error(`音色 ${voice} 尚未缓存；请联网重新准备离线语音包。`);
        const response = await fetch(request);
        if (!response.ok) throw new Error(`下载音色 ${voice} 失败：HTTP ${response.status}`);
        await cache.put(request, response.clone());
      }
      setStatus(`准备预设音色 ${i+1}/${VOICES.length}：${voice}`, 'ok');
    }
  }

  function updateModelProgress(event) {
    if (!event || typeof event !== 'object') return;
    const file = event.file || event.name || event.task || '语音模型文件';
    const percent = Number(event.progress);
    if (Number.isFinite(percent)) {
      setProgress(percent, true);
      setStatus(`正在下载/准备：${file} · ${Math.round(percent)}%`, 'warn');
    } else if (event.status === 'done') {
      setStatus(`已完成：${file}`, 'ok');
    } else if (event.status === 'initiate' || event.status === 'download') {
      setStatus(`正在获取：${file}…`, 'warn');
    }
  }

  async function loadTransformerLibrary() {
    if (transformerModule) return transformerModule;
    setStatus('正在加载网页端语音运行库…', 'warn');
    const mod = await import(TRANSFORMERS_URL);
    const env = mod.env;
    env.allowRemoteModels = true;
    env.allowLocalModels = false;
    env.useBrowserCache = true;
    if ('useWasmCache' in env) env.useWasmCache = true;
    env.cacheKey = 'korean-study-v62-transformers-cache';
    // GitHub Pages does not set COOP/COEP, so use one WASM thread for broad compatibility.
    if (env.backends?.onnx?.wasm) env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, Math.max(1, navigator.hardwareConcurrency || 2)) : 1;
    transformerModule = mod;
    return mod;
  }

  async function ensurePipeline() {
    if (synthesizer) return synthesizer;
    if (pipelinePromise) return pipelinePromise;
    pipelinePromise = (async () => {
      await ensureServiceWorkerControl();
      await requestPersistentStorage();
      const { pipeline } = await loadTransformerLibrary();
      setProgress(0, true);
      setStatus('正在加载 Supertonic 3 韩语模型。首次下载约 210 MB，请保持页面打开…', 'warn');
      const pipe = await pipeline('text-to-speech', MODEL_ID, {
        revision: MODEL_REVISION,
        device: 'wasm',
        dtype: { text_encoder: 'fp32', latent_denoiser: 'q8', voice_decoder: 'fp32' },
        progress_callback: updateModelProgress
      });
      synthesizer = pipe;
      await cacheVoiceStyles();
      try { localStorage.setItem('korean-study-v62-tts-ready', '1'); } catch (_) {}
      setProgress(100, true);
      setStatus('离线语音包已准备完成。现在可以断网测试韩语发音。', 'ok');
      const button = byId('downloadTtsPack');
      if (button) button.textContent = '离线语音已准备 · 检查缓存';
      return synthesizer;
    })().catch(error => {
      pipelinePromise = null;
      synthesizer = null;
      setStatus(`离线语音准备失败：${error?.message || error}。联网后可以重新点击下载，已完成的缓存文件会尽量复用。`, 'warn');
      throw error;
    });
    return pipelinePromise;
  }

  async function audioCacheKey(text, voice, speed) {
    const raw = new TextEncoder().encode(`${MODEL_REVISION}|${voice}|${speed}|${text}`);
    let id;
    if (crypto?.subtle?.digest) {
      const digest = await crypto.subtle.digest('SHA-256', raw);
      id = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    } else {
      id = btoa(unescape(encodeURIComponent(`${voice}|${speed}|${text}`))).replace(/[^a-z0-9]/gi, '').slice(0, 120);
    }
    return new Request(new URL(`__korean_tts_audio__/${id}`, location.origin).href);
  }

  function floatAudioToWavBlob(audio, sampleRate) {
    const samples = audio instanceof Float32Array ? audio : Float32Array.from(audio || []);
    const buffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buffer);
    const write = (offset, value) => { for (let i=0; i<value.length; i++) view.setUint8(offset+i, value.charCodeAt(i)); };
    write(0, 'RIFF'); view.setUint32(4, 36 + samples.length*2, true); write(8, 'WAVE');
    write(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
    view.setUint16(22, 1, true); view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate*2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    write(36, 'data'); view.setUint32(40, samples.length*2, true);
    const pcm = new Int16Array(samples.length);
    for (let i=0; i<samples.length; i++) pcm[i] = Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767);
    new Uint8Array(buffer, 44).set(new Uint8Array(pcm.buffer));
    return new Blob([buffer], { type: 'audio/wav' });
  }

  function unlockAudio() {
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCtor) return null;
    if (!audioContext) audioContext = new AudioContextCtor();
    if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
    return audioContext;
  }

  async function playBlob(blob) {
    const context = unlockAudio();
    if (context) {
      const bytes = await blob.arrayBuffer();
      const decoded = await context.decodeAudioData(bytes.slice(0));
      if (activeSource) { try { activeSource.stop(); } catch (_) {} }
      activeSource = context.createBufferSource();
      activeSource.buffer = decoded;
      activeSource.connect(context.destination);
      activeSource.onended = () => { activeSource = null; setStatus('韩语发音完成（本地播放）', 'ok'); };
      await context.resume();
      activeSource.start(0);
      return;
    }
    if (activeObjectUrl) URL.revokeObjectURL(activeObjectUrl);
    activeObjectUrl = URL.createObjectURL(blob);
    const audio = new Audio(activeObjectUrl);
    audio.onended = () => { setStatus('韩语发音完成（本地播放）', 'ok'); URL.revokeObjectURL(activeObjectUrl); activeObjectUrl=null; };
    await audio.play();
  }

  async function pruneAudioCache(cache) {
    const keys = await cache.keys();
    if (keys.length <= 160) return;
    await Promise.all(keys.slice(0, keys.length - 160).map(key => cache.delete(key)));
  }

  async function downloadOfflineVoice() {
    const button = byId('downloadTtsPack');
    if (button) button.disabled = true;
    try {
      setStatus('正在准备离线语音包。首次下载约 210 MB，请使用 Wi-Fi…', 'warn');
      await ensurePipeline();
      setStatus('离线语音包已准备好。可关闭网络并点击课程/词典中的「朗读」测试。', 'ok');
    } catch (error) {
      console.error('[Korean TTS]', error);
    } finally {
      if (button) button.disabled = false;
    }
  }

  function hasReadyFlag() { try { return localStorage.getItem('korean-study-v62-tts-ready') === '1'; } catch (_) { return false; } }

  async function speak(text) {
    const clean = String(text ?? '').trim();
    if (!clean) { setStatus('没有可朗读的韩语内容。', 'warn'); return; }
    unlockAudio(); // Request audio permission synchronously from the user's click.
    const voice = selectedVoice();
    const speed = selectedSpeed();
    try {
      const cache = await caches.open(AUDIO_CACHE);
      const key = await audioCacheKey(clean, voice, speed);
      const cached = await cache.match(key);
      if (cached) {
        setStatus('正在播放本地已缓存读音…', 'ok');
        await playBlob(await cached.blob());
        return;
      }
      if (!synthesizer && !hasReadyFlag()) {
        throw new Error('还没有准备离线语音包。请先联网打开「离线语音与资料」，点击「下载离线语音包」；这一步会下载约 210 MB 模型。');
      }
      const pipe = await ensurePipeline();
      setStatus('正在本机生成韩语读音…', 'warn');
      const result = await pipe(`<ko>${clean}</ko>`, {
        speaker_embeddings: voiceUrl(voice),
        num_inference_steps: 5,
        speed
      });
      const blob = floatAudioToWavBlob(result.audio, result.sampling_rate || 44100);
      if (clean.length <= 120) {
        await cache.put(key, new Response(blob, { headers: { 'Content-Type': 'audio/wav', 'X-Korean-TTS-Cached': String(Date.now()) } }));
        await pruneAudioCache(cache);
      }
      setStatus('正在播放刚生成的本地韩语读音…', 'ok');
      await playBlob(blob);
    } catch (error) {
      console.error('[Korean TTS]', error);
      setStatus(`发音失败：${error?.message || error}`, 'warn');
    }
  }

  function stopSpeech() {
    if (activeSource) { try { activeSource.stop(); } catch (_) {} activeSource = null; }
    if (activeObjectUrl) { URL.revokeObjectURL(activeObjectUrl); activeObjectUrl = null; }
    setStatus('已停止朗读。', 'ok');
  }

  function testSpeech() {
    speak('안녕하세요. 한국어 발음을 연습해 봅시다.');
  }

  async function refreshPackStatus() {
    const button = byId('downloadTtsPack');
    let ready = false;
    try { ready = hasReadyFlag(); } catch (_) {}
    if (button && ready) button.textContent = '离线语音已准备 · 检查缓存';
    if (navigator.onLine) {
      if (ready) setStatus('已记录离线语音包准备成功。点击朗读时会从本地缓存加载模型。', 'ok');
      else setStatus('尚未下载离线语音包。首次联网点击「下载离线语音包」即可。', 'warn');
    } else {
      setStatus(ready ? '当前离线：已准备过语音包，可直接测试发音。' : '当前离线且尚无语音包记录；请联网完成首次下载。', ready ? 'ok' : 'warn');
    }
  }

  window.speak = speak;
  window.stopSpeech = stopSpeech;
  window.testAndroidSpeech = testSpeech; // Keep the existing button hook; it now tests the browser model on all devices.
  window.testOfflineSpeech = testSpeech;
  window.downloadOfflineVoice = downloadOfflineVoice;
  window.KoreanOfflineTTS = { load: ensurePipeline, speak, stop: stopSpeech };
  window.addEventListener('online', refreshPackStatus);
  window.addEventListener('offline', refreshPackStatus);
  window.addEventListener('load', refreshPackStatus);
})();
