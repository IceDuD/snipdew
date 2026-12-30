<p align="center"><strong>简体中文</strong>&ensp;<a href="./README.zh-Hant.md">繁體中文</a>&ensp;<a href="./README.ja.md">日本語</a>&ensp;<a href="./README.ko.md">한국어</a> <a href="./README.md">English</a>&ensp;<a href="./README.es.md">Español</a>&ensp;<a href="./README.pt-BR.md">Português</a></p>

<a href="https://icedud.github.io/snipdew/"><img src="./docs/cover-zh.png" width="100%" alt="拾词 Snipdew，把多张背词截图变成一份可复制的英文词单。"></a>

<p align="center"><a href="https://icedud.github.io/snipdew/"><strong>打开拾词</strong></a>  ·  <a href="https://github.com/IceDuD/snipdew/releases/latest">下载 Windows x64 版</a>  ·  <a href="#添加到手机主屏幕">添加到手机主屏幕</a></p>

# 把今天背过的词，一次贴进笔记

背完单词，选中今天的小结截图。拾词会按顺序读出英文，像 **an array of** 这样的短语会完整地留在一行。核对后点一下「复制词单」，就能发给学习搭子，或粘贴到自己的笔记里。

先[打开拾词](https://icedud.github.io/snipdew/)，点 **试试示例**。两张图各有 6 条，**meadow** 在两张图里都出现过。默认只保留第一次出现的位置，所以得到 **11 条**。示例图和你的截图用同一套本机识别流程。

<a href="https://icedud.github.io/snipdew/"><img src="./docs/tour-zh.webp" width="100%" alt="14 秒演示，从两张截图整理出 11 条，核对完整短语并复制。"></a>

## 用自己的截图试试

1. **选图。** 一次选择多张背词截图。电脑上也可以拖入图片，或按 **Ctrl+V** 粘贴。点上方缩略图可以调整顺序、框选英文区域。
2. **核对。** 点单词直接改，点旁边的三个点能放大原图对应的那一行。建议先看「待核对」的词，字小、模糊或被截断时容易读错。
3. **复制。** 在「复制格式」里预览标题、序号和去重效果，点「复制词单」即可。想留文件就选「更多操作 → 下载 TXT」。

### 粘贴出来的样子

~~~text
今日4词：

1. sunlight
2. glimpse
3. gather
4. an array of
~~~

标题里的词数会随内容变化。想用「考研英语 · 50 词」，就把自定义标题写成 `考研英语 · {n} 词`。编号、去重和补全 `sth.`、`sb.` 句点都能单独开关。修改已合并的词会同步修正重复项，想逐条改时可先关掉去重。

点书签可以存下今天的词单。想把昨天的词单再发一遍，打开「已存词单」，点那一条旁边的复制图标即可，当前编辑的内容会保留。

开启「设置 → 简约模式」，首页只显示图标和 Spot。点左边的蓝色按钮选图，点右边的剪贴板粘贴。想试试示例，关掉简约模式即可。

轻点 Spot，它会跳一下。长按后松手，它会跳得更高。在 Spot 上左右滑动就能让它转圈，也可以用 **Tab** 选中 Spot，再按 **←** 或 **→**。

<details>
<summary>看看简约模式里的 Spot</summary>

慢慢拖，可以停在任意角度。轻轻一甩，Spot 就会转圈。转到一半也能抓住它往回拖。

<p align="center"><a href="https://icedud.github.io/snipdew/"><img src="./docs/turn.webp" width="336" alt="Spot 在两个固定按钮上方转圈、跳跃。左边选图，右边粘贴。"></a></p>

</details>

## 添加到手机主屏幕

| 设备 | 先[打开拾词](https://icedud.github.io/snipdew/)，再按以下步骤操作 |
| --- | --- |
| [iPhone 或 iPad](https://support.apple.com/zh-cn/guide/iphone/iphea86e5236/ios) | 在 Safari 点「共享 → 添加到主屏幕」。如有「作为网页 App 打开」，请开启，再点「添加」。 |
| [Android](https://support.google.com/chrome/answer/9658361?hl=zh-Hans&co=GENIE.Platform%3DAndroid) | 在 Chrome 菜单选择「安装并创建快捷方式 → 安装」。部分版本显示「添加到主屏幕」。 |

第一次从主屏幕打开时，请保持联网，等设置里显示 **可离线使用**。清除网站数据可能会移除已存词单和离线识别组件。

首次下载识别组件时如果断网，请保持当前页面打开。重新联网后点「继续识别剩余截图」，已经改好的词条会保留。

## 在电脑上用

下载 [Snipdew.exe](https://github.com/IceDuD/snipdew/releases/latest/download/Snipdew.exe)，双击就能打开。Windows x64 版内含英文识别模型，运行需要 .NET Framework 4.8 和 Microsoft Edge WebView2 运行时。程序未做代码签名，[发布页](https://github.com/IceDuD/snipdew/releases/latest)提供 SHA-256 校验值。

| 快捷键 | 操作 |
| --- | --- |
| **Ctrl+O** | 添加图片 |
| **Alt+↑** 或 **Alt+↓** | 上下移动正在编辑的词条 |
| **Ctrl+Enter** | 复制当前词单 |

## 图片与词单存在哪里

识别在设备上完成，图片不会上传。网页版从 GitHub Pages 下载界面和识别组件，无需登录，也没有接入访问分析。当前标签页可以临时保留文字草稿。「保存到本机」只保存文字，词单仅在当前应用或浏览器里可见。重要内容建议另存一份 TXT。

界面可以切换七种语言，识别目标为 **英文单词和短语**。尽量使用清晰的 PNG 或 JPG 原图，英文靠左、每行一条时效果最好。

[识别原理](./ocr/README.md) · [构建 Windows 版](./desktop/README.md) · [本地运行与问题反馈](./CONTRIBUTING.md) · [致谢与许可](./LICENSE.md)
