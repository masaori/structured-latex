/**
 * LaTeX output: turns a diagram node into a TikZ picture.
 *
 * Coordinates are used exactly as computed by `renderers/diagram/layout.ts` (the same coordinates as the HTML renderer).
 * Only the scale that maps the abstract unit to pt is decided here. When shrinking to fit the type area,
 * the font size is shrunk by the same factor (so it looks the same as in HTML, where the diagram and text shrink together).
 *
 * Box titles are wrapped with balanced line lengths (`\sldiagramlabel` in `DIAGRAM_TIKZ_PREAMBLE`).
 * Japanese text can break between any two characters, so filling to the full width can leave only one or two characters on the last line.
 * This is to look the same as `text-wrap: balance` on the HTML side.
 * Line alignment uses infinitely stretchable glue (`\centering`, `flush left`). TikZ's `center`
 * evens out lines with finite stretch, so it also widens the inter-character spacing of Japanese text (xeCJK's stretchable space) and scatters the characters.
 *
 * The consumer's preamble needs `\usepackage{tikz}` and `DIAGRAM_TIKZ_PREAMBLE`. No TikZ libraries are used
 * (arrowheads are just filled triangles computed by the geometry, so no differences in drawing style are introduced).
 *
 * How to turn title content (running text, math) into LaTeX is supplied by the consumer (the project owns how running text is escaped).
 */

import type { DiagramLabelNode } from '../../domain-model/structured-text/node.ts'
import type { DiagramLayout, Point } from '../diagram/layout.ts'

/**
 * Definitions to put in the preamble. `\sldiagramlabel{max line width}{title}` keeps the title as is if it fits on one line;
 * otherwise it wraps it centered, with the line width set to "natural width divided by the needed number of lines + one character".
 */
export const DIAGRAM_TIKZ_PREAMBLE = String.raw`\newlength{\sldiagramnatural}
\newlength{\sldiagrammax}
\newlength{\sldiagramtarget}
\newcommand{\sldiagramlabel}[2]{%
  \setlength{\sldiagrammax}{#1}%
  \settowidth{\sldiagramnatural}{#2}%
  \ifdim\sldiagramnatural>\sldiagrammax
    % lines = ceil(natural width / max). \numexpr division rounds to nearest, so (2a+b-2)/(2b) is used to round up.
    \setlength{\sldiagramtarget}{\dimexpr\sldiagramnatural/\numexpr(2*\sldiagramnatural+\sldiagrammax-2)/(2*\sldiagrammax)\relax+1em\relax}%
    \ifdim\sldiagramtarget>\sldiagrammax\setlength{\sldiagramtarget}{\sldiagrammax}\fi
  \else
    \setlength{\sldiagramtarget}{\sldiagramnatural}%
  \fi
  \parbox{\sldiagramtarget}{\centering #2}%
}`

const format = (value: number): string => String(Math.round(value * 100) / 100)

const coordinate = (point: Point): string => `(${format(point.x)},${format(point.y)})`

/**
 * Turns a diagram into a string containing a `tikzpicture` environment.
 *
 * @param renderLabel Function that turns a title's node sequence into LaTeX.
 * @param options.maxWidthPt Maximum width of the picture (pt).
 * @param options.maxHeightPt Maximum height of the picture (pt). One abstract unit is 1pt; the picture is shrunk only when its width or height exceeds the maximum.
 */
export const renderDiagramTikz = (
  layout: DiagramLayout,
  renderLabel: (title: readonly DiagramLabelNode[]) => string,
  options: { maxWidthPt: number; maxHeightPt: number },
): string => {
  const { metrics } = layout
  const unit = Math.min(1, options.maxWidthPt / layout.width, options.maxHeightPt / layout.height)
  const pt = (value: number): string => `${format(value * unit)}pt`
  const fontOf = (size: number): string =>
    `\\fontsize{${format(size * unit)}}{${format(size * unit * 1.3)}}\\selectfont`

  const lines: string[] = [
    `\\begin{tikzpicture}[x=${format(unit)}pt,y=-${format(unit)}pt,line width=0.6pt]`,
  ]
  for (const group of layout.groups) {
    const { frame, titleRect } = group
    lines.push(
      `\\filldraw[draw=black!45,fill=black!4,dashed,rounded corners=${pt(metrics.groupPadding / 2)}] ` +
        `${coordinate(frame)} rectangle ${coordinate({ x: frame.x + frame.width, y: frame.y + frame.height })};`,
      `\\node[anchor=west,inner sep=0pt,text width=${pt(titleRect.width)},align=flush left,` +
        `font=${fontOf(metrics.groupTitleFontSize)}\\bfseries,text=black!65] ` +
        `at ${coordinate({ x: titleRect.x, y: titleRect.y + titleRect.height / 2 })} {${renderLabel(group.title)}};`,
    )
  }
  for (const box of layout.boxes) {
    const { rect, textRect } = box
    lines.push(
      `\\filldraw[fill=white,rounded corners=${pt(3)}] ${coordinate(rect)} rectangle ` +
        `${coordinate({ x: rect.x + rect.width, y: rect.y + rect.height })};`,
      `\\node[anchor=center,inner sep=0pt,font=${fontOf(metrics.labelFontSize)}] ` +
        `at ${coordinate({ x: textRect.x + textRect.width / 2, y: textRect.y + textRect.height / 2 })} ` +
        `{\\sldiagramlabel{${pt(textRect.width)}}{${renderLabel(box.title)}}};`,
    )
  }
  for (const edge of layout.edges) {
    lines.push(
      `\\draw ${edge.shaft.map(coordinate).join(' -- ')};`,
      `\\fill ${edge.head.map(coordinate).join(' -- ')} -- cycle;`,
    )
  }
  lines.push('\\end{tikzpicture}')
  return lines.join('\n')
}
