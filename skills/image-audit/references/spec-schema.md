# Annotation spec schema

The CLI reads one JSON file per image. Coordinates are **image pixels** with the
origin at the top-left; the renderer offsets them onto the canvas. All fields are
optional except `image`.

## Top level

| Field | Type | Default | Meaning |
|---|---|---|---|
| `image` | string | required | Input image path (png/jpeg/webp/gif/bmp). Relative paths resolve against the spec file. |
| `out` | string | `<image>-annotated.<ext>` | Output path. Relative paths resolve against the spec file. |
| `title` | string | "Compliance review annotation" | Heading above the image. |
| `subtitle` | string | hint line | Second heading line. |
| `legend_title` | string | "Findings (numbers match the image)" | Legend panel heading. |
| `summary_title` | string | "Conclusion and fix order" | Summary card heading. |
| `panel_width` | number | 566 | Legend panel width in pixels. |
| `boxes` | Box[] | `[]` | Boxes, badges and short labels drawn on the image. |
| `checks` | `[x, y]` or `[x, y, radius]`[] | `[]` | Green check marks at image coordinates. |
| `items` | Item[] | `[]` | Legend entries, one per numbered finding. |
| `summary` | `{ text, color? }`[] | `[]` | Bottom conclusion card lines. |

## Box

| Field | Type | Default | Meaning |
|---|---|---|---|
| `n` | number | - | Finding number (badge + legend link). |
| `rect` | `[x1, y1, x2, y2]` | - | Box in image pixels. |
| `color` | color | `red` | Box and badge color. |
| `width` | number | 3 (solid), 2 (dashed) | Stroke width. |
| `dashed` | boolean | false | Dashed outline instead of a rounded solid box. |
| `radius` | number | 8 | Corner radius for solid boxes. |
| `badge` | boolean or `[x, y]` | true | `false` hides the badge; a pair places it explicitly. |
| `badge_color` | color | box color | Badge fill. |
| `badge_r` | number | 13 | Badge radius. |
| `badge_fs` | number | 14 | Badge font size. |
| `text` | string | - | Short free text drawn on the image. |
| `text_pos` | `[x, y]` | below the rect | Text position in image pixels. |
| `text_color` | color | box color | Text color. |
| `text_size` | number | 10 | Text size. |

Two boxes can share one `n` (for example a solid field box plus a dashed region
outline with `"badge": false`). The validator ignores overlaps between boxes with
the same number.

## Item

| Field | Type | Meaning |
|---|---|---|
| `n` | number | Finding number, matches a box or check. |
| `color` | color | Number circle and title color. |
| `title` | string | Short conclusion. |
| `detail` | string | Evidence (clause) + concrete fix. Wraps automatically. |

## Colors

Named: `red`, `orange`, `amber`, `blue`, `green`, `dark`, `grey`, `gray`, `white`,
`black`. Also `#rgb`, `#rrggbb`, `rgb(r, g, b)` and `[r, g, b]`.

## Validation

`image-audit validate spec.json` reports:

- errors: missing/unreadable image, malformed rect/badge/summary, non-positive panel width.
- warnings: rect/badge/check outside the image, overlapping badges, a legend number
  without a box (or the reverse), duplicate legend numbers, unknown colors, empty spec.

`--strict` turns warnings into a non-zero exit (code 2). `annotate` runs the same
validation before drawing.

## Full example

```json
{
  "image": "./sample.png",
  "out": "./sample-annotated.png",
  "title": "Product label review - sample",
  "subtitle": "Red/orange boxes = fix or verify; green check = field is fine",
  "legend_title": "Findings (numbers match the image)",
  "panel_width": 566,
  "boxes": [
    { "n": 1, "rect": [540, 132, 624, 216], "color": "red", "width": 3 },
    { "n": 1, "rect": [532, 124, 632, 224], "color": "red", "dashed": true, "width": 2, "badge": false },
    { "n": 2, "rect": [44, 146, 330, 176], "color": "orange", "width": 3 },
    { "n": 3, "rect": [44, 236, 190, 266], "color": "orange", "width": 3 },
    { "n": 4, "rect": [44, 206, 210, 236], "color": "green", "width": 2, "badge": false }
  ],
  "checks": [[220, 221]],
  "items": [
    { "n": 1, "color": "red", "title": "QR code: content and size", "detail": "Checklist item 2: real URL, ≥20×20 mm, verify with two scanners." },
    { "n": 2, "color": "orange", "title": "Input rating incomplete", "detail": "Checklist item 1: rated current is missing - add e.g. 1.5 A." },
    { "n": 3, "color": "orange", "title": "Country of origin", "detail": "Checklist item 4: confirm the exact country wording." },
    { "n": 4, "color": "green", "title": "Serial number format", "detail": "Checklist item 3: YYYY-NNNNN matches the traceability record." }
  ],
  "summary": [
    { "text": "1. Fix the hard issue first: the QR code.", "color": "red" },
    { "text": "2. Then verify rated current and country of origin.", "color": "orange" },
    { "text": "3. Serial number is already compliant.", "color": "green" }
  ]
}
```
