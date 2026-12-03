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
        let response;
        try {
          response = await fetch(request);
        } catch (error) {
          throw new Error(`无法从 huggingface.co 下载音色 voices/${voice}.bin：${error.message}`, { cause: error });
        }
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
    const runtimeBase = new URL('./', location.href);
    let mod;
    let localRuntime = true;
    try {
      mod = await import(new URL('transformers.min.js', runtimeBase).href);
    } catch (localError) {
      localRuntime = false;
      try {
        mod = await import(TRANSFORMERS_URL);
      } catch (cdnError) {
        throw new Error('本站和 jsDelivr 的语音运行库都未能加载：' + localError.message, { cause: cdnError });
      }
    }
    const env = mod.env;
    env.allowRemoteModels = true;
    env.allowLocalModels = false;
    env.useBrowserCache = true;
    // GitHub Pages does not set COOP/COEP, so use one WASM thread for broad compatibility.
    if (env.backends?.onnx?.wasm) {
      env.backends.onnx.wasm.numThreads = 1;
      if (localRuntime) env.backends.onnx.wasm.wasmPaths = runtimeBase.href;
    }
    transformerModule = mod;
    return mod;
  }

  async function hasCachedVoicePack() {
    const model = await caches.open(MODEL_CACHE);
    const voices = await caches.open(VOICE_CACHE);
    const cached = await Promise.all(REQUIRED_FILES.map(file =>
      (file.startsWith('voices/') ? voices : model).match(MODEL_BASE + file)));
    return cached.every(response => response?.ok);
  }

  async function loadCachedPipeline(mod, options) {
    const { env, AutoTokenizer, SupertonicForConditionalGeneration, TextToAudioPipeline } = mod;
    const localOptions = { ...options, local_files_only: true };
    const previous = env.allowLocalModels;
    env.allowLocalModels = true;
    try {
      const tokenizer = await AutoTokenizer.from_pretrained(MODEL_ID, localOptions);
      const model = await SupertonicForConditionalGeneration.from_pretrained(MODEL_ID, localOptions);
      return new TextToAudioPipeline({ task: 'text-to-speech', tokenizer, model });
    } finally {
      env.allowLocalModels = previous;
    }
  }

  async function readVoiceStyle(voice) {
    const response = await (await caches.open(VOICE_CACHE)).match(voiceUrl(voice));
    if (!response?.ok) throw new Error('本地音色 ' + voice + ' 缺失，请重新导入语音包');
    return new Float32Array(await response.arrayBuffer());
  }

  async function ensurePipeline(forPlayback = false) {
    if (synthesizer) return synthesizer;
    if (pipelinePromise) return pipelinePromise;
    pipelinePromise = (async () => {
      setStatus('正在检查离线网页缓存…', 'warn');
      await requireKoreanOfflinePage();
      await requestPersistentStorage();
      const mod = await loadTransformerLibrary();
      const localOnly = await hasCachedVoicePack();
      setProgress(0, true);
      setStatus(localOnly ? '正在初始化已保存的本地模型…' : '正在加载 Supertonic 3 韩语模型。首次下载约 210 MB，请保持页面打开…', 'warn');
      const modelFiles = new Set();
      const pendingFiles = new Set();
      const options = {
        revision: MODEL_REVISION,
        device: 'wasm',
        dtype: { text_encoder: 'fp32', latent_denoiser: 'q8', voice_decoder: 'fp32' },
        progress_callback(event) {
          updateModelProgress(event);
          if (event.name !== MODEL_ID || !event.file) return;
          if (event.status === 'initiate') pendingFiles.add(event.file);
          if (event.status === 'done') {
            pendingFiles.delete(event.file);
            modelFiles.add(event.file);
          }
        }
      };
      const pipe = await (localOnly
        ? loadCachedPipeline(mod, options)
        : mod.pipeline('text-to-speech', MODEL_ID, options)).catch(error => {
        if (localOnly) throw new Error('已保存模型初始化失败：' + error.message, { cause: error });
        const files = [...pendingFiles].join('、');
        const context = files ? `模型加载失败（huggingface.co，尚未完成：${files}）` : '模型或 WASM 初始化失败';
        throw new Error(`${context}：${error.message}`, { cause: error });
      });
      try {
        setStatus('正在验证浏览器缓存并生成韩语试音…', 'warn');
        await cacheVoiceStyles();
        const modelCache = await caches.open('transformers-cache');
        const base = `https://huggingface.co/${MODEL_ID}/resolve/${MODEL_REVISION}/`;
        const cached = await Promise.all([...modelFiles].map(file => modelCache.match(base + file)));
        if (!cached.length || cached.some(response => !response)) {
          throw new Error('模型文件未完整保存，请检查浏览器存储空间');
        }
        if (!(forPlayback && isAndroid && localOnly && hasReadyFlag())) {
          const sample = await pipe('<ko>안녕하세요.</ko>', {
            speaker_embeddings: await readVoiceStyle('M1'), num_inference_steps: 5
          });
          if (!sample.audio?.length) throw new Error('语音模型未生成试音');
        }
        try { localStorage.setItem('korean-study-v62-tts-ready', '1'); } catch (_) {}
        synthesizer = pipe;
      } catch (error) {
        try { await pipe.dispose(); } catch (_) {}
        throw error;
      }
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

  async function playBlob(blob, request) {
    const context = unlockAudio();
    if (context) {
      const bytes = await blob.arrayBuffer();
      const decoded = await context.decodeAudioData(bytes);
      await context.resume();
      if (request !== playbackRequest) return;
      if (activeSource) { try { activeSource.stop(); } catch (_) {} }
      activeSource = context.createBufferSource();
      activeSource.buffer = decoded;
      activeSource.connect(context.destination);
      activeSource.onended = () => { activeSource = null; setStatus('韩语发音完成（本地播放）', 'ok'); };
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

  async function downloadSiteVoicePack() {
    const base = new URL('./', location.href);
    const [notice, manifest] = await Promise.all([
      fetch(new URL('voice-pack-LICENSE.txt', base)), fetch(new URL('voice-pack-manifest.json', base))
    ]);
    if (notice.status === 404 || manifest.status === 404) return false;
    if (![notice, manifest].every(response => response.ok)) {
      throw new Error('网站语音包或模型许可文件尚未发布，请联系网站制作人');
    }
    const info = await manifest.json();
    if (info.revision !== MODEL_REVISION || !Number.isSafeInteger(info.size) ||
        info.size <= 0 || info.size > PACK_LIMIT || !Array.isArray(info.parts) ||
        !info.parts.length || info.parts.length > 23 ||
        info.parts.reduce((sum, part) => sum + part.size, 0) !== info.size) {
      throw new Error('网站语音包清单无效');
    }
    const blobs = [];
    let received = 0;
    for (const [index, part] of info.parts.entries()) {
      const name = 'part-' + String(index + 1).padStart(2, '0') + '.bin';
      if (part.name !== name || !Number.isSafeInteger(part.size) || part.size <= 0 || part.size > 20 * 1024 * 1024) {
        throw new Error('网站语音包分片清单无效');
      }
      const response = await fetch(new URL('voice-pack-' + name, base));
      if (!response.ok) throw new Error('网站语音包第 ' + (index + 1) + ' 段下载失败（HTTP ' + response.status + '）');
      const blob = await response.blob();
      if (blob.size !== part.size) throw new Error('网站语音包分片大小不符，请重试');
      const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
      const hex = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
      if (hex !== part.sha256) throw new Error('网站语音包分片校验失败，请重试');
      blobs.push(blob);
      received += blob.size;
      setProgress(received / info.size * 85);
      setStatus('正在从本站下载语音包 · ' + Math.round(received / info.size * 100) + '%', 'warn');
    }
    await storePack(new Blob(blobs), percent => {
      setProgress(85 + percent * 0.14);
      setStatus('正在保存模型和音色…', 'warn');
    });
    return true;
  }

  async function downloadOfflineVoice() {
    const button = byId('downloadTtsPack');
    if (button) button.disabled = true;
    try {
      setStatus('正在准备离线语音包。首次下载约 210 MB，请使用 Wi-Fi…', 'warn');
      if (!await hasCachedVoicePack()) {
        await requireKoreanOfflinePage();
        await requestPersistentStorage();
        await downloadSiteVoicePack();
      }
      await ensurePipeline();
      setStatus('离线语音包已准备好。可关闭网络并点击课程/词典中的「朗读」测试。', 'ok');
    } catch (error) {
      console.error('[Korean TTS]', error);
      setStatus('离线语音准备失败：' + (error?.message || error), 'warn');
    } finally {
      if (button) button.disabled = false;
    }
  }

  function hasReadyFlag() { try { return localStorage.getItem('korean-study-v62-tts-ready') === '1'; } catch (_) { return false; } }

  const isAppleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (/Mac/i.test(navigator.platform || '') && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(navigator.userAgent);
  const speechModeKey = 'korean-study-speech-mode';
  let useAppleVoice = false;
  let appleUtterance = null;
  let playbackRequest = 0;

  function modelSteps(text) {
    return isAndroid && text.length <= 24 ? 3 : 5;
  }

  function speakWithAppleVoice(text, speed) {
    const engine = window.speechSynthesis;
    const voice = engine.getVoices().find(candidate =>
      /^ko(?:[-_]|$)/i.test(candidate.lang) && candidate.localService);
    if (!voice) {
      setStatus('Safari 暂未提供本机韩语音色。可以切回「离线语音模型」，或检查系统的韩语朗读声音。', 'warn');
      return;
    }
    const utterance = new window.SpeechSynthesisUtterance(text);
    utterance.lang = 'ko-KR';
    utterance.voice = voice;
    utterance.rate = speed;
    appleUtterance = utterance;
    utterance.onend = () => {
      if (appleUtterance !== utterance) return;
      appleUtterance = null;
      setStatus('浏览器韩语朗读完成。');
    };
    utterance.onerror = event => {
      if (appleUtterance !== utterance) return;
      appleUtterance = null;
      setStatus('浏览器韩语朗读失败：' + (event.error || '未知错误'), 'warn');
    };
    setStatus('正在使用浏览器自带韩语语音…');
    engine.speak(utterance);
  }

  function initAppleVoiceOption() {
    const selector = byId('appleSpeechMode');
    if (!selector || !isAppleMobile || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
    selector.parentElement.hidden = false;
    try { useAppleVoice = localStorage.getItem(speechModeKey) === 'apple'; } catch (_) {}
    selector.value = useAppleVoice ? 'apple' : 'model';
    window.speechSynthesis.getVoices();
    selector.addEventListener('change', () => {
      stopSpeech();
      useAppleVoice = selector.value === 'apple';
      try { localStorage.setItem(speechModeKey, selector.value); } catch (_) {}
      setStatus(useAppleVoice ? '已切换到浏览器自带韩语语音。请点击试听。' : '已切换到离线语音模型。请点击试听。');
    });
  }

  async function speak(text) {
    const clean = String(text ?? '').trim();
    if (!clean) { setStatus('没有可朗读的韩语内容。', 'warn'); return; }
    const voice = selectedVoice();
    const speed = selectedSpeed();
    stopSpeech(false);
    const request = playbackRequest;
    try {
      if (useAppleVoice) {
        speakWithAppleVoice(clean, speed);
        return;
      }
      unlockAudio();
      if (transferringPack) return;
      const cache = await caches.open(AUDIO_CACHE);
      const key = await audioCacheKey(clean, voice, speed);
      const cached = await cache.match(key);
      if (cached) {
        const blob = await cached.blob();
        if (request !== playbackRequest) return;
        setStatus('正在播放本地已缓存读音…', 'ok');
        await playBlob(blob, request);
        return;
      }
      if (!synthesizer && !pipelinePromise && !hasReadyFlag() && !await hasCachedVoicePack()) {
        throw new Error('还没有准备离线语音包。请先联网打开「离线语音与资料」，点击「下载离线语音包」；这一步会下载约 210 MB 模型。');
      }
      const pipe = await ensurePipeline(true);
      if (request !== playbackRequest) return;
      setStatus('正在本机生成韩语读音…', 'warn');
      const result = await pipe(`<ko>${clean}</ko>`, {
        speaker_embeddings: await readVoiceStyle(voice),
        num_inference_steps: modelSteps(clean),
        speed
      });
      const blob = floatAudioToWavBlob(result.audio, result.sampling_rate || 44100);
      if (request !== playbackRequest) return;
      setStatus('正在播放刚生成的本地韩语读音…', 'ok');
      await playBlob(blob, request);
      if (clean.length <= 120) {
        cache.put(key, new Response(blob, { headers: { 'Content-Type': 'audio/wav', 'X-Korean-TTS-Cached': String(Date.now()) } }))
          .then(() => pruneAudioCache(cache))
          .catch(error => console.warn('[Korean TTS] 无法保存读音', error));
      }
    } catch (error) {
      console.error('[Korean TTS]', error);
      if (request === playbackRequest) setStatus(`发音失败：${error?.message || error}`, 'warn');
    }
  }

  function stopSpeech(showStatus = true) {
    playbackRequest++;
    if (appleUtterance) {
      appleUtterance = null;
      window.speechSynthesis.cancel();
    }
    if (activeSource) activeSource.onended = null;
    if (activeSource) { try { activeSource.stop(); } catch (_) {} activeSource = null; }
    if (activeObjectUrl) { URL.revokeObjectURL(activeObjectUrl); activeObjectUrl = null; }
    if (showStatus) setStatus('已停止朗读。', 'ok');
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
      if (ready) setStatus('此浏览器曾准备过语音包。点击检查缓存或测试发音可重新验证。', 'ok');
      else setStatus('尚未下载离线语音包。首次联网点击「下载离线语音包」即可。', 'warn');
    } else {
      setStatus(ready ? '当前离线：已准备过语音包，可直接测试发音。' : '当前离线且尚无语音包记录；请联网完成首次下载。', ready ? 'ok' : 'warn');
    }
  }

  const MODEL_BASE = 'https://huggingface.co/' + MODEL_ID + '/resolve/' + MODEL_REVISION + '/';
  const MODEL_CACHE = 'transformers-cache';
  const PACK_FORMAT = 'korean-study-voice-pack-1';
  const PACK_LIMIT = 450 * 1024 * 1024;
  const REQUIRED_FILES = [
    'config.json', 'tokenizer.json', 'tokenizer_config.json',
    'onnx/text_encoder.onnx', 'onnx/latent_denoiser_quantized.onnx', 'onnx/voice_decoder.onnx',
    ...VOICES.map(voice => 'voices/' + voice + '.bin')
  ];
  let transferringPack = false;

  function packCacheName(file) {
    return file.startsWith('voices/') ? VOICE_CACHE : MODEL_CACHE;
  }

  function packFileAllowed(file) {
    return REQUIRED_FILES.includes(file) ||
      /^[a-z][a-z0-9_-]*\.json$/.test(file) ||
      /^onnx\/(text_encoder|latent_denoiser|voice_decoder)(?:_quantized)?\.onnx_data(?:_\d+)?$/.test(file);
  }

  function validatePackEntries(entries, dataSize) {
    if (!Array.isArray(entries) || entries.length > 64 || dataSize > PACK_LIMIT) {
      throw new Error('语音包大小或文件数量不符合要求');
    }
    const names = new Set();
    let size = 0;
    for (const entry of entries) {
      if (!entry || typeof entry.file !== 'string' || !packFileAllowed(entry.file) ||
          names.has(entry.file) || !Number.isSafeInteger(entry.size) || entry.size <= 0) {
        throw new Error('语音包含有无效文件记录');
      }
      names.add(entry.file);
      size += entry.size;
    }
    if (size !== dataSize || REQUIRED_FILES.some(file => !names.has(file))) {
      throw new Error('语音包不完整。请在能发音的电脑浏览器上重新导出');
    }
  }

  async function collectPack() {
    const entries = [];
    const blobs = [];
    for (const cacheName of [MODEL_CACHE, VOICE_CACHE]) {
      const cache = await caches.open(cacheName);
      for (const request of await cache.keys()) {
        if (!request.url.startsWith(MODEL_BASE)) continue;
        const file = request.url.slice(MODEL_BASE.length);
        if (!packFileAllowed(file) || packCacheName(file) !== cacheName) continue;
        const response = await cache.match(request);
        if (!response?.ok) continue;
        const blob = await response.blob();
        entries.push({file, size: blob.size});
        blobs.push(blob);
      }
    }
    validatePackEntries(entries, blobs.reduce((total, blob) => total + blob.size, 0));
    const header = new TextEncoder().encode(JSON.stringify({format: PACK_FORMAT, revision: MODEL_REVISION, entries}));
    const prefix = new DataView(new ArrayBuffer(4));
    prefix.setUint32(0, header.length);
    return new Blob([prefix.buffer, header, ...blobs], {type: 'application/octet-stream'});
  }

  async function storePack(pack, report = () => {}) {
    if (pack.size < 5 || pack.size > PACK_LIMIT + 65540) throw new Error('语音包大小无效');
    const prefix = new DataView(await pack.slice(0, 4).arrayBuffer());
    const length = prefix.getUint32(0);
    if (!length || length > 65536 || length > pack.size - 4) throw new Error('无法识别语音包');
    const header = JSON.parse(await pack.slice(4, 4 + length).text());
    if (header?.format !== PACK_FORMAT || header.revision !== MODEL_REVISION) {
      throw new Error('语音包版本不匹配。请在电脑上的同一网站重新导出');
    }
    let offset = 4 + length;
    validatePackEntries(header.entries, pack.size - offset);
    for (const entry of header.entries) {
      const cache = await caches.open(packCacheName(entry.file));
      const mime = entry.file.endsWith('.json') ? 'application/json' : 'application/octet-stream';
      const bytes = pack.slice(offset, offset + entry.size, mime);
      const key = MODEL_BASE + entry.file;
      if (!await cache.match(key)) await cache.put(key, new Response(bytes));
      offset += entry.size;
      report(offset / pack.size * 100);
    }
  }

  function setTransferBusy(busy) {
    transferringPack = busy;
    for (const id of ['exportTtsPack', 'importTtsPack', 'downloadTtsPack']) {
      const button = byId(id);
      if (button) button.disabled = busy;
    }
  }

  async function exportOfflineVoice() {
    if (transferringPack || byId('downloadTtsPack')?.disabled) return;
    setTransferBusy(true);
    try {
      setStatus('正在打包电脑浏览器里的模型和音色…', 'warn');
      const pack = await collectPack();
      const url = URL.createObjectURL(pack);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'korean-study-voice.kvoice';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setStatus('已生成语音包。把 .kvoice 文件传到手机，再在本页点击「从文件导入语音包」。');
    } catch (error) {
      setStatus('导出失败：' + error.message, 'warn');
    } finally {
      setTransferBusy(false);
    }
  }

  async function importOfflineVoice(file) {
    if (!file || transferringPack || byId('downloadTtsPack')?.disabled) return;
    setTransferBusy(true);
    try {
      await requireKoreanOfflinePage();
      await requestPersistentStorage();
      await storePack(file, percent => {
        setProgress(percent * 0.95, true);
        setStatus('正在导入模型和音色 · ' + Math.round(percent) + '%', 'warn');
      });
      setStatus('文件已导入，正在初始化语音并验证试音…', 'warn');
      await ensurePipeline();
    } catch (error) {
      setStatus('导入或试音失败：' + error.message, 'warn');
    } finally {
      setTransferBusy(false);
    }
  }


  byId('exportTtsPack')?.addEventListener('click', exportOfflineVoice);
  const packInput = byId('ttsPackFile');
  byId('importTtsPack')?.addEventListener('click', () => packInput?.click());
  packInput?.addEventListener('change', () => {
    const file = packInput.files[0];
    packInput.value = '';
    importOfflineVoice(file);
  });

  initAppleVoiceOption();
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

