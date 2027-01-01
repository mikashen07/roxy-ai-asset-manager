# Windows x64 · roxy-ai-asset-manager 2.1.9

## 校验源码 / Check the source

Python 3.11+、Node.js 24。在新解压的源码根目录运行，输出目录放在源码树外。不要把个人安装当成运行时输入。

    python scripts/check.py

该命令验证文本白名单和敏感模式，运行 JS 语法检查和 node --test tests/offline.test.cjs。自动检查不覆盖代码权属和版本控制历史。

## 离线组装 / Offline assembly

    python scripts/build.py --runtime ../external --out ../output --installer

需要独立的 347 项外部文件集，路径和 SHA-256 见 runtime.lock.json。候选取自本机已验证的 2.1.9 干净运行时白名单，去掉三张原品牌图及旧说明，换入微软官方三份 DLL，补入第三方通知与材料。原路径中 Roxy图书馆.exe 是重写资源前的本机构建输入，不能公开分发。脚本用 sharp 执行矢量绘图生成新图，重建全部图标资源、检查旧图标不再存在、更新 PE 版本并保留第三方声明。禁止指向真实运行中的应用。输出必须为新目录。

Use a new output directory and the exact external files listed in the lock. A clean checkout runs source tests independently. The full build still requires external inputs that are not cleared for publication. The current Windows helper is pinned by hash. For an independent rebuild, also reproduce its Windows SDK toolchain. This is a local assembly recipe, not a complete public bootstrap.

安装器采用 Windows 自带 .NET Framework 4.8、Framework64 csc.exe、WinForms 与 Windows Script Host。安装版独立使用当前用户的 Programs 目录、配置、注册标识及快捷方式。用户不需要安装 Node、Python 或编译器。离线安装候选仅限本地测试。请预留 5 GiB 以上空间。

ZIP 排序并固定成员时间，组装后校验 CRC 和 SHA-256。编译器的 PE 时间戳和标识会影响安装器字节。解压后的程序树为复核对象。

Keep the installer, external files, test libraries and private records outside the source repository. Before any binary distribution, supply all required corresponding sources and notices and resolve the component-specific issues in THIRD_PARTY.md.
