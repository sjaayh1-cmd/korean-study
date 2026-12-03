@echo off
setlocal
cd /d "%~dp0"
if not exist "site\index.html" goto failed
if not exist "runtime-staging" mkdir "runtime-staging"
if not exist "runtime-staging\ort" mkdir "runtime-staging\ort"

echo Downloading the pinned runtime packages from the official npm registry...
curl.exe --fail --location --retry 2 --connect-timeout 20 --max-time 180 --output "runtime-staging\transformers.tgz" "https://registry.npmjs.org/@huggingface/transformers/-/transformers-3.8.1.tgz" || goto failed
curl.exe --fail --location --retry 2 --connect-timeout 20 --max-time 180 --output "runtime-staging\ort.tgz" "https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.22.0-dev.20250409-89f8206ba4.tgz" || goto failed
tar.exe -xzf "runtime-staging\transformers.tgz" -C "runtime-staging" package/dist/transformers.min.js package/dist/ort-wasm-simd-threaded.jsep.mjs package/dist/ort-wasm-simd-threaded.jsep.wasm package/LICENSE || goto failed
tar.exe -xzf "runtime-staging\ort.tgz" -C "runtime-staging\ort" package/LICENSE package/ThirdPartyNotices.txt || goto failed
copy /y "runtime-staging\package\dist\transformers.min.js" "site\transformers.min.js" >nul || goto failed
copy /y "runtime-staging\package\dist\ort-wasm-simd-threaded.jsep.mjs" "site\ort-wasm-simd-threaded.jsep.mjs" >nul || goto failed
copy /y "runtime-staging\package\dist\ort-wasm-simd-threaded.jsep.wasm" "site\ort-wasm-simd-threaded.jsep.wasm" >nul || goto failed
copy /y "runtime-staging\package\LICENSE" "site\transformers-LICENSE.txt" >nul || goto failed
copy /y "runtime-staging\ort\package\LICENSE" "site\onnxruntime-LICENSE.txt" >nul || goto failed
copy /y "runtime-staging\ort\package\ThirdPartyNotices.txt" "site\onnxruntime-ThirdPartyNotices.txt" >nul || goto failed
echo Ready. Upload the files inside the site folder only.
start "" explorer.exe "%~dp0site"
pause
exit /b 0

:failed
echo Could not prepare the runtime. Please send a screenshot of this window.
pause
exit /b 1

