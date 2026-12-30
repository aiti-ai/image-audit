# image-audit

> Annotated specification review for images: check a picture against **any** written
> specification - a regulation, a standard, a design guideline, a nameplate or
> instruction requirement, a UI mock - and draw the findings back onto the image.

One package, two pieces:

- **CLI** (`npx @aiti-ai/image-audit`): renders the annotated image, profiles
  coordinates, crops for self-check, validates the spec. TypeScript.
- **Agent skill** (`skills/image-audit/SKILL.md`): the review workflow, evidence
  discipline and output contract.

English · [简体中文](./README.zh-CN.md)

![Reviewing the Gomoku demo UI: findings drawn back onto the screenshot](https://aiti.pw/images/image-audit-gomoku-review-en.png)

*Example output: the Gomoku demo UI reviewed against WCAG 2.2 and platform
conventions - contrast, target size, type scale and ARIA findings annotated
onto the screenshot.*

## About aiti

Part of the **aiti** ecosystem - a self-hosted AI development workbench powered by
[pi](https://pi.dev), with debug injection into mainstream dev tools and a rich
extension system.

- Site: <https://aiti.pw>
- Workbench & monorepo: <https://github.com/aiti-ai/aiti-ai>

## Install / run

```sh
npx -y @aiti-ai/image-audit --help        # no install
npm i -g @aiti-ai/image-audit             # or install the CLI
```

Node ≥ 18. The only runtime dependency is `@napi-rs/canvas` (prebuilt binaries,
no compiler needed).

## Commands

```sh
image-audit annotate spec.json                 # render (spec.out or <image>-annotated.png)
image-audit annotate spec.json --out r.png --scale 2
image-audit annotate spec.json --format webp --quality 90
image-audit inspect original.png --axis both --step 4   # coordinate calibration
image-audit crop original.png --rect 577,19,96,91 --scale 3 --nearest -o /tmp/zoom.png
image-audit validate spec.json --strict        # exit 2 on errors / strict warnings
image-audit init -o spec.json                  # starter spec
```

Exit codes: `0` ok · `1` usage/IO/render error · `2` spec validation failed.

## Spec

Coordinates are image pixels. Minimal example:

```json
{
  "image": "./original.png",
  "out": "./annotated.png",
  "title": "Interface spec review",
  "boxes": [{ "n": 1, "rect": [120, 64, 360, 120], "color": "red", "width": 3 }],
  "items": [{ "n": 1, "color": "red", "title": "Button: text contrast", "detail": "Design spec §3.2 requires ≥ 4.5:1; measured about 3.1:1." }],
  "summary": [{ "text": "1. Fix the contrast first.", "color": "red" }]
}
```

The annotated image gets solid/dashed boxes, numbered badges, in-image labels,
green checks, a legend with clause evidence and a conclusion card. Every field is
documented in [`skills/image-audit/references/spec-schema.md`](./skills/image-audit/references/spec-schema.md);
a complete example is in [`examples/spec.json`](./examples/spec.json).

## Agent skill

```sh
pi install npm:@aiti-ai/image-audit          # pi package (skill + CLI)
npx skills add aiti-ai/image-audit -a pi     # skills.sh ecosystem
```

Or copy `skills/image-audit/` into your agent's skills directory.

The English manual (`SKILL.md`) is canonical; a Chinese reference translation lives at
`skills/image-audit/references/manual.zh-CN.md`.

## Fonts

A CJK font is auto-detected (Windows `msyh.ttc`, macOS `PingFang.ttc`, Linux Noto
CJK / WQY). Override with `--font <path>` or `IMAGE_AUDIT_FONT`; on a bare
container install `fonts-noto-cjk`.

## Development

```sh
npm install
npm test          # tsc build + node --test
node examples/make-sample.mjs
node dist/cli.js annotate examples/spec.json
```

## Release

1. Bump `version` in `package.json`, update the pinned `@aiti-ai/image-audit@…` version in `skills/image-audit/` to match, and run `npm test`.
2. Push the commit, then dispatch **Publish npm** (`.github/workflows/publish-npm.yml`) with `dry_run=false`.
3. The workflow publishes, **waits until npm actually serves the version** (`scripts/wait-npm-visible.mjs`) and then **triggers and verifies the npmmirror sync** (`scripts/sync-npmmirror.mjs`).

Both steps also run standalone against an already published version:

```sh
node scripts/wait-npm-visible.mjs --package package.json --timeout 2400
node scripts/sync-npmmirror.mjs --package package.json --timeout 900
```

## License

MIT
