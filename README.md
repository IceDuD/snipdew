<p align="center"><a href="./README.zh-Hans.md">简体中文</a>&ensp;<a href="./README.zh-Hant.md">繁體中文</a>&ensp;<a href="./README.ja.md">日本語</a>&ensp;<a href="./README.ko.md">한국어</a> <strong>English</strong>&ensp;<a href="./README.es.md">Español</a>&ensp;<a href="./README.pt-BR.md">Português</a></p>

<a href="https://icedud.github.io/snipdew/"><img src="./docs/cover.png" width="100%" alt="Snipdew turns several vocabulary screenshots into a copyable list on your device."></a>

<p align="center"><a href="https://icedud.github.io/snipdew/"><strong>Open Snipdew</strong></a>  ·  <a href="https://github.com/IceDuD/snipdew/releases/latest">Download for Windows x64</a>  ·  <a href="#on-your-phone">Add to Home Screen</a></p>

# One list from a day of screenshots

Finished your vocabulary review? Select the screenshots together. Snipdew collects the English words in order and keeps phrases like **an array of** on one line. Check the list, then paste it into your notes or a message.

**[Try it now](https://icedud.github.io/snipdew/)** and choose **Try an example**. The two sample screenshots contain six entries each. **meadow** appears in both, so the default settings give you **11 entries**. The example runs the same on-device reader as your own images.

<a href="https://icedud.github.io/snipdew/"><img src="./docs/tour.webp" width="100%" alt="A 14-second tour of the example, checking a phrase against its screenshot and copying the list."></a>

## Make it yours

1. **Collect.** Choose several images, drag them into the window or paste with **Ctrl+V**. Each image joins the previous one. Tap a thumbnail to change the order or select just the English column.
2. **Check.** Tap an entry to edit it. The dots beside it open a close-up of the original line. Check the flagged entries first. Faint text, clipped words and small type can be hard to read.
3. **Copy.** Open **Copy format** to preview the title, numbers and duplicate handling. Tap **Copy list**, or choose **More actions → Download TXT** for a file.

### What lands on the clipboard

~~~text
Today’s 4 words:

1. sunlight
2. glimpse
3. gather
4. an array of
~~~

Use `{n}` in a custom title to keep the count up to date. You can turn off numbering, keep repeated entries or disable the automatic periods after `sth.` and `sb.`. Correcting a merged entry updates its duplicates. Turn off **Merge duplicates** to edit them separately.

Use the bookmark to save today’s list. In **Saved lists**, tap the copy icon beside any list to copy it without replacing the list you are editing.

**Settings → Minimal mode** keeps the home screen icon-only. Under Spot, tap the blue button to choose screenshots or the clipboard to paste. Switch off Minimal mode to try the example.

Tap Spot for a hop. Hold and release to jump higher. Swipe left or right to spin Spot, or focus Spot with **Tab** and press **←** or **→**.

<details>
<summary>See Minimal mode in motion</summary>

Drag slowly to turn Spot. Flick to spin, then drag the other way to reverse course.

<p align="center"><a href="https://icedud.github.io/snipdew/"><img src="./docs/turn.webp" width="336" alt="Spot turns and jumps above two fixed buttons. Choose screenshots on the left or paste on the right."></a></p>

</details>

## On your phone

| Device | Open [Snipdew](https://icedud.github.io/snipdew/) and follow these steps |
| --- | --- |
| [iPhone or iPad](https://support.apple.com/guide/iphone/iphea86e5236/ios) | Use Safari. Choose **Share → Add to Home Screen**, turn on **Open as Web App** if shown, then tap **Add**. |
| [Android](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid) | In Chrome, choose **Install and create shortcut → Install**. Some versions show **Add to Home screen**. |

Open the Home Screen app once while online. Wait for **Ready offline** in Settings. Clearing site data can remove saved lists and the downloaded reader.

If the first download is interrupted, keep the tab open. Reconnect and choose **Resume remaining images**. Your edits stay in place.

## On Windows

Download [Snipdew.exe](https://github.com/IceDuD/snipdew/releases/latest/download/Snipdew.exe) and open it. The x64 build includes the English model. It needs .NET Framework 4.8 and the Microsoft Edge WebView2 Runtime. The binary is unsigned. Each [release](https://github.com/IceDuD/snipdew/releases/latest) includes a SHA-256 checksum.

| Shortcut | Action |
| --- | --- |
| **Ctrl+O** | Add images |
| **Alt+↑** or **Alt+↓** | Move the entry you are editing |
| **Ctrl+Enter** | Copy the current list |

## What stays local

The app reads screenshots on your device. There is no account, image upload or analytics service. The web version fetches the app and reader from GitHub Pages. The current tab may keep a temporary text draft. **Save on device** stores text in that app or browser only. Use TXT to keep a separate copy.

The interface supports seven languages. The reader looks for **English**, ideally one entry per line in a left-aligned column. It works best with original PNG or JPEG screenshots.

[How recognition works](./ocr/README.md) · [Build for Windows](./desktop/README.md) · [Run locally or report a problem](./CONTRIBUTING.md) · [Credits and terms](./LICENSE.md)
