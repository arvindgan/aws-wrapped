import { creator } from '../core/author'
import { publicShareHost, type PublicCard } from '../core/share'
import { paint } from '../core/stories'
import { artwork } from './graphics'
import { logoSrc, stillSrc } from './shared'

type Context = CanvasRenderingContext2D
export type Format = 'post' | 'story'
const cream = '#fff7ea',
  ink = '#16121f',
  orange = '#ff913e',
  purple = '#bba5ff'
const titles = 'Archivo',
  body = '"DM Sans"',
  mono = '"Space Mono"'
function rounded(
  ctx: Context,
  x: number,
  y: number,
  width: number,
  height: number,
  r: number,
  color: string,
) {
  ctx.beginPath()
  ctx.roundRect(x, y, width, height, Math.min(r, width / 2, height / 2))
  ctx.fillStyle = color
  ctx.fill()
}
function font(ctx: Context, size: number, family: string, weight: number) {
  ctx.font = weight + ' ' + size + 'px ' + family + ', sans-serif'
  if ('letterSpacing' in ctx)
    ctx.letterSpacing =
      (family === titles ? -0.038 * size : family === mono ? 0.055 * size : -0.018 * size) + 'px'
}
function print(
  ctx: Context,
  text: string,
  x: number,
  y: number,
  size: number,
  maxWidth: number,
  color: string,
  opts: { family?: string; weight?: number; align?: CanvasTextAlign } = {},
) {
  const { family = titles, weight = 900, align = 'center' } = opts
  font(ctx, size, family, weight)
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.fillStyle = color
  const width = ctx.measureText(text).width
  if (width > maxWidth * 1.23)
    font(ctx, Math.max(22, (size * maxWidth * 1.23) / width), family, weight)
  ctx.fillText(text, x, y, maxWidth)
}
function paragraph(
  ctx: Context,
  text: string,
  center: number,
  maxWidth: number,
  maxHeight: number,
  maxSize: number,
  color: string,
  bold = false,
) {
  const family = bold ? titles : body,
    weight = bold ? 840 : 600
  let size = maxSize
  let lines: string[] = []
  let step = 0
  while (size >= 22) {
    font(ctx, size, family, weight)
    lines = []
    let line = ''
    for (const word of text.split(' ')) {
      if (line && ctx.measureText(line + ' ' + word).width > maxWidth) {
        lines.push(line)
        line = word
      } else line = line ? line + ' ' + word : word
    }
    if (line) lines.push(line)
    step = size * (bold ? 1.04 : 1.18)
    if (lines.length * step <= maxHeight) break
    size -= 2
  }
  lines.forEach((line, i) =>
    print(ctx, line, 540, center + (i - (lines.length - 1) / 2) * step, size, maxWidth, color, {
      family,
      weight,
    }),
  )
}
async function raster(src: string) {
  const img = new Image()
  img.src = src
  await img.decode()
  return img
}

