# CodeShelf

CodeShelf 是一个面向 Windows 的本地代码片段库，采用 Tauri 2、React、TypeScript、Vite 和 Rust 构建。数据保存在本机的 WebView2 存储中，不上传任何内容。

## 全局快捷键

| 快捷键 | 作用 |
| --- | --- |
| **Ctrl+Shift+Z** | 在任意应用里置顶弹出 **Quick Search**；再按一次收起，**Esc** 也可以收起 |
| **Ctrl+Shift+X** | 直接打开 CodeShelf 主窗口，并新建一个片段草稿，光标已经落在标题栏，可以直接填写内容 |
| **Enter** | 在 Quick Search 中打开选中的片段 |
| **Ctrl+Shift+C** | 在主窗口里一键复制当前片段（右侧详情）的代码；弹窗/编辑状态下不触发 |

关闭主窗口会把应用留在 Windows 托盘，快捷键仍然可用。右键托盘图标可以打开主窗口、新建片段、打开 Quick Search 或完全退出。

### 关于快捷键偶尔无响应

0.1.1 修复了 Ctrl+Shift+Z 偶尔"按了没反应"的问题：

- 弹出窗口时主动抢回前台焦点（Windows 前台锁会让后台进程的置顶窗口无法获得键盘输入）。
- 若快捷键被其他程序临时占用导致注册失败，会每 5 秒自动重试，并且可以在不重启应用的情况下恢复；主窗口和设置页会显示每个快捷键当前是否 **Active / Unavailable**。
- Quick Search 每次被激活（窗口重新获得焦点）都会重置搜索框并聚焦输入框，即使弹窗事件在 WebView 尚未就绪时丢失也不会留下旧状态。
- 主窗口/Quick Search 启动完成后会与 Rust 端握手（`window_ready`）；启动瞬间按下的快捷键会被记录下来，待界面就绪后再执行，不会丢失，也不会重复创建片段。

## 片段库功能

- 三栏界面：库导航、片段列表、详情编辑器
- **界面语言切换**：顶栏的地球/语言图标可在 **简体中文 / English** 之间一键切换；顶栏齿轮 → **Settings → Language** 里也有同样的开关。首次启动默认跟随系统语言（中文系统显示简体中文，其他显示英文），选择会保存到本机并在主窗口与快速搜索窗口之间同步，托盘菜单也会一起切换
- 按文件夹、标签、收藏、最近更新和未加标签筛选
- **新建文件夹**：侧边栏 LIBRARY 右侧的 + 会打开应用内对话框创建文件夹（WebView2 不支持 `window.prompt`），文件夹保存到本机；选中某个文件夹时新建的片段会自动归入该文件夹，编辑片段时也可以在文件夹下拉里把已有片段移过去
- 编辑代码和 Markdown 备注，支持常见代码语言的语法高亮
- **Ctrl+N** 新建片段，**Ctrl+F** 搜索列表，**Ctrl+S** 保存当前编辑，**Ctrl+Shift+C** 快速复制当前片段代码
- 代码查看区默认开启 **Wrap（自动换行）**，长行不会再出现难看的横向滚动条；需要横向滚动时点击编辑器右上角的 **Wrap** 开关即可切换，行号栏会固定在左侧。滚动条统一改为细圆角样式

## 导入、导出与备份

右下角（以及顶栏齿轮里的 **Settings**）提供完整的迁移能力：

- **Back up now（一键备份）**：把当前整个片段库（含文件夹、标签、备注）写成一份 JSON，保存在 `文档\CodeShelf\backups\codeshelf-backup-<时间戳>.json`。备份列表里可以 **Restore** 恢复（恢复前会自动再备份一次当前库）或删除，**Open backup folder** 可以直接定位到该目录。
- **Export library…**：通过系统"另存为"对话框导出到任意位置。
- **Import library…**：选择 `.json`（新版导出、历史版本导出或旧版裸数组都支持），会先显示预览（片段数、文件夹数、标签数、导出时间），再让你选择：
  - **Merge**：新增缺失的片段；同一 id 且更新时间更新的片段会被更新；重复内容（标题+代码相同）会自动跳过；
  - **Replace**：用文件内容整体替换当前库。
