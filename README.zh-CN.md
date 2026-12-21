# AI 图片去水印处理库

**[在线使用 WatermarkPeel（watermarkpeel.com）](https://watermarkpeel.com/)**，直接在浏览器中去除 Gemini 和 NotebookLM 图片上的可见水印，无需安装软件或上传图片。

[English](./README.md) · [接入自己的页面与自定义域名](./docs/integration.zh-CN.md) · [验证方法和样本来源](./docs/validation.md)

这是一个可嵌入自有网站的免费 JavaScript 库。图片在浏览器里处理，无需上传、登录、推理 API 或第三方运行时。项目按 MIT 许可开放，页面设计和部署由接入方决定。

![两组可复现的合成测试图，左边为输入，右边为程序实际输出](./docs/example.png)

对照图由[测试脚本](./scripts/example.mjs)生成。真实图片的效果受水印样式、背景和压缩程度影响。

## 第一版覆盖范围

| 模式 | 建议使用场景 | 限制 |
| --- | --- | --- |
| `gemini` | Gemini / Nano Banana 原图右下角的白色四角星 | 匹配尺寸和边距后反算透明度。严重压缩、裁剪或新图案可能跳过或有残影。 |
| `notebooklm` | NotebookLM 和 Gemini Notebook 信息图的右下角文字 | 先匹配字形，再用相邻像素修补。纯色和渐变底效果较好。被完全盖住的文字、线条无法准确推回。 |
| `doubao` | 白色「豆包AI生成」角标 | 实验功能，验证样本有限，复杂纹理上可能留下描边。 |
| `manual` | 其他平台的小标记，或自动检测没有把握时 | 用户手动框选，矩形内的不透明内容可能全部被替换。 |

默认 `auto` 依次尝试 Gemini、NotebookLM 和豆包，每张图片最多处理一处。页面已经明确来源时，直接传对应的模式即可。只支持静态 PNG、JPEG 和 WebP。暂不支持视频、动图、PDF 和 PPTX。

## 快速接入

```sh
npm install github:chensmallrecord/ai-watermark-remover
```

```js
import { cleanInWorker } from '@chensmallrecord/ai-watermark-remover'

export async function processFile(file) {
  const result = await cleanInWorker(file, { provider: 'auto' })
  if (!result.changed) return { original: file, status: '建议手动框选' }
  return {
    original: file,
    png: result.blob,
    area: result.match.region,
    status: '请检查局部效果',
  }
}
```

- 没有可靠匹配时，`changed` 为 `false`，`blob` 仍指向原始文件。
- 处理成功时，`blob` 为原尺寸 PNG。`match.bounds` 给出标记位置，`match.region` 包含修补边缘。`score` 是算法评分，不能当成识别概率。
- 批量使用 `cleanBatch` 逐张处理。只检测可以调用 `detectWatermark`，自己管理 Canvas 像素可以调用 `removeWatermark`。
- 浏览器端可直接复制整个 `src` 目录及两份许可文件。完整示例、框选坐标换算、Worker 和部署说明见[接入文档](./docs/integration.zh-CN.md)。

单张文件上限 64 MiB、2400 万像素，单边最多 16,384 像素。手动选区上限为 100 万像素。移动设备可能更早达到内存上限。保留原图，先预览再保存。Canvas 重编码可能改变色彩或丢失 EXIF、颜色配置和来源凭据。

## 测试与使用边界

在 Node.js 20 或更高版本中运行 `npm test`。离线测试无需安装依赖。公开样本的检测结果只代表当前样本，不代表真实用户成功率。

仅处理自己拥有或获准编辑的图片，遵守适用的署名、平台规则和 AI 内容标识要求。库只针对可见角标，不检测或定向处理 SynthID，也不承诺重编码后隐形标记的状态。

代码采用 [MIT 许可](./LICENSE)。分发时保留 [第三方许可及来源](./THIRD_PARTY_NOTICES.md)。本项目与对应平台无隶属关系。
