# 把处理库接到自己的页面

可以把网站放在单独的私有仓库里。这个开源仓库只提供图像处理能力，页面的域名、品牌、文案和发布方式都由网站项目控制。前端发到浏览器的资源仍然可以被访问。

## 安装与加载

React、Next.js、Vue 或 Vite 项目可直接从 GitHub 安装。生产环境建议把依赖锁定到已测试过的提交，并提交项目的锁文件。

```sh
npm install github:chensmallrecord/ai-watermark-remover
```

只使用静态 HTML 时，把整个 `src/` 复制到网站的 `/vendor/ai-watermark-remover/` 下。同时分发根目录里的 `LICENSE` 和 `THIRD_PARTY_NOTICES.md`。保持模块之间的相对路径不变。

```js
import { cleanImage, cleanInWorker } from '/vendor/ai-watermark-remover/index.js'
```

使用 HTTP 或 HTTPS 静态服务器，以 JavaScript 的 MIME 类型返回 `.js` 文件。模块 Worker 从同源地址加载。若网站使用 CSP，请允许本站的脚本和 `worker-src 'self'`。用于预览的图片链接需要 `img-src` 允许 `blob:`。无需引入远程模型或 CDN。

## 文件选择、预览与下载

在浏览器的文件选择、拖放或粘贴回调里调用。Next.js 的文件交互应放在客户端组件。建议让用户对比原图和结果，确认后再下载。下面的函数不依赖某个 UI 框架。

```js
import { cleanImage, cleanInWorker } from '@chensmallrecord/ai-watermark-remover'

export async function preparePreview(file, provider = 'auto', signal) {
  const canUseWorker = typeof Worker === 'function'
    && typeof OffscreenCanvas === 'function'
    && typeof OffscreenCanvas.prototype.convertToBlob === 'function'
  const run = canUseWorker ? cleanInWorker : cleanImage
  const result = await run(file, { provider, signal })

  if (!result.changed) return { changed: false, original: file }

  const url = URL.createObjectURL(result.blob)
  const base = file.name?.replace(/\.[^.]+$/, '') || 'image'
  return {
    changed: true,
    url,
    original: file,
    match: result.match,
    filename: base + '-clean.png',
    dispose: () => URL.revokeObjectURL(url),
  }
}
```

把 `url` 绑定到预览图片的 `src`，并在下载链接上设置 `href` 和 `download`。切换图片、移除结果或组件卸载时调用 `dispose()`。未命中时显示原图并开放框选，不给原文件强行改成 PNG 后缀。

取消操作可以使用 `AbortController`。新任务开始前先取消旧任务，避免较慢的结果覆盖新图。`cleanInWorker` 会立即终止后台线程，`cleanImage` 在异步阶段之间响应取消。浏览器的 Worker 被 CSP 拦截时可显式切回 `cleanImage`。格式、尺寸或解码错误应直接展示，不需要重复重试。

## 选区和其他模型

选区采用解码后图像的像素坐标，左上角为原点。请传入**实际图像内容的显示范围**，扣掉 `object-fit: contain` 留白。下面的 `selection` 和 `display` 都使用相同的 CSS 坐标系。对拖拽框先规范化，使宽高为正。

```js
import { cleanImage } from '@chensmallrecord/ai-watermark-remover'

export function repairSelection(file, selection, display, original) {
  const sx = original.width / display.width
  const sy = original.height / display.height
  const x = Math.max(0, Math.floor((selection.x - display.x) * sx))
  const y = Math.max(0, Math.floor((selection.y - display.y) * sy))
  const right = Math.min(original.width, Math.ceil((selection.x + selection.width - display.x) * sx))
  const bottom = Math.min(original.height, Math.ceil((selection.y + selection.height - display.y) * sy))
  if (right <= x || bottom <= y) throw new RangeError('请框选图片内的区域')
  return cleanImage(file, {
    provider: 'manual',
    region: { x, y, width: right - x, height: bottom - y },
  })
}
```

框选会对区域内的不透明像素做插值。选区尽量贴合标记，并保留周围的背景。自动处理失败时从原图重试，避免多次修补叠加。该模式也可处理没有专用模板的其他平台小角标。

## 批量处理

```js
import { cleanBatch } from '@chensmallrecord/ai-watermark-remover'

export async function processSelection(files, signal, onItem) {
  for await (const item of cleanBatch(files, { worker: true, signal })) {
    await onItem(item)
  }
}
```

`item.index` 和 `item.file` 对应原始顺序。失败时读取 `item.error.message`，成功时查看 `item.result.changed`。逐张释放预览 URL，大图不要全部用 `Promise.all` 同时解码。库不发送图片。如果网站承诺图片留在本机，还应检查分析脚本、错误采集、会话回放和表单提交逻辑。

## 页面完成后绑定域名

把域名绑定到**网站项目**。下表以假设的子域名 `tools.example.com` 为例。当前库不包含 DNS 配置、`CNAME` 文件或网页发布任务。

| 站点托管 | 操作 |
| --- | --- |
| Cloudflare Pages | 先将页面部署到独立的 Pages 项目。在该项目的 Custom domains 中添加子域名。若使用外部 DNS 服务商，再按面板提示将子域名 CNAME 指向该站点的 `项目名.pages.dev`。详见 [Cloudflare 官方说明](https://developers.cloudflare.com/pages/configuration/custom-domains/)。 |
| GitHub Pages | 在网站所属的 GitHub 账号验证域名，在网站仓库 Settings → Pages 中配置自定义域名，再将子域名 CNAME 指向该网站账号的 `账号名.github.io`，不带路径。证书可用后开启 HTTPS。参考[域名验证](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/verifying-your-custom-domain-for-github-pages)和[绑定说明](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site)。 |

如果绑定根域名，请按所选托管商的根域名指引配置。上线后在桌面和手机各检查一次模块、Worker、预览与下载。用开发者工具确认处理图片时没有文件上传请求。
