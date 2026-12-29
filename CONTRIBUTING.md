# Reporting a problem

A good report says which device, operating system and browser you used, which app version appears in Settings, what you tried, and what you saw instead.

- For a missing word, include the expected line, the result, image dimensions and whether the word was on the first or last visible line.
- For an offline problem, note whether Settings had already reported **Ready offline** and whether the app opened from the Home Screen or a browser tab.
- For a layout problem, include your interface language, screen width and text size.

Use made-up samples where possible. Avoid posting personal screenshots, contact details, private notes or device paths to a public issue.

## Run locally

With Node.js 22 or later, run these commands from the root of the checkout.

```sh
node --test test/*.test.mjs
node scripts/cache.mjs --check
node scripts/serve.mjs
```

Open [the local app](http://127.0.0.1:4880/snipdew/). The bundled examples exercise the real recognizer. With default settings they yield eleven entries. The model runs locally, so do this on a trusted checkout.

After changing any runtime file, run `node scripts/cache.mjs` and include the updated `sw.js`. Close old tabs to allow the new cache to activate. See [Windows packaging](./desktop/README.md) and [the OCR implementation](./ocr/README.md).

## 反馈问题

请写明系统、浏览器、设置页里的版本号，以及操作前后的结果。漏词时可补充截图分辨率、漏掉的英文和所在行。离线问题请说明从主屏幕还是浏览器打开，之前是否显示过“可离线使用”。

公开反馈请优先使用虚构示例，避免暴露个人截图、聊天记录或设备路径。