- 换电脑迁移：在旧电脑点 **Back up now** 或 **Export library…**，把 JSON 文件拷到新电脑，在新电脑点 **Import library…** 选择该文件即可。

## 安全码（应用锁）

在 **Settings → Security code（安全码）** 可以设置一个安全码。设置之后：

- **每次重新启动 CodeShelf**，或者**关闭主窗口（收进托盘）**后再打开，都会先显示锁定界面，必须输入安全码才能看到片段。
- 锁定期间 **Ctrl+Shift+Z / Ctrl+Shift+X** 不会弹出搜索框或新建片段，只会把锁定界面带到前台；快速搜索窗口只有在解锁后才能使用。
- 设置页里可以 **修改安全码**、**移除保护**（两者都要验证当前安全码）以及 **立即锁定**。

**防逆向/防绕过的设计**

- 安全码本身从不保存：`security.json` 里只有随机盐和 **Argon2id**（19 MiB 内存、2 轮、32 字节）摘要，比较在 Rust 原生层用常量时间算法完成，前端只负责显示输入界面。
- 片段库在磁盘上以 **AES-256-GCM** 密文保存（`vault.json`），加密密钥由安全码经 Argon2id + 独立盐派生，只存在于解锁期间的进程内存里；解锁前 `vault_load` / `vault_save` 在 Rust 端直接拒绝。即使直接拷贝或删除这些文件也拿不到片段（删除只会得到一个空库）。
- 连续 5 次输错锁定 30 秒，之后每轮翻倍（最长 10 分钟）；失败计数写入 `lockout.json`，重启应用也无法清零。
- 相关文件位置：`%LOCALAPPDATA%\com.codeshelf.desktop\` 下的 `security.json`、`vault.json`、`lockout.json`。启用安全码时，WebView 本地存储里的明文片段会被删除。

**注意**：这是本机客户端防护，适合"别人打开你的电脑也看不到片段"；无法防御拥有管理员权限、会逆向补丁或内存转储的定向攻击。**忘记安全码后数据无法恢复**（加密密钥无法重建），只能删除 `security.json` 与 `vault.json` 后从空白库重新开始——请把安全码记牢。启用保护后，**备份/导出文件仍是明文 JSON**（由你自己选择保存位置），请妥善保管。

## 应用内更新

顶栏齿轮 → **Settings → Updates → Check for updates** 会读取 GitHub Releases 的最新版本：

- 有新版时显示版本说明，点击 **Download & install** 下载 `CodeShelf-Portable.exe`，随后自动退出、替换当前 exe 并重启到新版本（旧文件保留为 `.old`）。
- 0.1.0 的用户升级到 0.1.1 后即可使用此功能；之后每次发布新版本都会在应用内收到提示。
- 更新接口匿名访问 GitHub API。**如果仓库是私有的**，在 **Settings → Updates → GitHub access token（可选）** 中填入一个能读取该仓库的令牌（Fine-grained token，给 Contents 设 Read-only 即可）并点 **Save token**，之后检查更新、下载更新都会自动带上它；令牌只保存在本机（WebView 本地存储），可在同一位置点 **Clear token** 清除。也可以用环境变量 `CODESHELF_GITHUB_TOKEN` 作为兜底。

## 开发与构建

安装前端依赖后，可以启动桌面开发版或运行测试。

```powershell
npm ci
npx tauri dev
node --experimental-strip-types --test tests/search.test.mjs tests/transfer.test.mjs
```

构建可直接运行的 Windows exe（需要在 PATH 中有 Rust、MSVC 生成工具以及 npm）：

```powershell
npx tauri build --no-bundle
```

生成文件位于 `src-tauri/target/release/codeshelf.exe`，发布时重命名为 `CodeShelf-Portable.exe` 并上传到 GitHub Releases。如需尝试生成 MSI，可运行 `npx tauri build`，打包需要 WiX 工具链。

> 不要直接用 `cargo build --release` 生成发布包：没有经过 Tauri CLI 设置的环境变量时，二进制仍会去加载开发服务器地址。
