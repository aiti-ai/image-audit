# image-audit

> 图片规范审核与标注：把图片对照**任意书面规范**（法规、国标/行标、设计规范、铭牌/说明书要求、
> UI 设计稿）逐项核对，并把结论直接画回原图。

一个包，两样东西：

- **CLI**（`npx @aiti-ai/image-audit`）：渲染标注图、行列坐标剖面、放大裁剪自检、规格校验。
  TypeScript 实现。
- **Agent skill**（`skills/image-audit/SKILL.md`）：审核流程、证据纪律与输出契约。

[English](./README.md) · 简体中文

![五子棋演示界面评审：问题直接标注回截图](https://aiti.pw/images/image-audit-gomoku-review-zh.png)

*示例输出：按 WCAG 2.2 与现代界面规范评审五子棋演示，把对比度、点击目标、
字号层级与 ARIA 问题标回截图。*

## 关于 aiti

属于 **aiti** 生态：基于 [pi](https://pi.dev) 的自托管 AI 开发工作台，配套主流开发工具的
调试注入与扩展体系。

- 官网：<https://aiti.pw>
- 工作台与仓库：<https://github.com/aiti-ai/aiti-ai>

## 安装 / 运行

```sh
npx -y @aiti-ai/image-audit --help        # 免安装
npm i -g @aiti-ai/image-audit             # 或全局安装
```

Node ≥ 18。唯一运行时依赖是 `@napi-rs/canvas`（预编译二进制，无需编译器）。

## 命令

```sh
image-audit annotate spec.json                 # 渲染（spec.out 或 <image>-annotated.png）
image-audit annotate spec.json --out r.png --scale 2
image-audit annotate spec.json --format webp --quality 90
image-audit inspect original.png --axis both --step 4   # 坐标校准
image-audit crop original.png --rect 577,19,96,91 --scale 3 --nearest -o /tmp/zoom.png
image-audit validate spec.json --strict        # 有错误 / strict 警告时退出 2
image-audit init -o spec.json                  # 生成规格模板
```

退出码：`0` 成功 · `1` 用法/IO/渲染错误 · `2` 规格校验失败。

## 规格 JSON

坐标均为原图像素。最小示例：

```json
{
  "image": "./original.png",
  "out": "./annotated.png",
  "title": "界面规范核查",
  "boxes": [{ "n": 1, "rect": [120, 64, 360, 120], "color": "red", "width": 3 }],
  "items": [{ "n": 1, "color": "red", "title": "按钮：文字对比度", "detail": "设计规范 §3.2 要求 ≥ 4.5:1，实测约 3.1:1。" }],
  "summary": [{ "text": "1. 先改对比度。", "color": "red" }]
}
```

标注图包含实线/虚线框、编号徽标、图上短文字、绿色对勾、带条款依据的图例和底部结论卡。
全部字段见 [`skills/image-audit/references/spec-schema.md`](./skills/image-audit/references/spec-schema.md)，
完整样例见 [`examples/spec.json`](./examples/spec.json)。

## Agent skill

```sh
pi install npm:@aiti-ai/image-audit          # pi package（skill + CLI）
npx skills add aiti-ai/image-audit -a pi     # skills.sh 生态
```

也可以直接把 `skills/image-audit/` 拷进 agent 的 skills 目录。

英文手册（`SKILL.md`）是权威版本，中文参考译本在
`skills/image-audit/references/manual.zh-CN.md`。

## 字体

自动发现中文字体（Windows `msyh.ttc`、macOS `PingFang.ttc`、Linux Noto CJK / WQY），
可用 `--font <path>` 或 `IMAGE_AUDIT_FONT` 覆盖；精简容器里先 `apt-get install fonts-noto-cjk`。

## 开发

```sh
npm install
npm test          # tsc 构建 + node --test
node examples/make-sample.mjs
node dist/cli.js annotate examples/spec.json
```

## 发布

1. 改 `package.json` 的 `version`，同步 `skills/image-audit/` 里固定的 `@aiti-ai/image-audit@…` 版本，跑 `npm test`。
2. 推送后手动 dispatch **Publish npm**（`.github/workflows/publish-npm.yml`），`dry_run=false`。
3. workflow 会发布，然后 **等 npm 真正可见**（`scripts/wait-npm-visible.mjs`），再 **触发并核验 npmmirror 同步**（`scripts/sync-npmmirror.mjs`）。

两步也可以对已发布的版本在本地单独跑：

```sh
node scripts/wait-npm-visible.mjs --package package.json --timeout 2400
node scripts/sync-npmmirror.mjs --package package.json --timeout 900
```

## License

MIT
