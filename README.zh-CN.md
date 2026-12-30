<div align="center">

# CodeShelf

**面向 Windows 的本地优先代码片段库** — 全局即时搜索、一键备份、安全码加锁、应用内更新。

[English](README.md) · **简体中文**

[![Latest release](https://img.shields.io/github/v/release/lenkyes/CodeShelf?display_name=tag&style=flat-square)](https://github.com/lenkyes/CodeShelf/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/lenkyes/CodeShelf/total?style=flat-square)](https://github.com/lenkyes/CodeShelf/releases)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11%20x64-0078D4?style=flat-square)](#下载与运行)
[![Built with Tauri](https://img.shields.io/badge/built%20with-Tauri%202-24C8D8?style=flat-square)](https://tauri.app)
[![License: MIT](https://img.shields.io/badge/license-MIT-green?style=flat-square)](LICENSE)

</div>

---

## 特性一览

- 🔍 **全局快速搜索** —— 在任意应用中按 `Ctrl+Shift+Z` 弹出置顶搜索框；输入后按 `Enter`，片段即在 CodeShelf 中打开。不需要账号，不联网。
- ✨ **随处新建片段** —— `Ctrl+Shift+X` 直接打开主窗口并新建片段，光标已在标题栏，可直接填写内容。
- 📋 **一键快速复制** —— `Ctrl+Shift+C` 复制当前片段的代码。
- 💾 **备份、导出与导入** —— 一键生成完整 JSON 备份；换电脑导入即可（带合并/替换预览）。
- 🔐 **安全码** —— 用安全码锁住 CodeShelf；片段库在磁盘上以安全码派生的密钥加密保存（Argon2id + AES-256-GCM）。
- 🔄 **应用内更新** —— 读取 GitHub Releases，查看更新说明，一键下载并自动替换重启。
- 🌍 **English / 简体中文** —— 一键切换界面语言；首次启动跟随系统语言。
- 🪟 **三栏工作区** —— 文件夹、标签、收藏、最近更新、未加标签；语法高亮；Markdown 备注；长行自动换行并固定行号。

## 下载与运行

1. 从 [最新 Release](https://github.com/lenkyes/CodeShelf/releases/latest) 下载 **`CodeShelf-Portable.exe`**。
2. 双击运行。CodeShelf 是绿色便携版 —— 无需安装、无需管理员权限、没有后台服务。

**环境要求：** 64 位 Windows 10 或 11，以及 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)（Windows 11 与保持更新的 Windows 10 已自带）。

> 关闭主窗口后 CodeShelf 会留在系统托盘，全局快捷键继续可用。右键托盘图标可以重新打开主窗口、新建片段、打开快速搜索或退出。

## 键盘快捷键

| 快捷键 | 位置 | 作用 |
| --- | --- | --- |
| `Ctrl+Shift+Z` | 任意位置 | 显示 / 收起 **快速搜索** 面板（面板处于焦点时再按一次即收起） |
| `Ctrl+Shift+X` | 任意位置 | 打开主窗口并新建片段，可直接输入 |
| `Ctrl+Shift+C` | 主窗口 | **快速复制** 当前显示片段的代码 |
| `Enter` | 快速搜索 | 在主窗口中打开选中的片段 |
| `Esc` | 快速搜索 | 收起面板 |
| `Ctrl+N` | 主窗口 | 新建片段 |
| `Ctrl+F` | 主窗口 | 聚焦列表搜索框 |
| `Ctrl+S` | 主窗口（编辑中） | 保存当前编辑 |

全局快捷键（`Ctrl+Shift+Z`、`Ctrl+Shift+X`）向 Windows 注册。如果被其他应用占用，CodeShelf 会每隔几秒自动重试，并在 **Settings → 键盘快捷键** 里显示每个快捷键是 *已启用* 还是 *不可用*；托盘菜单始终可作为替用入口。

### 快速搜索

快速搜索会同时匹配标题、标签、文件夹、语言、描述、代码和 Markdown 备注。结果随输入实时更新；用 `↑` / `↓` 选择、`Enter` 打开，或直接点击。面板每次激活都会自动聚焦并清空上一次的状态。

## 功能

### 片段库

- 三栏布局：库导航、片段列表、详情编辑器。
- 按 **文件夹**、**标签**、**收藏**、**最近更新**、**未加标签** 筛选。
- 在侧边栏点 **+** 新建文件夹 —— 通过应用内对话框命名；空文件夹也会保留，选中某个文件夹时新建的片段会自动归入该文件夹。
- 代码视图带语法高亮；**自动换行（Wrap）** 开关默认开启，长行不再出现横向滚动条；行号固定在左侧。
- 片段列表、侧边栏、详情区各自独立滚动 —— 片段再多也不会把窗口撑长。
- 每个片段支持 Markdown 备注、使用次数统计、收藏标记。

### 备份、导出与导入

- **立即备份** —— 把整个片段库（片段、文件夹、标签、备注、收藏）写入 `文档\CodeShelf\backups\codeshelf-backup-<时间戳>.json`。
- **已保存的备份** —— 可恢复某个备份（恢复前会自动再备份一次当前库）或删除；**打开备份文件夹** 可在资源管理器中定位。
- **导出片段库…** —— 通过系统“另存为”对话框保存到任意位置。
- **导入片段库…** —— 选择 `.json` 文件后先显示预览（片段/文件夹/标签数量、导出时间），再选择 **合并**（新增缺失项、更新较新的片段、按“标题+代码”跳过重复项）或 **替换**。
- 换电脑迁移：旧电脑 *立即备份* → 拷走文件 → 新电脑 *导入片段库…* 即可。

### 安全码

在 **Settings → 安全码** 中设置安全码。开启后：

- **每次重新启动** CodeShelf，或者关闭主窗口（收进托盘）后再打开，都会先显示锁定界面，必须输入安全码才能看到片段。
- 锁定期间 `Ctrl+Shift+Z` / `Ctrl+Shift+X` 不会泄露任何内容 —— 只会把锁定界面带到前台。
- 随时可以 **修改安全码**、**移除保护**（两者都要验证当前安全码）以及 **立即锁定**；还可设置可选的提示语，锁定界面会显示它。

防逆向 / 防绕过的设计：

| 层面 | 实现 |
| --- | --- |
| 安全码存储 | `security.json` 中只有随机盐 + **Argon2id** 摘要（19 MiB 内存、2 轮、32 字节）；比较在 Rust 原生层以常量时间完成 |
| 静态加密 | 片段库以 **AES-256-GCM** 密文保存在 `vault.json`；密钥由安全码（Argon2id、独立盐）派生，仅存在于解锁期间的进程内存。开启保护时会删除 WebView 存储里的明文 |
| 防暴力尝试 | 连续 5 次输错锁定 30 秒，之后每轮翻倍（最长 10 分钟）；计数持久化在 `lockout.json`，重启应用也无法清零 |
| 强制生效 | 锁定状态由 Rust 持有：`vault_load` / `vault_save` 直接拒绝，全局快捷键被拦回锁定界面 |

> **如实说明局限：** 这层防护面向“别人打开你的电脑、翻看文件”的场景，是本地客户端锁 —— 挡不住拥有管理员权限、会逆向打补丁或内存转储的定向攻击。**忘记安全码后数据无法恢复**（只能删除 `security.json` 与 `vault.json` 从空白库重来）。备份和导出文件仍是明文 JSON，由你选择保存位置，请妥善保管。

### 更新

**Settings → 更新 → 检查更新** 会读取 GitHub Releases 的最新版本（匿名即可，无需 GitHub 账号），显示版本与更新说明。**下载并安装** 会把 `CodeShelf-Portable.exe` 下载到临时目录、校验大小，然后替换正在运行的程序（旧文件保留为 `.old`）并重启到新版本。

### 语言

顶栏的地球图标按钮可在 **English** 与 **简体中文** 之间一键切换；**Settings → 语言** 里也有同样的开关。首次启动跟随系统语言；选择保存在本机，主窗口与快速搜索窗口实时同步，托盘菜单也会跟着切换。

## 数据存放位置

CodeShelf 的一切都保存在本机，不会上传到任何服务器。

| 内容 | 位置 |
| --- | --- |
| 片段与偏好（未开启安全码时） | `%LOCALAPPDATA%\com.codeshelf.desktop\EBWebView\Default\Local Storage\leveldb` —— WebView2 localStorage：`codeshelf.library.v1`、`codeshelf.folders.v1`、`codeshelf.language`、`codeshelf.wrap` |
| 备份（**立即备份**） | `%USERPROFILE%\Documents\CodeShelf\backups\codeshelf-backup-<时间戳>.json` |
| 导出（**导出片段库…**） | 由你在对话框中选择（默认提示 `Documents\CodeShelf\exports\`） |
| 安全码文件（开启保护后） | `%LOCALAPPDATA%\com.codeshelf.desktop\` → `security.json`、`vault.json`、`lockout.json` |
| 更新下载缓存 | `%TEMP%\codeshelf-update\` |

LevelDB 目录不建议手动修改 —— 需要带走数据请用 **导出片段库…** / **立即备份**。

## 从源码构建

**环境要求：** Node.js 20+（带 npm）、Rust stable 与 MSVC 工具链、Visual Studio Build Tools 2022（工作负载 *使用 C++ 的桌面开发*，含 Windows SDK）。

```powershell
npm ci                 # 安装前端依赖
npx tauri dev          # 以开发模式运行桌面应用
```

测试：

```powershell
node --experimental-strip-types --test tests/search.test.mjs tests/transfer.test.mjs
cargo test --manifest-path src-tauri/Cargo.toml --lib
```

构建便携版可执行文件：

```powershell
npx tauri build --no-bundle
```

产物位于 `src-tauri/target/release/codeshelf.exe` —— 发布时重命名为 `CodeShelf-Portable.exe`。

> 不要直接用 `cargo build --release` 打包：没有经过 Tauri CLI 设置的环境变量时，二进制仍会去加载开发服务器地址。

## 技术栈

- [Tauri 2](https://tauri.app)（Rust 后端）+ [React 19](https://react.dev) + TypeScript + [Vite](https://vite.dev)
- [highlight.js](https://highlightjs.org) 语法高亮，[lucide-react](https://lucide.dev) 图标
- 安全码：[Argon2id](https://github.com/RustCrypto/password-hashes) + [AES-256-GCM](https://github.com/RustCrypto/AEADs)
- Windows 集成：Win32 全局快捷键、托盘图标、WebView2

## 项目结构

```
├─ src/                       React 前端
│  ├─ App.tsx                 主窗口（片段库、编辑器、快捷键、安全码入口）
│  ├─ QuickSearchWindow.tsx   全局快速搜索面板
│  ├─ SettingsDialog.tsx      设置：语言、安全码、备份、更新
│  ├─ LockScreen.tsx          安全码锁定界面
│  ├─ i18n.tsx                English / 简体中文 文案
│  ├─ transfer.ts             导入 / 导出 / 合并逻辑
│  └─ api.ts                  类型化的 Tauri 命令封装
├─ src-tauri/
│  ├─ src/lib.rs              命令、全局快捷键、托盘、更新
│  ├─ src/security.rs         Argon2id 校验 + AES-256-GCM 加密库
│  └─ tauri.conf.json
├─ tests/                     Node 单元测试
└─ vendor/                    内附的 serde crate（便于离线构建）
```

## 参与贡献

欢迎提 Issue 和 Pull Request。提交 PR 前请先跑上面的测试，并保证新增的界面文案同时提供 `en` 与 `zh-CN`（见 `src/i18n.tsx`）。

## 许可

本项目以 [MIT License](LICENSE) 开源，© 2026 lenkyes。你可以自由使用、复制、修改、合并、发布、分发、再许可和/或销售本软件的副本，但需保留版权声明与许可声明。软件按“原样”提供，不附带任何形式的担保 —— 完整条款见 [LICENSE](LICENSE) 文件。

## 免责声明

- **不提供担保。** CodeShelf 按“原样”提供，不附带任何明示或暗示的担保。作者不对因使用或无法使用本软件而造成的任何数据丢失、利润损失或其他损害承担责任。
- **数据由你自行负责。** 所有片段、文件夹、备注和设置都保存在你的本机（见 [数据存放位置](#数据存放位置)）。软件没有云同步，也不会自动做异机备份 —— 请定期使用 **立即备份** / **导出片段库…**。如果应用数据目录被删除、磁盘损坏或系统重装，数据可能丢失。
- **安全码是本地便利性锁。** 它能挡住“打开你电脑、翻看文件”的人，但无法防御拥有管理员权限、会逆向打补丁或内存转储的攻击者。**忘记安全码后，加密的片段库无法恢复。**
- **备份与导出文件是明文。** 备份/导出的 JSON（以及开启安全码之前 WebView 中的明文存储）包含未加密的片段内容，请妥善保管。
- **应用内更新** 会下载并运行本仓库 GitHub Releases 中发布的程序；如需确认安装内容，请到 Release 页面核对。
- **第三方组件**（Tauri、React、highlight.js、Argon2id / AES-256-GCM 等）遵循各自的开源协议，详见 `package-lock.json`、`src-tauri/Cargo.lock` 与 `vendor/`。
- “Windows”“GitHub”等名称是其各自所有者的商标；本项目与它们没有从属或背书关系。

---

<div align="center">

**简体中文** · [English](README.md)

</div>
