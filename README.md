# CodeShelf

CodeShelf 是一个面向 Windows 的代码片段库，采用 Tauri 2、React、TypeScript、Vite 和 Rust 构建。

## 使用全局快速搜索

1. 从 [GitHub Release](https://github.com/lenkyes/CodeShelf/releases/latest) 下载 `CodeShelf-Portable.exe`。在装有 Microsoft Edge WebView2 Runtime 的 64 位 Windows 上，双击即可运行，无需安装 CodeShelf。
2. 在任意普通桌面应用里按 **Ctrl+Shift+Z**。搜索框会置顶弹出，打开后可以直接输入。
3. 输入关键词时，输入框下方会实时显示匹配的片段。可以搜索标题、标签、文件夹、语言、描述、代码和备注。
4. 点击结果，或用 **↑ / ↓** 选择后按 **Enter**。搜索框会收起，CodeShelf 主窗口会打开对应片段的详情。按 **Esc** 可以收起搜索框。

关闭主窗口会把应用留在 Windows 托盘，快捷键仍然可用。右键托盘里的 CodeShelf 图标，可以打开主窗口、打开 **Quick Search**，或选 **Quit CodeShelf** 完全退出。完全退出或重启电脑后，需要再次启动应用才能使用快捷键。

如果 Windows 无法注册 **Ctrl+Shift+Z**，主窗口的 **Quick Search** 按钮会显示 **Hotkey unavailable**。仍可从主窗口或托盘打开搜索。

## 片段库功能

- 三栏界面，包含库导航、片段列表和详情编辑器
- 按文件夹、标签、收藏、最近更新和未加标签筛选
- 本地保存片段，支持 JSON 导入和导出
- 编辑代码和 Markdown 备注，支持常见代码语言的语法高亮
- **Ctrl+N** 新建片段，**Ctrl+F** 搜索主窗口的列表，**Ctrl+S** 保存当前编辑

片段数据由 WebView2 的本机存储管理。迁移到另一台电脑时，在原电脑导出 JSON，再在新电脑导入。

## 开发与构建

安装前端依赖后，可以启动桌面开发版或运行搜索测试。

```powershell
npm ci
npx tauri dev
node --experimental-strip-types --test tests/search.test.mjs
```

构建可直接运行的 Windows exe。

```powershell
npx tauri build --no-bundle
```

生成文件位于 `src-tauri/target/release/codeshelf.exe`。如需尝试生成 MSI，可运行 `npx tauri build`，打包需要 WiX 工具链。
