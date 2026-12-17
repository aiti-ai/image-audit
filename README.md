# image-audit

Annotated specification review for images: check a picture against **any** written
specification - a regulation, a standard, a design guideline, a nameplate or
instruction requirement, a UI mock - and draw the findings back onto the image.

Ships two things in one package:

- **`image-audit` CLI** (`npx @aiti-ai/image-audit`): renders the annotated image,
  profiles coordinates, crops for self-check, validates the spec. TypeScript, no Python.
- **`image-audit` agent skill** (`skills/image-audit/SKILL.md`): the review workflow,
  evidence discipline and output contract for an AI agent.

English · [简体中文](./README.zh-CN.md)

## Why

A compliance review is only useful if the conclusion is visible where the problem
is. The CLI takes a JSON spec and produces one image with:

- solid/dashed boxes in four severity colors,
- numbered badges (auto-placed or explicit) and short in-image labels,
- green checks for verified fields,
- a legend panel with clause evidence and fixes,
- a bottom conclusion card with the fix order.

The layout is measured first, so the canvas always fits - no clipped legend.

## Install / run

```sh
npx -y @aiti-ai/image-audit --help        # no install
npm i -g @aiti-ai/image-audit             # or install the CLI
```

Node ≥ 18. The only runtime dependency is `@napi-rs/canvas` (prebuilt binaries,
no compiler needed).

## Commands

```sh
# Render an annotated image from a spec
image-audit annotate spec.json
image-audit annotate spec.json --out review.png --scale 2
image-audit annotate spec.json --format webp --quality 90

# Coordinate calibration: image size + dark row/column bands
image-audit inspect original.png --axis both --step 4
image-audit inspect original.png --axis rows --threshold 100 --json

# Zoom a region to read fine print / verify box alignment
image-audit crop original.png --rect 577,19,96,91 --scale 3 --nearest -o /tmp/zoom.png

# Validate without rendering (exit 2 on errors, or warnings with --strict)
image-audit validate spec.json --strict

# Starter spec
image-audit init -o spec.json
```

Exit codes: `0` ok · `1` usage/IO/render error · `2` spec validation failed.

## Spec

Coordinates are image pixels. Minimal example:

```json
{
  "image": "./original.png",
  "out": "./annotated.png",
  "title": "Battery label review",
  "boxes": [{ "n": 1, "rect": [577, 19, 673, 110], "color": "red", "width": 3 }],
  "items": [{ "n": 1, "color": "red", "title": "QR code: content + size", "detail": "Annex VI A.10: real URL, ≥20×20 mm, verify scanning." }],
  "summary": [{ "text": "1. Fix the QR code first.", "color": "red" }]
}
```

Every field (boxes, badges, checks, legend, summary, colors, validation) is documented
in [`skills/image-audit/references/spec-schema.md`](./skills/image-audit/references/spec-schema.md).
A complete example lives in [`examples/spec.json`](./examples/spec.json)
(regenerate the sample image with `node examples/make-sample.mjs`).

## Use as an agent skill

The package is a pi package (it exposes `skills/`), so any agent that reads
`SKILL.md` can use it:

```sh
pi install npm:@aiti-ai/image-audit          # pi package (skill + CLI)
npx skills add aiti-ai/image-audit -a pi     # skills.sh ecosystem
```

Or copy `skills/image-audit/` into your agent's skills directory.

## Fonts

The renderer auto-detects a CJK font (Windows `msyh.ttc`, macOS `PingFang.ttc`,
Linux Noto CJK / WQY). Override with `--font <path>` or `IMAGE_AUDIT_FONT`.
On a bare container: `apt-get install fonts-noto-cjk`.

## Development

```sh
npm install
npm test          # tsc build + node --test
node examples/make-sample.mjs
node dist/cli.js annotate examples/spec.json
```

Source layout: `src/cli.ts` (commands), `src/annotate.ts` (measuring + renderer),
`src/text.ts` (CJK wrapping), `src/fonts.ts`, `src/spec.ts` (types + validation),
`src/inspect.ts`, `src/crop.ts`.

## About aiti

Part of the **aiti** ecosystem - a self-hosted AI development workbench built on
[pi-web](https://github.com/aiti-ai/aiti-ai): all agents in one panel, 60+ extensions,
terminal/VNC/RDP, IM remote control.

- Workbench: <https://github.com/aiti-ai/aiti-ai>
- Site: <https://aiti.pw>

## License

MIT
