// Library entry: everything the CLI can do, callable from TypeScript/JavaScript.

export { renderAnnotation, SpecValidationError, type OutputFormat, type RenderOptions, type RenderResult } from "./annotate.js";
export { inspectImage, formatInspect, type Band, type InspectOptions, type InspectResult } from "./inspect.js";
export { cropImage, type CropOptions, type CropResult } from "./crop.js";
export { badgeCenter, validateSpec, type AnnotationSpec, type BoxSpec, type CheckSpec, type ImageSize, type ItemSpec, type SpecIssue, type SpecValidation, type SummarySpec } from "./spec.js";
export { wrapText, type MeasurableContext } from "./text.js";
export { isKnownColor, NAMED_COLORS, parseColor, toHex, type ColorSpec, type RGB } from "./colors.js";
export { font, fontWarning, initFonts, type FontOptions } from "./fonts.js";
