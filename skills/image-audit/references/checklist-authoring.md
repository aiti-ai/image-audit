# Turning a specification into a checklist

The quality of the audit is the quality of the checklist. Do this before looking
at the image details.

## 1. Find the authoritative text

- User-provided document/link first; otherwise repo docs (`docs/<topic>/…`), then the
  official source.
- Record the version/date. Regulations change; cite the version you used.
- If several documents apply (regulation + implementing act + guidance), note which
  one is binding for each item.

## 2. Extract one row per checkable requirement

| Clause id | Requirement (paraphrase) | Normative? | How to check on the image |
|---|---|---|---|
| Annex VI A.10 | QR code must contain required data | yes | QR visible? size? can it be scanned? |
| §4.2 | Rated current next to voltage | yes | text present? |
| §5.1 | Country of origin | yes | exact wording? |

Rules:

- Keep the clause id exact (`Art. 10(2)`, `Annex VI A.10`, `§4.2`, `item 3`).
- Separate requirements from examples, notes and recommendations. Mark `Normative?`
  as no for guidance.
- One row = one checkable thing. Split "label must show X, Y and Z".
- Note thresholds explicitly (2 mm, 20×20 mm, contrast ratio 4.5:1, max 12 characters).
- If a requirement cannot be judged from the image, note how to verify it
  (measure the print, scan the code, read the datasheet) - the conclusion becomes
  ORANGE, not RED.

## 3. Attach the evidence to the finding

Legend detail template:

```
<clause id>: <what the clause requires>. <what is wrong / what to change>.
```

Example: `Annex VI A.10: QR must carry the battery passport URL. Current code is 8×8 mm and not scannable - enlarge to ≥20×20 mm and verify with two scanners.`

## 4. Uncertainty

- Spec not available for an item → mark ORANGE and say what is needed.
- Conflicting sources → put both readings in the detail, ORANGE.
- Unreadable image region → crop/zoom first; if still unreadable, ORANGE and mention it.

## 5. After the review

Keep the checklist next to the annotated image (spec JSON + a markdown table if the
user wants a report). It makes the audit reproducible and lets the user correct one
row without redoing everything.
