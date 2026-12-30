<p align="center"><a href="./README.zh-Hans.md">简体中文</a>&ensp;<strong>繁體中文</strong>&ensp;<a href="./README.ja.md">日本語</a>&ensp;<a href="./README.ko.md">한국어</a> <a href="./README.md">English</a>&ensp;<a href="./README.es.md">Español</a>&ensp;<a href="./README.pt-BR.md">Português</a></p>

<a href="https://icedud.github.io/snipdew/"><img src="./docs/cover-zh-Hant.webp" width="100%" alt="拾詞 Snipdew 將多張截圖整理成一份英文單字表"></a>

<p align="center"><a href="https://icedud.github.io/snipdew/"><strong>開啟拾詞</strong></a>  ·  <a href="https://github.com/IceDuD/snipdew/releases/latest">下載 Windows x64 版</a></p>

# 把零散的截圖整理成一份單字表

在背單字時截幾張圖，交給 Snipdew 辨識。**an array of** 這類片語會留在同一行。選好圖片、核對內容，就能複製整份清單，貼到筆記或群組。

先點首頁的「試用範例」。兩張截圖各有 6 筆，其中 **meadow** 出現兩次。預設會保留第一次出現的位置，所以單字表共有 11 筆。

[▶ 查看 14 秒操作示範（英文）](./docs/tour.webp)

## 用自己的截圖試試

1. 點「選擇截圖」一次加入多張圖片。在電腦上，也可以直接拖放，或用 **Ctrl+V** 貼上截圖。
2. 依選圖順序合併。點縮圖可調整順序或框選英文欄，點單字就能修改。建議使用每行一個單字或片語的清晰截圖。
3. 在「複製格式」裡預覽標題、編號和重複項目的處理方式，再點「複製單字表」。要保留純文字檔，請選「更多操作」→「下載 TXT」。

### 複製後的格式

~~~text
今日4詞：

1. sunlight
2. glimpse
3. gather
4. an array of
~~~

開啟「設定 → 簡約模式」，首頁只顯示圖示和 Spot。點左邊的藍色按鈕選圖，點右邊的剪貼簿貼上。關閉簡約模式就能試用範例。

輕點 Spot，它會跳一下。長按後放開，它會跳得更高。在 Spot 上左右滑動就能讓它轉圈，也可以用 **Tab** 選取 Spot，再按 **←** 或 **→**。

<details>
<summary>看看簡約模式裡的 Spot</summary>

慢慢拖曳，可以停在任意角度。輕輕一滑，Spot 就會轉圈。轉到一半也能抓住它往回拖。

<p align="center"><a href="https://icedud.github.io/snipdew/"><img src="./docs/turn.webp" width="336" alt="Spot 在兩個固定按鈕上方轉圈、跳躍。左邊選圖，右邊貼上。"></a></p>

</details>

## 在電腦與手機上使用

- **[Windows x64](./desktop/README.md)** — 下載後直接執行 Snipdew.exe，免安裝。內含英文辨識模型，需有 .NET Framework 4.8 與 Microsoft Edge WebView2 執行階段。
- **[iPhone · iPad](https://support.apple.com/zh-tw/guide/iphone/iphea86e5236/ios)** — 用 Safari 開啟網頁，點「分享」→「加入主畫面」。若有「打開為網頁 App」，請開啟後點「加入」。
- **[Android](https://support.google.com/chrome/answer/9658361?hl=zh-Hant&co=GENIE.Platform%3DAndroid)** — 在 Chrome 選單中選「安裝並建立捷徑」→「安裝」。部分版本會顯示「加到主畫面」。

第一次從主畫面開啟時請保持連線，直到「設定」顯示「可離線使用」。若清除網站資料，需重新連線下載辨識元件。

首次下載辨識元件時若斷線，請先別關閉頁面。重新連線後點「繼續辨識剩餘截圖」，已修改的單字會保留。

英文辨識在裝置上執行，不會上傳圖片。儲存的單字表只保留文字，且不會自動同步到其他裝置。