export async function paintCard(card: PublicCard, format: Format) {
  const canvas = document.createElement('canvas')
  const tall = format === 'story'
  const height = tall ? 1920 : 1350
  canvas.width = 1080
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw new Error('Your browser could not create this image.')
  const hero = card.id === 'personality'
  const dark = card.tone === 'midnight'
  const fg = dark ? cream : ink,
    accent = dark ? orange : ink
  const picture = hero ? stillSrc : artwork(card.id)
  const [logo, art] = await Promise.all([
    raster(logoSrc),
    picture ? raster(picture) : Promise.resolve(null),
    document.fonts.load('900 128px Archivo'),
    document.fonts.load('600 48px "DM Sans"'),
    document.fonts.load('700 32px "Space Mono"'),
    document.fonts.ready,
  ])
  ctx.fillStyle = paint[card.tone]
  ctx.fillRect(0, 0, 1080, height)
  const top = tall ? 138 : 76
  if (!dark) rounded(ctx, 55, top - 34, 84, 68, 19, ink)
  ctx.drawImage(logo, 62, top - 29, 70, 58)
  print(ctx, 'AWS Wrapped', 154, top + 1, 44, 454, fg, { align: 'left' })
  if (card.demo)
    print(ctx, 'DEMO', 1018, top + 1, 31, 180, fg, {
      family: mono,
      weight: 700,
      align: 'right',
    })
  const bottom = height - (tall ? 143 : 67)
  const withCosts = !!card.total
  const labelY = tall ? 275 : 188
  print(ctx, card.label.toUpperCase(), 540, labelY, 30, 950, dark ? purple : ink, {
    family: mono,
    weight: 700,
  })
  const titleY = labelY + (tall ? 151 : 104)
  const small = card.title.length > 8
  const titleSize =
    hero || small
      ? tall
        ? 138
        : 122
      : card.title.length < 6
        ? tall
          ? 245
          : 180
        : tall
          ? 185
          : 149
  print(ctx, card.title, 540, titleY, titleSize, 959, accent)
  if (hero) {
    const imageCenter = tall ? 890 : 622
    const scale = tall ? 818 : 554
    ctx.drawImage(
      art!,
      540 - scale / 2,
      imageCenter - (scale * 680) / 1400,
      scale,
      (scale * 680) / 700,
    )
    paragraph(ctx, card.description, tall ? 1351 : 935, 918, tall ? 130 : 96, tall ? 49 : 43, cream)
    const start = tall ? 1464 : 1020,
      boxHeight = tall ? 203 : 178
    if (card.coverage)
      print(ctx, card.coverage, 540, tall ? 1718 : 1233, 28, 915, cream, {
        family: body,
        weight: 600,
      })
    const width = 960 / card.values.length
    rounded(ctx, 60, start, 960, boxHeight, 34, purple)
    card.values.forEach((item, i) => {
      const x = 60 + width * (i + 0.5)
      print(ctx, item.label.toUpperCase(), x, start + boxHeight * 0.31, 23, width - 32, ink, {
        family: mono,
        weight: 700,
      })
      print(ctx, item.value, x, start + boxHeight * 0.645, 54, width - 43, ink)
      if (i > 0) rounded(ctx, 60 + width * i, start + 41, 2, boxHeight - 82, 1, '#16121f55')
    })
  } else {
    const messageY = tall ? 675 : 470
    if (card.caption)
      paragraph(ctx, card.caption, messageY, 937, tall ? 207 : 151, tall ? 79 : 67, fg, true)
    const center = tall ? 1158 : 814
    if (art) {
      const size = tall ? 794 : 560
      ctx.drawImage(art, 540 - size / 2, center - (size * 580) / 1200, size, (size * 580) / 600)
    } else if (card.columns) {
      const dist = tall ? 139 : 97
      card.columns.forEach((col, i) => {
        const y = center + (i - (card.columns!.length - 1) / 2) * dist
        print(ctx, '0' + (i + 1), 88, y - 12, 31, 62, fg, {
          family: mono,
          weight: 700,
          align: 'left',
        })
        print(ctx, col.name, 175, y - 14, tall ? 62 : 53, 595, fg, { align: 'left' })
        print(ctx, col.ratio, 990, y - 10, 36, 185, fg, {
          family: mono,
          weight: 700,
          align: 'right',
        })
        rounded(ctx, 175, y + 32, 814, 17, 9, '#16121f33')
        rounded(ctx, 175, y + 32, Math.max(8, 814 * col.fraction), 17, 9, ink)
      })
    } else if (card.months) {
      const bars = card.months
      const barH = tall ? 562 : 384
      const minVal = Math.max(...bars.map((m) => m.negative))
      const baseline = center + (0.5 - minVal) * barH - 24
      bars.forEach((m, i) => {
        const x = 85 + i * 77
        rounded(ctx, x, center - barH / 2 - 24, 58, barH, 29, '#ffffff1f')
        if (!m.missing && (m.positive > 0 || m.negative > 0)) {
          const h = Math.max(6, (m.positive + m.negative) * barH)
          rounded(
            ctx,
            x,
            Math.min(baseline - (m.negative > 0 ? 0 : h), center + barH / 2 - 24 - h),
            58,
            h,
            29,
            m.highlight ? orange : m.negative ? paint.pop : purple,
          )
        }
        print(ctx, m.name, x + 29, center + barH / 2 + 26, 28, 55, m.highlight ? orange : fg, {
          family: mono,
          weight: 700,
        })
      })
    }
    if (card.description)
      paragraph(
        ctx,
        card.description,
        tall ? 1625 : 1162,
        939,
        tall ? 160 : 125,
        tall ? 50 : 42,
        fg,
      )
  }
  const footer = fg
  const left = 'Made by ' + creator.name + '  ·  ' + creator.handle
  print(ctx, publicShareHost, 64, bottom, 36, withCosts ? 528 : 768, footer, {
    weight: 800,
    align: 'left',
  })
  print(ctx, left, 64, bottom + 34, 20, 930, footer, {
    family: mono,
    weight: 700,
    align: 'left',
  })
  if (withCosts)
    print(ctx, 'NET  ' + card.total!, 1016, bottom, 30, 395, fg, {
      family: mono,
      weight: 700,
      align: 'right',
    })
  else {
    ;[16, 34, 25, 52, 30, 42, 22, 13].forEach((n, i) =>
      rounded(ctx, 874 + i * 19, bottom - n / 2, 10, n, 5, dark ? orange : ink),
    )
  }
  return canvas
}

export function asPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('PNG unavailable.'))),
      'image/png',
    ),
  )
}
