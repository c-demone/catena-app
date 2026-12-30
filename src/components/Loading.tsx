// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// The loading screen: the catena mark, its dots pulsing in a wave along the
// strands (the one place the design system lets them move), on the dot grid.
// From catena's static/electron/loading.html.

type Dot = [colour: "cyan" | "dred" | "lred" | "navy", cx: number, cy: number, rx: number, ry: number, delay: number]

const DOTS: Dot[] = [
  ["cyan", 48, 888, 42, 38, -3.53],
  ["cyan", 160, 838, 24, 22, -3.36],
  ["cyan", 248, 764, 18, 16, -3.23],
  ["cyan", 417, 352, 17, 18, -2.98],
  ["cyan", 506, 281, 21, 20, -2.85],
  ["cyan", 608, 222, 26, 24, -2.70],
  ["cyan", 709, 187, 26, 24, -2.55],
  ["cyan", 826, 189, 28, 26, -2.38],
  ["cyan", 937, 230, 32, 32, -2.21],
  ["cyan", 1034, 291, 35, 36, -2.07],
  ["cyan", 1112, 371, 38, 38, -1.96],
  ["cyan", 1184, 462, 41, 42, -1.85],
  ["cyan", 1256, 555, 42, 40, -1.74],
  ["cyan", 1331, 643, 42, 40, -1.63],
  ["cyan", 1397, 728, 44, 44, -1.53],
  ["cyan", 1474, 815, 44, 45, -1.42],
  ["cyan", 1566, 880, 44, 44, -1.28],
  ["dred", 59, 726, 42, 37, -3.51],
  ["dred", 171, 674, 24, 23, -3.35],
  ["dred", 259, 601, 18, 16, -3.22],
  ["dred", 428, 188, 17, 16, -2.97],
  ["dred", 518, 117, 21, 21, -2.83],
  ["dred", 619, 59, 26, 24, -2.68],
  ["dred", 720, 24, 26, 24, -2.53],
  ["dred", 837, 26, 28, 26, -2.36],
  ["dred", 948, 66, 32, 31, -2.20],
  ["dred", 1044, 128, 35, 36, -2.05],
  ["dred", 1123, 209, 38, 37, -1.94],
  ["dred", 1195, 298, 41, 41, -1.83],
  ["dred", 1267, 391, 42, 42, -1.73],
  ["dred", 1342, 480, 42, 40, -1.61],
  ["dred", 1408, 565, 44, 44, -1.52],
  ["dred", 1485, 651, 44, 44, -1.40],
  ["dred", 1577, 716, 44, 45, -1.27],
  ["lred", 40, 72, 40, 38, -2.34],
  ["lred", 135, 135, 40, 38, -2.20],
  ["lred", 218, 220, 40, 37, -2.08],
  ["lred", 283, 308, 42, 37, -1.98],
  ["lred", 355, 401, 40, 38, -1.88],
  ["lred", 428, 494, 42, 37, -1.77],
  ["lred", 509, 578, 38, 36, -1.65],
  ["lred", 585, 657, 37, 35, -1.53],
  ["lred", 676, 725, 32, 28, -1.40],
  ["lred", 790, 763, 32, 28, -1.23],
  ["lred", 907, 768, 25, 23, -1.06],
  ["lred", 1008, 731, 25, 23, -0.91],
  ["lred", 1107, 677, 23, 21, -0.76],
  ["lred", 1194, 608, 18, 16, -0.63],
  ["lred", 1338, 187, 16, 15, -0.42],
  ["lred", 1426, 114, 18, 18, -0.29],
  ["lred", 1528, 58, 25, 23, -0.14],
  ["navy", 49, 228, 40, 38, -2.33],
  ["navy", 143, 291, 41, 38, -2.19],
  ["navy", 227, 376, 40, 38, -2.06],
  ["navy", 292, 464, 42, 37, -1.97],
  ["navy", 364, 557, 40, 38, -1.86],
  ["navy", 437, 651, 42, 37, -1.75],
  ["navy", 518, 734, 38, 35, -1.63],
  ["navy", 593, 814, 37, 35, -1.52],
  ["navy", 685, 882, 32, 28, -1.39],
  ["navy", 799, 919, 32, 28, -1.22],
  ["navy", 916, 925, 26, 23, -1.04],
  ["navy", 1017, 887, 25, 23, -0.89],
  ["navy", 1116, 833, 23, 21, -0.75],
  ["navy", 1203, 764, 18, 16, -0.62],
  ["navy", 1347, 343, 16, 16, -0.41],
  ["navy", 1435, 270, 18, 18, -0.28],
  ["navy", 1536, 214, 25, 24, -0.13],
]

export function Helix({ size = 200, label = "catena" }: { size?: number; label?: string }) {
  return (
    <svg className="helix" width={size} viewBox="-12 -12 1646 984" role="img" aria-label={label}>
      {DOTS.map(([c, cx, cy, rx, ry, delay], i) => (
        <ellipse key={i} className={`d ${c}`} cx={cx} cy={cy} rx={rx} ry={ry} style={{ animationDelay: `${delay}s` }} />
      ))}
    </svg>
  )
}

/** The whole window while the app first connects. */
export function Splash({ status, hint }: { status: string; hint?: string | null }) {
  return (
    <div className="splash" role="status" aria-live="polite">
      <Helix label="catena is starting" />
      <div className="wordmark">catena</div>
      <p className="status">{status}</p>
      {hint && <p className="hint">{hint}</p>}
    </div>
  )
}
