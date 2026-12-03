# 数据来源与授权说明

- **主站底稿**：用户上传的 `korean_study_v5_2.html`、`KoreanStudy51.html`、`KoreanStudy52.html`。
- **延世词汇**：主站原始文件说明其六册韩中词汇数据来自 Open Yonsei Korean Vocabulary contributors，原始 4,445 条记录，另有本地补充条目；原始项目标注 CC BY-SA 3.0。保留原页面内的署名与许可说明。
- **TOPIK 六册课程页**：用户上传的 `yonsei-korean-topik-main.zip`。压缩包 README 仅写明“延世韩语 1-6 册 TOPIK 学习工具（中韩双语题干）”，未附明确许可证。仅作为用户提供的私有学习资料随本项目保留；再次公开分发前应确认原作者许可。
- **TOPIK/NIKL 合并词表**：用户上传的 `combined_korean_vocabulary_list-master.zip`，使用其中 `results.tsv`（7,497 行数据）。项目 README 说明其为 NIKL 与 TOPIK 公开词表的合并整理；代码仓库为 MIT，但原始词表权利仍归各自来源机构，使用者应遵守来源网站/数据集的条款。该词表不是官方完整试卷。
- **第二个新增学习项目**：用户上传的 `korean-study-web-main.zip`。项目代码采用 MIT License（保留原 LICENSE 与版权声明）。从其 `src/data/words.ts` 提取 3,162 条词汇记录（来源注释指向用户提供的 TOPIK 1–6 PDF 与核心词 PDF），从 `phrases.ts` 提取 22 条生活会话短句，从 `hangulSounds.ts` 提取 40 个字母发音提示。词汇中文释义与分级保留原数据，未经逐条人工校对；完整源码保存在 `references/korean-study-web-main/`。
- **TingJu**：用户上传的 `TingJu-main.zip`。其 README 标注 AGPL 项目许可，并说明其 Edge TTS 语音生成；原始项目完整放在 `references/TingJu-main/`，本 V6 不复制其 Edge TTS 合成逻辑作为离线引擎。
- **Supertonic 3**：官方模型卡说明支持 31 种语言（含韩语），约 99M 参数，可在本机 CPU/ONNX 运行；模型权重采用 OpenRAIL-M，示例代码 MIT。V6 仅提供下载脚本，不随包重新分发权重。
- **sherpa-onnx**：官方模型文档提供 Supertonic 3 Korean 推理示例，列出 int8 模型文件、10 个 speaker ID、CPU provider 与 `lang: ko` 参数。

请在分发时分别保留各数据集、项目代码和模型的原始许可证，不要把“开源代码许可”误当成“所有训练数据和模型权重都可无限制再分发”。


## V6.2 浏览器离线语音
- Transformers.js 3.8.1：`https://huggingface.co/docs/transformers.js/`（浏览器端推理与 Cache API）。
- Supertonic 3 Transformers.js 兼容模型：`https://huggingface.co/open-world-group/Supertonic-3-ONNX`；固定 revision `0642207fc25f1a390cde0d7a4536de477d372b4a`。模型卡建议 WASM 使用 `text_encoder: fp32`, `latent_denoiser: q8`, `voice_decoder: fp32`。
- 模型许可：OpenRAIL-M。模型权重首次由浏览器下载，不随本项目重复分发。
