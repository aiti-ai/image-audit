# image-audit

图片规范审核与标注：把图片对照**任意书面规范**（法规、国标/行标、设计规范、铭牌/说明书要求、
UI 设计稿）逐项核对，并把结论直接画回原图。

一个包同时提供两样东西：

- **`image-audit` CLI**（`npx @aiti-ai/image-audit`）：渲染标注图、行列坐标剖面、放大裁剪自检、
  规格校验。TypeScript 实现，**不需要 Python**。
- **`image-audit` agent skill**（`skills/image-audit/SKILL.md`）：给 AI agent 的审核流程、
  证据纪律与输出契约。

[English](./README.md) · 简体中文

## 为什么

审核结论只有放回问题所在的位置才有用。CLI 读一份 JSON 规格，输出一张图：

- 四种严重度的实线/虚线框；
- 编号徽标（自动或指定位置）+ 图上短文字；
- 已到位字段的绿色对勾；
- 右侧图例：逐项写依据条款与整改动作；
- 底部结论卡：修复优先级。

布局先测量后绘制，画布高度自适应，图例不会被裁掉。

## 安装 / 运行

```sh
npx -y @aiti-ai/image-audit --help        # 免安装
npm i -g @aiti-ai/image-audit             # 或全局安装
```

Node ≥ 18。唯一运行时依赖是 `@napi-rs/canvas`（预编译二进制，无需编译器）。

## 命令

```sh
# 按规格渲染标注图
image-audit annotate spec.json
image-audit annotate spec.json --out review.png --scale 2
image-audit annotate spec.json --format webp --quality 90

# 坐标校准：图片尺寸 + 暗像素行/列剖面
image-audit inspect original.png --axis both --step 4
image-audit inspect original.png --axis rows --threshold 100 --json

# 放大裁剪，读小字 / 核对框位置
image-audit crop original.png --rect 577,19,96,91 --scale 3 --nearest -o /tmp/zoom.png

# 只校验不渲染（有错误退出 2；--strict 时警告也退出 2）
image-audit validate spec.json --strict

# 生成规格模板
image-audit init -o spec.json
```

退出码：`0` 成功 · `1` 用法/IO/渲染错误 · `2` 规格校验失败。

## 规格 JSON

坐标均为原图像素。最小示例：

```json
{
  "image": "./original.png",
  "out": "./annotated.png",
  "title": "电池标签核查",
  "boxes": [{ "n": 1, "rect": [577, 19, 673, 110], "color": "red", "width": 3 }],
  "items": [{ "n": 1, "color": "red", "title": "二维码：内容 + 尺寸", "detail": "Annex VI A.10：真实 URL、≥20×20 mm、实测可扫。" }],
  "summary": [{ "text": "1. 先改二维码。", "color": "red" }]
}
```

全部字段（框/徽标/对勾/图例/结论卡/颜色/校验）见
[`skills/image-audit/references/spec-schema.md`](./skills/image-audit/references/spec-schema.md)，
完整样例见 [`examples/spec.json`](./examples/spec.json)（`node examples/make-sample.mjs` 重新生成样例图）。

## 作为 agent skill 使用

本包是 pi package（暴露 `skills/`），任何读取 `SKILL.md` 的 agent 都能用：

```sh
pi install npm:@aiti-ai/image-audit          # pi package（skill + CLI）
npx skills add aiti-ai/image-audit -a pi     # skills.sh 生态
```

也可以直接把 `skills/image-audit/` 拷进 agent 的 skills 目录。

## 字体

渲染器自动发现中文字体（Windows `msyh.ttc`、macOS `PingFang.ttc`、Linux Noto CJK / WQY），
可用 `--font <path>` 或 `IMAGE_AUDIT_FONT` 覆盖。精简容器里先 `apt-get install fonts-noto-cjk`。

## 开发

```sh
npm install
npm test          # tsc 构建 + node --test
node examples/make-sample.mjs
node dist/cli.js annotate examples/spec.json
```

源码：`src/cli.ts`（命令）、`src/annotate.ts`（渲染）、`src/text.ts`（中英混排换行）、
`src/fonts.ts`、`src/spec.ts`（类型 + 校验）、`src/inspect.ts`、`src/crop.ts`。

## 关于 aiti

属于 **aiti** 生态：基于 [pi-web](https://github.com/aiti-ai/aiti-ai) 的自托管 AI 开发工作台
（所有 agent 一个面板、60+ 扩展、终端/VNC/RDP、IM 远程控制）。

- 工作台：<https://github.com/aiti-ai/aiti-ai>
- 官网：<https://aiti.pw>

## License

MIT
