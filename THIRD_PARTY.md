# 第三方材料与发行限制 / Distribution status

**仅限本地候选核验。源码的 GPLv3 选择不代表整包已获公开分发许可。** No public binary release is cleared. Do not redistribute the local installer, its portable payload or verification caches.

- Roxy 的自有程序、安装器代码和新绘制的图标源采用 GPL-3.0-only。MIT、ISC、BSD 和 Apache-2.0 组件一般可与 GPLv3 组合。保留许可、声明、归属、修改告知和适用专利条款。源码不含第三方可执行代码、模型权重或原有品牌图。
- Electron 41.5.0 附 MIT 与 Chromium notices。根目录 ffmpeg.dll、DirectX、ANGLE、SwiftShader 的具体构建、许可及源码要求独立核查。不能套用其他目录的同名库许可。https://github.com/electron/electron/releases/tag/v41.5.0
- FFmpeg/FFprobe 独立子进程是 Gyan 9.1 静态构建，GPLv3+。https://github.com/FFmpeg/FFmpeg/tree/74e4393595cf2b5857f0da925c4e0dd74ea306e5 。需按 GPLv3 第 1、4、5、6、10 节提供全部对应源码、依赖、补丁、配置及控制脚本。不能只给 FFmpeg 主仓库。https://ffmpeg.org/legal.html
- sharp 0.34.3 和 sharp-libvips 1.2.0 附 libvips 8.17.1。遵守 Apache、LGPLv3 及内部库的独立条件。提供精确可重建源包、安装说明和修改调试权，允许替换或重链接。不能因外部存在 DLL 就认定内部静态库已满足条件。Cairo 文件的 MPL 适用版本及获取方式需闭环。https://github.com/libvips/build-win64-mxe/tree/v8.17.1
- ONNX Runtime 1.22.0 的 MIT 与 ThirdPartyNotices 不覆盖 DirectML。Microsoft.AI.DirectML 1.15.4 和 Microsoft.Direct3D.DXC 1.8.2502.8 的独立条款须逐文件复核。DirectML 仅按其适用的 Windows / Xbox 应用范围，DXC 涉及分发清单、实质功能、保护条款及赔偿义务。禁止将其强加给 GPL 代码。非系统组件与 GPL 程序同进程链接的兼容性未解决，不能仅靠随包附条款放行。https://www.nuget.org/packages/Microsoft.AI.DirectML/1.15.4/License 和 https://www.nuget.org/packages/Microsoft.Direct3D.DXC/1.8.2502.8
- Google SigLIP 2 Base Patch16 224 以及 ONNX Community 转换文件按 Apache-2.0 处理。8 个核实文件保持上游原样。https://huggingface.co/onnx-community/siglip2-base-patch16-224-ONNX/tree/dedd1e35000301332db9d8d769b3c0f9d5af72ad 。保留 LICENSE、适用 NOTICE、归属及改动说明，不暗示背书。
- Lucide 0.468.0 的 ISC 和 Feather MIT 同时保留。使用 Civitai 或镜像的服务及内容权利独立，软件许可不授予用户素材、模型或第三方图片的权利。参阅 docs/npm.md、docs/native.md 以及本地组件记录。

This software is based in part on the work of the Independent JPEG Group.

Portions of this software are copyright © 2006–2024 The FreeType Project (www.freetype.org). All rights reserved.

The image stack uses sharp, Copyright 2013 Lovell Fuller and others, and libvips. The Windows distribution selects LGPLv3 where indicated in its third-party notices. Keep original copyright, patent and license texts. External source materials are incomplete. The Git source tree does not constitute the complete corresponding source for a binary bundle.
