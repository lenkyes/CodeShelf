import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { isDesktop } from "./desktop";

export type Language = "en" | "zh-CN";
export const LANGUAGE_KEY = "codeshelf.language";

const en = {
  "brand.library": "PERSONAL LIBRARY",
  "top.saved": "Saved on this device",
  "top.quickSearch": "Quick Search",
  "top.quickSearchTitle": "Open Quick Search (Ctrl+Shift+Z)",
  "top.quickSearchTitleOff": "Windows could not register Ctrl+Shift+Z. Click here to open Quick Search.",
  "top.hotkeyUnavailable": "Hotkey unavailable",
  "top.settingsTitle": "Settings, backup & updates",
  "top.profile": "Local profile",
  "top.resumeEdit": "Resume edit",
  "top.quickSearchFailed": "Quick Search could not open",
  "top.languageTitle": "Switch language",

  "sidebar.library": "LIBRARY",
  "sidebar.addFolder": "Add folder",
  "sidebar.newFolderPrompt": "New folder name",
  "sidebar.folderReady": "Folder “{name}” is ready",
  "sidebar.all": "All Snippets",
  "sidebar.favorites": "Favorites",
  "sidebar.recent": "Recently Updated",
  "sidebar.untagged": "Untagged",
  "sidebar.folders": "FOLDERS",
  "sidebar.tags": "TAGS",
  "sidebar.browseTags": "Browse tags",
  "sidebar.privateTitle": "Private by default",
  "sidebar.privateBody": "Your library stays on this device.",
  "sidebar.backupNow": "Back up now",
  "sidebar.import": "Import library",
  "sidebar.export": "Export library",
  "sidebar.version": "Local library · v{version}",

  "list.eyebrow": "YOUR COLLECTION",
  "list.newSnippet": "New snippet",
  "list.searchPlaceholder": "Search snippets...",
  "list.sortRecent": "Recent",
  "list.countOne": "{count} snippet",
  "list.countMany": "{count} snippets",
  "list.noDescription": "No description added",
  "list.emptyTitle": "No snippets found",
  "list.emptyHint": "Try another search or create a new snippet.",
  "list.createSnippet": "Create snippet",
  "list.footer": "Stay organized, stay in flow",
  "list.helpTitle": "Keyboard shortcuts",

  "detail.editing": "EDITING",
  "detail.newSnippet": "NEW SNIPPET",
  "detail.favorite": "Favorite",
  "detail.edit": "Edit",
  "detail.copyCode": "Copy code",
  "detail.delete": "Delete snippet",
  "detail.deleteConfirm": "Delete “{title}”?",
  "detail.deleted": "Snippet deleted",
  "detail.cancel": "Cancel",
  "detail.save": "Save",
  "detail.saved": "Snippet saved",
  "detail.titlePlaceholder": "Snippet title",
  "detail.descPlaceholder": "Add a short description...",
  "detail.descEmpty": "Add a description to make this snippet easier to find.",
  "detail.languagePlaceholder": "language",
  "detail.tagsPlaceholder": "tag, another tag",
  "detail.addTag": "Add tag",
  "detail.code": "Code",
  "detail.notes": "Notes",
  "detail.markdown": "Markdown",
  "detail.wrap": "Wrap",
  "detail.wrapOn": "Long lines wrap. Click to turn wrapping off.",
  "detail.wrapOff": "Long lines scroll sideways. Click to turn wrapping on.",
  "detail.copy": "Copy",
  "detail.moreActions": "More actions",
  "detail.usedTimes": "Used {count} times",
  "detail.codePlaceholder": "Write or paste your code here...",
  "detail.notesPlaceholder": "Write Markdown notes for this snippet...",
  "detail.notesEmpty": "No notes yet. Select Edit to add notes.",
  "detail.lines": "{count} lines",
  "detail.characters": "{count} characters",
  "detail.markdownNotes": "Markdown notes",
  "detail.lastEdited": "Last edited {when}",
  "detail.quickCopy": "Quick copy",
  "detail.allSaved": "All changes saved",
  "detail.localLibrary": "LOCAL LIBRARY",
  "detail.items": "{count} ITEMS",

  "welcome.eyebrow": "YOUR PERSONAL SNIPPET LIBRARY",
  "welcome.title1": "Make room for",
  "welcome.title2": "good ideas.",
  "welcome.body": "Choose a snippet from your collection, or add a new one to get started.",
  "welcome.cta": "Create your first snippet",
  "welcome.hintToCreate": "to create a snippet",

  "toast.copied": "Code copied to clipboard",
  "toast.clipboardUnavailable": "Clipboard access was unavailable",
  "toast.notesCopied": "Notes copied",
  "toast.usedTimes": "Used {count} times",

  "date.today": "Today",
  "date.yesterday": "Yesterday",
  "date.daysAgo": "{count} days ago",

  "qs.title": "Quick Search",
  "qs.closeTitle": "Close (Esc)",
  "qs.label": "CodeShelf Quick Search",
  "qs.inputLabel": "Search snippets",
  "qs.placeholder": "Search snippets, code, tags…",
  "qs.recent": "Recently updated",
  "qs.results": "Search results",
  "qs.countOne": "{count} result",
  "qs.countMany": "{count} results",
  "qs.countLimited": "{shown} of {total} results",
  "qs.favorite": "Favorite",
  "qs.noDescription": "No description",
  "qs.noMatch": "No matching snippets",
  "qs.noSnippets": "No snippets yet",
  "qs.noMatchHint": "Try a title, tag, language, or part of the code.",
  "qs.noSnippetsHint": "Add a snippet in CodeShelf to find it here.",
  "qs.navigate": "Navigate",
  "qs.openIn": "Open in CodeShelf",
  "qs.closeHint": "Close",
  "qs.newSnippetHint": "New snippet",
  "qs.errorOpen": "Could not open this snippet. Please try again.",
  "qs.errorClose": "Could not close Quick Search.",

  "settings.title": "Settings",
  "settings.subtitle": "CodeShelf v{version} · local library",
  "settings.close": "Close settings",
  "settings.language": "Language",
  "settings.languageNote": "The interface language. Quick Search follows the same choice.",
  "settings.shortcuts": "Keyboard shortcuts",
  "settings.hotkeyNote": "Windows could not register one of the global shortcuts — usually another app already uses it. CodeShelf keeps retrying every few seconds, and you can still use the tray menu.",
  "settings.data": "Backup & transfer",
  "settings.backupBusy": "Backing up…",
  "settings.backupNow": "Back up now",
  "settings.export": "Export library…",
  "settings.import": "Import library…",
  "settings.openBackupFolder": "Open backup folder",
  "settings.dataNote": "A backup is a complete JSON copy of your snippets, folders, tags and notes. To move to another computer, copy the backup file there and use Import library….",
  "settings.savedBackups": "Saved backups",
  "settings.noBackups": "No backups yet. “Back up now” saves your whole library in one click.",
  "settings.restore": "Restore",
  "settings.deleteBackup": "Delete {name}",
  "settings.updates": "Updates",
  "settings.installedBuild": "Installed build",
  "settings.updateAvailable": "v{version} is available",
  "settings.checkUpdates": "Check for updates",
  "settings.checking": "Checking…",
  "settings.latest": "You are on the latest version (v{version}).",
  "settings.whatsNew": "What's new in v{version}",
  "settings.noNotes": "No release notes were provided.",
  "settings.downloadInstall": "Download & install v{version}",
  "settings.viewRelease": "View release",
  "settings.updateNote": "CodeShelf downloads {name}, replaces its own executable and restarts automatically.",
  "settings.defaultAsset": "the new build",
  "settings.downloading": "Downloading update…",
  "settings.applying": "Installing and restarting…",
  "settings.about": "About this build",
  "settings.exe": "Executable: {path}",
  "settings.aboutNote": "Your snippets are stored locally on this device. Nothing is uploaded; backups and exports are written where you choose.",
  "settings.footer": "Ctrl+Shift+Z quick search · Ctrl+Shift+X new snippet",
  "settings.done": "Done",
  "settings.unknownTime": "unknown time",
  "settings.tokenLabel": "GitHub access token (optional)",
  "settings.tokenPlaceholder": "ghp_… or github_pat_…",
  "settings.tokenSave": "Save token",
  "settings.tokenClear": "Clear token",
  "settings.tokenSaved": "Token saved on this device",
  "settings.tokenNote": "Only needed when the repository is private. Use a token that can read this repository's releases (fine-grained token with Contents: Read-only). It is stored locally on this device.",
  "update.err.notFound": "No release was found for this repository (404). If the repository is private, add a GitHub access token below and try again.",
  "update.err.unauthorized": "GitHub rejected the access token (401/403). Check that it is valid and can read this repository.",
  "update.err.downloadFailed": "The update download did not complete. Check the access token and your connection, then try again.",
  "update.err.unreachable": "The update server could not be reached. Check your network connection.",

  "shortcut.quickSearch": "Open Quick Search from any app",
  "shortcut.newSnippet": "Open CodeShelf with a new snippet ready to type",
  "shortcut.newInApp": "New snippet in the main window",
  "shortcut.save": "Save the snippet you are editing",
  "shortcut.searchList": "Search the snippet list",
  "shortcut.inApp": "In app",
  "shortcut.active": "Active",
  "shortcut.unavailable": "Unavailable",
  "shortcut.checking": "Checking…",

  "import.title": "Import library",
  "import.close": "Close",
  "import.countSnippetsOne": "{count} snippet",
  "import.countSnippetsMany": "{count} snippets",
  "import.countFoldersOne": "{count} folder",
  "import.countFoldersMany": "{count} folders",
  "import.countTagsOne": "{count} tag",
  "import.countTagsMany": "{count} tags",
  "import.meta": "Format {format} · version {version}",
  "import.madeWith": "made with CodeShelf {version}",
  "import.exportedAt": "exported {when}",
  "import.skipped": "Skipped {count} row(s) that were not snippet-shaped.",
  "import.merge": "Merge into my library",
  "import.mergeHint": "Adds new snippets, updates ones that changed here, and keeps everything else.",
  "import.replace": "Replace my library",
  "import.replaceHint": "Drops the current snippets and uses exactly this file. You can back up first.",
  "import.cancel": "Cancel",

  "transfer.err.invalidJson": "That file is not valid JSON.",
  "transfer.err.notLibrary": "That file does not contain a CodeShelf snippet library.",
  "transfer.err.empty": "No importable snippets were found in that file.",
  "transfer.err.read": "The file could not be read.",
  "transfer.exported": "Exported {count} snippets",
  "transfer.exportedTo": "Exported {count} snippets to {name}",
  "transfer.exportFailed": "Export failed: {error}",
  "transfer.importFailed": "Import failed: {error}",
  "transfer.backupSaved": "Backup saved · {name}",
  "transfer.backupDesktopOnly": "Backup is available in the desktop app",
  "transfer.backupFailed": "Backup failed: {error}",
  "transfer.restoreConfirm": "Restore “{name}”?\n\nYour current library is backed up first, then replaced with the contents of this backup.",
  "transfer.restoreFailed": "Restore failed: {error}",
  "transfer.deleteConfirm": "Delete the backup “{name}”?",
  "transfer.backupDeleted": "Backup deleted",
  "transfer.deleteFailed": "Could not delete backup: {error}",
  "transfer.importedCount": "Imported {count} new snippet(s)",
  "transfer.updatedCount": "updated {count}",
  "transfer.skippedCount": "skipped {count} duplicate(s)",
  "transfer.replacedCount": "Library replaced with {count} snippet(s)",
} as const;

