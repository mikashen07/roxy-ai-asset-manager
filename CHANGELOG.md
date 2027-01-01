# roxy-ai-asset-manager · 2.1.9 · Windows x64

- 仅处理新增的图标占位符，减少浏览时的重复工作。
- 小型缩略图的完整 GET 请求可直接读取。范围请求和大文件继续使用流。
- 退出编辑器时移除事件处理器，终止调色线程，释放画布与视频资源。

同机三轮测试中，1,213 张自制图片的网格浏览阶段私有工作集由约 421 降至 380 MiB。全程峰值约 487 和 485 MiB，空闲回落没有稳定改善。测试窗口 1280 × 720，100% 缩放。数据只代表该工作负载。

The 2.1.9 application reduces repeated icon work, avoids stream setup for small full thumbnail reads and releases editor resources on exit. Whole-run peak and idle memory did not improve consistently. The optional offline installer is a separate packaging deliverable. No changes to matching policy or export quality were intended.

## 本地源码候选 / Local source edition

自有代码采用 GPL-3.0-only。使用原创书页星形图标、独立安装标识、微软签名的官方运行库和整理后的声明。保留原软件名和 2.1.9 功能。暂不对外分发安装器。

Original artwork, separate installer identity, Microsoft-signed runtime files and revised notices. Public binary distribution remains on hold.
