# Snipdew for Windows · 拾词桌面版

[简体中文](#在-windows-上使用) · [Build from source](#build-from-source)

## Run the app

Download the Windows x64 `.exe` from [Releases](https://github.com/IceDuD/snipdew/releases). Run it from a folder you control. You can pin it to Start or create a shortcut. To replace it, close the running app first.

The executable includes the interface, English OCR engine, model and notices. It needs .NET Framework 4.8 and the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). Windows 11 includes WebView2. On a machine without it, Microsoft offers a standalone Evergreen x64 installer that can be transferred offline.

Select multiple screenshots, drag them onto the window, or paste with **Ctrl+V**. The desktop app opens a native Save As dialog for text exports. Opening the executable again brings the current editor forward.

Snipdew asks before closing during recognition or when your current list has not been copied or saved. Cancel to keep editing. A draft is temporary. Save a list on this device to open it after quitting. Windows sign-out and shutdown bypass this prompt.

## Build from source

Use PowerShell 7 on Windows x64. Run this command at the repository root.

```powershell
pwsh -File .\desktop\build.ps1 -Site . -Out .\dist\Snipdew.exe -Version 1.1.0 -Verify
```

The build uses the .NET Framework C# compiler included with Windows. It verifies the pinned [Microsoft.Web.WebView2 1.0.4402.50 package](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.4402.50) against the SHA-256 in `build.ps1`. Add `-SdkPackage "D:\offline\microsoft.web.webview2.1.0.4402.50.nupkg"` to build without network access. `-Icon` accepts a square PNG of at least 256 pixels. The default is `icons/icon-512.png`.

`-Verify` builds a separate hidden check using an isolated temporary WebView2 profile. It checks local file repair, URL restrictions, close confirmation, the mobile QR image, clipboard API availability, on-device OCR on a synthetic screenshot and UTF-8 text export. It leaves the system clipboard untouched. The release executable excludes the test runner. The Framework compiler can produce different module identifiers and timestamps on rebuilds.

## How local data works

The [WebView2 virtual host](https://learn.microsoft.com/microsoft-edge/webview2/concepts/working-with-local-content#loading-local-content-by-using-virtual-host-name-mapping) serves packaged files from `https://snipdew.example/` inside the window. The app opens no listening port. Clicks on links to the project or its releases may open your default browser. The WebView2 Runtime follows its own Microsoft servicing policy.

| Folder under `%LOCALAPPDATA%\Snipdew` | Contents |
| --- | --- |
| `App\<build ID>\web` | Versioned page assets, English OCR data and third-party notices |
| `App\<build ID>\licenses` | WebView2 SDK license and notices |
| `Profile` | WebView2 data, settings and lists you elect to keep |

The app checks bundled files on startup and repairs missing or damaged assets. Closing Snipdew and removing the entire data folder also removes local preferences and saved lists. Export any lists you want to keep first.

## 在 Windows 上使用

在 [发布页](https://github.com/IceDuD/snipdew/releases) 获取 Windows x64 的 `.exe`，双击即可使用。它包含界面、英文识别引擎和模型，不需要管理员权限。电脑需要 .NET Framework 4.8 和 [Microsoft Edge WebView2 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)。Windows 11 自带 WebView2，缺少时可在微软官网下载 Evergreen x64 独立安装包。

可以多选截图、拖到窗口里或按 **Ctrl+V** 粘贴。导出文本时，系统会弹出保存对话框。再次打开程序会唤回原来的窗口。更新前请先退出应用，再替换 `.exe`。

识别尚未结束，或当前词单还没有复制或保存时，关闭窗口会弹出确认框。选择“取消”可以继续编辑。草稿只在当前窗口暂存，需要下次打开时请先保存到本机。系统注销或关机时不弹出确认框。

程序使用本机虚拟域名加载资源，识别不需要联网。`%LOCALAPPDATA%\Snipdew\App` 存放可自动修复的应用文件，`Profile` 存放浏览器数据、偏好和主动保存的词单。清理整个数据目录会同时移除这些词单，请先导出留存。

开发者可在项目根目录使用上方的 PowerShell 7 命令构建。`-Verify` 会在独立临时目录中用合成词表测试识别及导出，不会读写系统剪贴板。