export type MessageKey = keyof typeof en;

const zh: Record<MessageKey, string> = {
  "brand.library": "个人片段库",
  "top.saved": "已保存在本机",
  "top.quickSearch": "快速搜索",
  "top.quickSearchTitle": "打开快速搜索 (Ctrl+Shift+Z)",
  "top.quickSearchTitleOff": "Windows 未能注册 Ctrl+Shift+Z，点击这里仍可打开快速搜索。",
  "top.hotkeyUnavailable": "快捷键不可用",
  "top.settingsTitle": "设置、备份与更新",
  "top.profile": "本地账户",
  "top.resumeEdit": "继续编辑",
  "top.quickSearchFailed": "无法打开快速搜索",
  "top.languageTitle": "切换语言",

  "sidebar.library": "片段库",
  "sidebar.addFolder": "新建文件夹",
  "sidebar.newFolderPrompt": "输入新文件夹名称",
  "sidebar.folderReady": "文件夹“{name}”已就绪",
  "sidebar.all": "全部片段",
  "sidebar.favorites": "收藏",
  "sidebar.recent": "最近更新",
  "sidebar.untagged": "未加标签",
  "sidebar.folders": "文件夹",
  "sidebar.tags": "标签",
  "sidebar.browseTags": "浏览标签",
  "sidebar.privateTitle": "默认私密",
  "sidebar.privateBody": "片段库仅保存在本机。",
  "sidebar.backupNow": "立即备份",
  "sidebar.import": "导入片段库",
  "sidebar.export": "导出片段库",
  "sidebar.version": "本地片段库 · v{version}",

  "list.eyebrow": "我的片段",
  "list.newSnippet": "新建片段",
  "list.searchPlaceholder": "搜索片段…",
  "list.sortRecent": "最近更新",
  "list.countOne": "{count} 个片段",
  "list.countMany": "{count} 个片段",
  "list.noDescription": "暂无描述",
  "list.emptyTitle": "没有找到片段",
  "list.emptyHint": "换个关键词，或者新建一个片段。",
  "list.createSnippet": "创建片段",
  "list.footer": "井井有条，灵感不断",
  "list.helpTitle": "键盘快捷键",

  "detail.editing": "编辑中",
  "detail.newSnippet": "新片段",
  "detail.favorite": "收藏",
  "detail.edit": "编辑",
  "detail.copyCode": "复制代码",
  "detail.delete": "删除片段",
  "detail.deleteConfirm": "确定删除“{title}”？",
  "detail.deleted": "片段已删除",
  "detail.cancel": "取消",
  "detail.save": "保存",
  "detail.saved": "片段已保存",
  "detail.titlePlaceholder": "片段标题",
  "detail.descPlaceholder": "添加简短描述…",
  "detail.descEmpty": "添加描述，方便之后快速找到它。",
  "detail.languagePlaceholder": "编程语言",
  "detail.tagsPlaceholder": "标签，多个用逗号分隔",
  "detail.addTag": "添加标签",
  "detail.code": "代码",
  "detail.notes": "备注",
  "detail.markdown": "Markdown",
  "detail.wrap": "自动换行",
  "detail.wrapOn": "长行已自动换行，点击可关闭。",
  "detail.wrapOff": "长行横向滚动，点击可开启自动换行。",
  "detail.copy": "复制",
  "detail.moreActions": "更多操作",
  "detail.usedTimes": "已使用 {count} 次",
  "detail.codePlaceholder": "在这里编写或粘贴代码…",
  "detail.notesPlaceholder": "用 Markdown 写下这个片段的备注…",
  "detail.notesEmpty": "还没有备注，点击“编辑”即可添加。",
  "detail.lines": "{count} 行",
  "detail.characters": "{count} 个字符",
  "detail.markdownNotes": "Markdown 备注",
  "detail.lastEdited": "最近编辑：{when}",
  "detail.quickCopy": "快速复制",
  "detail.allSaved": "所有更改已保存",
  "detail.localLibrary": "本地片段库",
  "detail.items": "{count} 个片段",

  "welcome.eyebrow": "你的个人片段库",
  "welcome.title1": "给好点子",
  "welcome.title2": "留个位置。",
  "welcome.body": "从左侧选择一个片段，或者新建一个开始记录。",
  "welcome.cta": "创建第一个片段",
  "welcome.hintToCreate": "新建片段",

  "toast.copied": "代码已复制到剪贴板",
  "toast.clipboardUnavailable": "无法访问剪贴板",
  "toast.notesCopied": "备注已复制",
  "toast.usedTimes": "已使用 {count} 次",

  "date.today": "今天",
  "date.yesterday": "昨天",
  "date.daysAgo": "{count} 天前",

  "qs.title": "快速搜索",
  "qs.closeTitle": "关闭 (Esc)",
  "qs.label": "CodeShelf 快速搜索",
  "qs.inputLabel": "搜索片段",
  "qs.placeholder": "搜索标题、代码、标签…",
  "qs.recent": "最近更新",
  "qs.results": "搜索结果",
  "qs.countOne": "{count} 个结果",
  "qs.countMany": "{count} 个结果",
  "qs.countLimited": "显示 {shown} / {total} 个结果",
  "qs.favorite": "已收藏",
  "qs.noDescription": "暂无描述",
  "qs.noMatch": "没有匹配的片段",
  "qs.noSnippets": "还没有片段",
  "qs.noMatchHint": "试试标题、标签、语言或代码中的关键词。",
  "qs.noSnippetsHint": "在 CodeShelf 中添加片段后即可在这里搜索。",
  "qs.navigate": "选择",
  "qs.openIn": "在 CodeShelf 中打开",
  "qs.closeHint": "关闭",
  "qs.newSnippetHint": "新建片段",
  "qs.errorOpen": "无法打开该片段，请重试。",
  "qs.errorClose": "无法关闭快速搜索。",

  "settings.title": "设置",
  "settings.subtitle": "CodeShelf v{version} · 本地片段库",
  "settings.close": "关闭设置",
  "settings.language": "语言",
  "settings.languageNote": "界面显示语言，快速搜索窗口会同步切换。",
  "settings.shortcuts": "键盘快捷键",
  "settings.hotkeyNote": "Windows 未能注册其中一个全局快捷键，通常是已被其他应用占用。CodeShelf 会每隔几秒自动重试，你仍可通过托盘菜单使用。",
  "settings.data": "备份与迁移",
  "settings.backupBusy": "正在备份…",
  "settings.backupNow": "立即备份",
  "settings.export": "导出片段库…",
  "settings.import": "导入片段库…",
  "settings.openBackupFolder": "打开备份文件夹",
  "settings.dataNote": "备份是完整包含片段、文件夹、标签和备注的 JSON 文件。换电脑时，把备份文件拷到新电脑，再点“导入片段库…”即可。",
  "settings.savedBackups": "已保存的备份",
  "settings.noBackups": "还没有备份。点击“立即备份”即可一键保存整个片段库。",
  "settings.restore": "恢复",
  "settings.deleteBackup": "删除 {name}",
  "settings.updates": "更新",
  "settings.installedBuild": "当前版本",
  "settings.updateAvailable": "发现新版本 v{version}",
  "settings.checkUpdates": "检查更新",
  "settings.checking": "检查中…",
  "settings.latest": "已是最新版本（v{version}）。",
  "settings.whatsNew": "v{version} 更新内容",
  "settings.noNotes": "未提供更新说明。",
  "settings.downloadInstall": "下载并安装 v{version}",
  "settings.viewRelease": "查看发布页",
  "settings.updateNote": "CodeShelf 会下载 {name}，自动替换当前程序并重启。",
  "settings.defaultAsset": "新版本程序",
  "settings.downloading": "正在下载更新…",
  "settings.applying": "正在安装并重启…",
  "settings.about": "关于此版本",
  "settings.exe": "程序路径：{path}",
  "settings.aboutNote": "片段仅保存在本机，不会上传；备份和导出文件写入你选择的位置。",
  "settings.footer": "Ctrl+Shift+Z 快速搜索 · Ctrl+Shift+X 新建片段",
  "settings.done": "完成",
  "settings.unknownTime": "未知时间",
  "settings.tokenLabel": "GitHub 访问令牌（可选）",
  "settings.tokenPlaceholder": "ghp_… 或 github_pat_…",
  "settings.tokenSave": "保存令牌",
  "settings.tokenClear": "清除令牌",
  "settings.tokenSaved": "令牌已保存在本机",
  "settings.tokenNote": "仅在仓库为私有时需要。请使用能读取该仓库 Releases 的令牌（Fine-grained token，Contents 权限选 Read-only）。令牌只保存在本机。",
  "update.err.notFound": "没有找到此仓库的 Release（404）。如果仓库是私有的，请在下方填写 GitHub 访问令牌后重试。",
  "update.err.unauthorized": "GitHub 拒绝了访问令牌（401/403）。请确认令牌有效且能读取该仓库。",
  "update.err.downloadFailed": "更新下载未完成。请检查访问令牌和网络后重试。",
  "update.err.unreachable": "无法连接到更新服务器，请检查网络连接。",

  "shortcut.quickSearch": "在任意应用中打开快速搜索",
  "shortcut.newSnippet": "打开 CodeShelf 并新建片段，可直接填写",
  "shortcut.newInApp": "在主窗口中新建片段",
  "shortcut.save": "保存正在编辑的片段",
  "shortcut.searchList": "搜索片段列表",
  "shortcut.inApp": "应用内",
  "shortcut.active": "已启用",
  "shortcut.unavailable": "不可用",
  "shortcut.checking": "检查中…",

  "import.title": "导入片段库",
  "import.close": "关闭",
  "import.countSnippetsOne": "{count} 个片段",
  "import.countSnippetsMany": "{count} 个片段",
  "import.countFoldersOne": "{count} 个文件夹",
  "import.countFoldersMany": "{count} 个文件夹",
  "import.countTagsOne": "{count} 个标签",
  "import.countTagsMany": "{count} 个标签",
  "import.meta": "格式 {format} · 版本 {version}",
  "import.madeWith": "由 CodeShelf {version} 导出",
  "import.exportedAt": "导出于 {when}",
  "import.skipped": "已跳过 {count} 行无法识别的数据。",
  "import.merge": "合并到我的片段库",
  "import.mergeHint": "新增文件中的片段，更新有改动的片段，其余保持不变。",
  "import.replace": "替换我的片段库",
  "import.replaceHint": "删除现有片段，完全使用此文件中的内容。建议先备份。",
  "import.cancel": "取消",

  "transfer.err.invalidJson": "该文件不是有效的 JSON。",
  "transfer.err.notLibrary": "该文件中没有 CodeShelf 片段库。",
  "transfer.err.empty": "文件中没有可导入的片段。",
  "transfer.err.read": "无法读取该文件。",
  "transfer.exported": "已导出 {count} 个片段",
  "transfer.exportedTo": "已导出 {count} 个片段到 {name}",
  "transfer.exportFailed": "导出失败：{error}",
  "transfer.importFailed": "导入失败：{error}",
  "transfer.backupSaved": "备份已保存 · {name}",
  "transfer.backupDesktopOnly": "备份功能仅在桌面版中可用",
  "transfer.backupFailed": "备份失败：{error}",
  "transfer.restoreConfirm": "恢复“{name}”？\n\n恢复前会先自动备份当前片段库，然后用此备份的内容替换。",
  "transfer.restoreFailed": "恢复失败：{error}",
  "transfer.deleteConfirm": "删除备份“{name}”？",
  "transfer.backupDeleted": "备份已删除",
  "transfer.deleteFailed": "无法删除备份：{error}",
  "transfer.importedCount": "已导入 {count} 个新片段",
  "transfer.updatedCount": "更新 {count} 个",
  "transfer.skippedCount": "跳过 {count} 个重复项",
  "transfer.replacedCount": "已用 {count} 个片段替换片段库",
};

