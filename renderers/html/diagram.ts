/**
 * Default UI for static HTML: drawing diagram nodes.
 *
 * Coordinates are used exactly as computed by `renderers/diagram/layout.ts` and are not decided here
 * (so they match the LaTeX renderer). Everything is assembled at generation time, so nothing depends on JavaScript at view time.
 *
 * How it is drawn:
 *   - Groups, box outlines, and edges are drawn in SVG. `viewBox` makes it shrink to fit the width, so even at smartphone width
 *     the whole diagram is scaled down to fit.
 *   - Box and group titles are placed in HTML elements overlaid on the SVG (positioned as fractions of the diagram size).
 *     Font size is proportional to the container width (`cqw`), so text shrinks together with the diagram.
 *     Titles are not put in an SVG `foreignObject` because WebKit (Safari on iOS) has a bug where it does not draw
 *     `position: relative` elements inside a `foreignObject` at the correct position, and KaTeX typesetting
 *     relies on that property.
 *
 * How to turn title content (running text, math) into HTML is supplied by the consumer (math typesetting differs per renderer).
 */

import type { DiagramLabelNode } from '../../domain-model/structured-text/node.ts'
import type { DiagramLayout, Point, Rect } from '../diagram/layout.ts'

const format = (value: number): string => String(Math.round(value * 100) / 100)

const pointsOf = (points: readonly Point[]): string =>
  points.map((point) => `${format(point.x)},${format(point.y)}`).join(' ')

const percentBox = (rect: Rect, layout: DiagramLayout): string =>
  `left:${format((rect.x / layout.width) * 100)}%;` +
  `top:${format((rect.y / layout.height) * 100)}%;` +
  `width:${format((rect.width / layout.width) * 100)}%;` +
  `height:${format((rect.height / layout.height) * 100)}%`

/**
 * Turns a diagram into an HTML fragment.
 *
 * @param renderLabel Function that turns a title's node sequence into HTML. The return value must be safe as HTML.
 */
export const renderDiagramHtml = (
  layout: DiagramLayout,
  renderLabel: (title: readonly DiagramLabelNode[]) => string,
): string => {
  const { metrics } = layout
  const labelSize = format((metrics.labelFontSize / layout.width) * 100)
  const groupTitleSize = format((metrics.groupTitleFontSize / layout.width) * 100)
  const radius = format(metrics.groupPadding / 2)

  const frames = layout.groups
    .map(
      (group) =>
        `<rect class="sl-diagram__frame" x="${format(group.frame.x)}" y="${format(group.frame.y)}" ` +
        `width="${format(group.frame.width)}" height="${format(group.frame.height)}" rx="${radius}"/>`,
    )
    .join('')
  const boxes = layout.boxes
    .map(
      (box) =>
        `<rect class="sl-diagram__box" x="${format(box.rect.x)}" y="${format(box.rect.y)}" ` +
        `width="${format(box.rect.width)}" height="${format(box.rect.height)}" rx="3"/>`,
    )
    .join('')
  const edges = layout.edges
    .map(
      (edge) =>
        `<polyline class="sl-diagram__edge" points="${pointsOf(edge.shaft)}"/>` +
        `<polygon class="sl-diagram__arrow" points="${pointsOf(edge.head)}"/>`,
    )
    .join('')
  const groupTitles = layout.groups
    .map(
      (group) =>
        `<div class="sl-diagram__label sl-diagram__group-title" style="${percentBox(group.titleRect, layout)}">` +
        `<span>${renderLabel(group.title)}</span></div>`,
    )
    .join('')
  const boxTitles = layout.boxes
    .map(
      (box) =>
        `<div class="sl-diagram__label sl-diagram__box-title" style="${percentBox(box.textRect, layout)}">` +
        `<span>${renderLabel(box.title)}</span></div>`,
    )
    .join('')

  return (
    `<div class="sl-diagram" style="max-width:${format(layout.width)}px;` +
    `aspect-ratio:${format(layout.width)} / ${format(layout.height)};` +
    `--sl-diagram-label-size:${labelSize}cqw;--sl-diagram-group-title-size:${groupTitleSize}cqw">` +
    `<svg class="sl-diagram__lines" viewBox="0 0 ${format(layout.width)} ${format(layout.height)}" ` +
    `aria-hidden="true" focusable="false">${frames}${boxes}${edges}</svg>` +
    `${groupTitles}${boxTitles}</div>`
  )
}

/** Default appearance of diagrams. Colors use the consumer's theme variables when present. */
export const DIAGRAM_CSS = String.raw`
.sl-diagram { position:relative; width:100%; margin:8px auto; container-type:inline-size; }
.sl-diagram__lines { position:absolute; inset:0; width:100%; height:100%; overflow:visible; }
.sl-diagram__frame { fill:var(--panel,#f7f7f7); stroke:var(--muted,#888); stroke-width:1;
  stroke-dasharray:4 3; vector-effect:non-scaling-stroke; }
.sl-diagram__box { fill:var(--bg,#fff); stroke:var(--fg,#1a1a1a); stroke-width:1.1;
  vector-effect:non-scaling-stroke; }
.sl-diagram__edge { fill:none; stroke:var(--fg,#1a1a1a); stroke-width:1.1;
  vector-effect:non-scaling-stroke; }
.sl-diagram__arrow { fill:var(--fg,#1a1a1a); stroke:none; }
.sl-diagram__label { position:absolute; display:flex; align-items:center; line-height:1.3;
  overflow-wrap:anywhere; }
.sl-diagram__box-title { justify-content:center; text-align:center; text-wrap:balance;
  font-size:var(--sl-diagram-label-size); }
.sl-diagram__group-title { justify-content:flex-start; text-align:left; font-weight:700;
  color:var(--muted,#666); font-size:var(--sl-diagram-group-title-size); white-space:nowrap; }
@supports not (font-size:1cqw) {
  .sl-diagram__box-title { font-size:13px; }
  .sl-diagram__group-title { font-size:12px; }
}
`