const dictionaries: Record<Language, Record<MessageKey, string>> = { en, "zh-CN": zh };

export function isLanguage(value: unknown): value is Language {
  return value === "en" || value === "zh-CN";
}

/** Stored choice wins; otherwise follow the system/browser locale (zh* → 简体中文). */
export function detectLanguage(): Language {
  try {
    const stored = localStorage.getItem(LANGUAGE_KEY);
    if (isLanguage(stored)) return stored;
  } catch { /* storage may be unavailable */ }
  const preferred = typeof navigator !== "undefined"
    ? (navigator.languages && navigator.languages[0]) || navigator.language || "en"
    : "en";
  return preferred.toLowerCase().startsWith("zh") ? "zh-CN" : "en";
}

export function translate(language: Language, key: MessageKey, vars?: Record<string, string | number>): string {
  const template = dictionaries[language][key] ?? en[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}

type I18nValue = {
  lang: Language;
  setLang: (next: Language) => void;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
};

const I18nContext = createContext<I18nValue | null>(null);

/**
 * Holds the current language for a window, persists it, and keeps the other
 * CodeShelf window (main ↔ quick search) in sync through the storage event.
 */
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>(detectLanguage);

  useEffect(() => {
    document.documentElement.lang = lang;
    try { localStorage.setItem(LANGUAGE_KEY, lang); } catch { /* storage may be unavailable */ }
    // Ask the tray menu (Rust side) to follow the interface language.
    if (isDesktop) void invoke("set_language", { lang }).catch(() => undefined);
  }, [lang]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== LANGUAGE_KEY) return;
      const next = isLanguage(event.newValue) ? event.newValue : detectLanguage();
      setLangState(next);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const setLang = useCallback((next: Language) => setLangState(next), []);
  const value = useMemo<I18nValue>(() => ({
    lang,
    setLang,
    t: (key, vars) => translate(lang, key, vars),
  }), [lang, setLang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside LanguageProvider");
  return value;
}
