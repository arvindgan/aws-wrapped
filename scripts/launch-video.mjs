/**
 * Record the demo cut, frame by frame. Use only local, fictional data and
 * app assets. A virtual clock keeps shot lengths independent of render speed.
 * Requires the Playwright Chromium installed by npm run browsers, plus FFmpeg.
 */
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFile, mkdir } from 'node:fs/promises'
import { makePreview, app } from './preview-browser.mjs'

const proof = process.argv.includes('--proof')
const fps = 30
const output = 'release/AWS-Wrapped-preview.mp4'
const sourceCard =
  'data:image/png;base64,' +
  (await readFile('release/social/card-post-personality.png')).toString('base64')
const shots = [
  ['home', 2],
  ['welcome', 2],
  ['intro', 2],
  ['guess', 2],
  ['top', 3],
  ['spend', 2],
  ['peak', 2],
  ['region', 2],
  ['lambda', 2],
  ['trail', 2],
  ['roast', 3],
  ['personality', 3],
  ['share', 2],
  ['outro', 3],
]
const videoSeconds = shots.reduce((total, [, seconds]) => total + seconds, 0)
const chapterLabels = {
  guess: 'Quick guess',
  spend: 'The monthly mix',
  peak: 'Peak day',
  region: 'Home region',
  lambda: 'AWS Lambda',
  trail: 'CloudTrail · Recent activity',
  roast: 'A gentle roast',
  personality: 'Your cloud personality',
}
const settings = {
  viewport: { width: 405, height: 720 },
  deviceScaleFactor: proof ? 1 : 8 / 3,
  reducedMotion: 'no-preference',
}
await mkdir('artifacts/proof', { recursive: true })
const style = `
  *,*::after,*::before{animation-play-state:paused!important;transition:none!important}
  .story .source-text::before{content:"AWS Wrapped  ·  "}
  .story .source-text{white-space:nowrap}
  .tap-pulse{position:fixed;z-index:99;pointer-events:none;box-shadow:0 0 0 3px rgba(0,0,0,.45);border:3px solid white;border-radius:50%;width:35px;height:35px;opacity:0;background:#fff6}
  .trailer-end{width:100vw;height:100svh;display:grid;align-content:center;justify-items:center;position:relative;overflow:hidden;text-align:center;background:var(--lavender);color:var(--night);isolation:isolate}
  .trailer-end .eyebrow{margin:0 0 12px;font:700 12px var(--mono);letter-spacing:.08em;color:var(--night)}
  .trailer-end h1{font-size:44px;line-height:.94;letter-spacing:-.048em;font-variation-settings:'wdth' 81}
  .trailer-end .card{border:2px solid var(--night);box-shadow:7px 9px var(--night);width:256px;border-radius:16px;margin-block:21px 31px;animation:reveal-card .6s cubic-bezier(.16,.78,.28,1.23) both}
  .trailer-end .signature{display:grid;gap:1px;justify-items:center;font-size:15px;font-weight:610;letter-spacing:-.018em}
  .trailer-end .signature strong{font:700 18px var(--mono);letter-spacing:-.02em}
  .trailer-end::before,.trailer-end::after{content:'✦';position:absolute;font-size:98px;line-height:1;top:23%;left:6px;color:var(--paper);z-index:-1;animation:shimmer 2s ease-in-out infinite}
  .trailer-end::after{color:var(--green);top:57%;left:auto;right:-10px;font-size:121px;animation-delay:-1s}
  @keyframes reveal-card{0%{transform:scale(.59) rotate(14deg);opacity:0}100%{transform:scale(1) rotate(-4deg);opacity:1}}
  @keyframes shimmer{0%,100%{transform:rotate(-10deg) scale(.8)}50%{transform:rotate(9deg) scale(1.05)}}
`

// SVG in <img> animates on a separate timeline. Inline the exact bundled art
// on the recording surface so the clock can seek each animation deterministically.
async function prepare(page, scene) {
  const press = async (locator) => locator.evaluate((el) => el.click())
  if (scene === 'welcome') await press(page.getByRole('button', { name: 'Try demo', exact: true }))
  else if (scene === 'intro')
    await press(page.getByRole('button', { name: 'Start my Wrapped', exact: true }))
  else if (scene === 'top')
    await press(page.locator('.guess-list button').filter({ hasText: 'CloudWatch' }))
  else if (scene === 'share') {
    await press(page.locator('.share-cta'))
    await page.locator('.card-preview img').waitFor()
  } else if (scene === 'outro') {
    await page.evaluate((src) => {
      const signature = document.querySelector('.credit').textContent
      const credit = document.querySelector('.credit a').textContent
      const content = document.createElement('main')
      content.className = 'trailer-end'
      content.innerHTML =
        '<div class="eyebrow">TRY IT AT AWSWRAPPED.COM</div><h1>What’s your cloud<br>personality?</h1><img class="card" alt=""><div class="signature"><span></span><strong></strong></div>'
      content.querySelector('.card').src = src
      content.querySelector('.signature span').textContent = signature.replace(credit, '')
      content.querySelector('.signature strong').textContent = credit
      document.body.replaceChildren(content)
    }, sourceCard)
  } else if (scene !== 'home') {
    const label = chapterLabels[scene]
    if (!label) throw new Error('Missing chapter navigation for ' + scene)
    await press(page.getByRole('button', { name: 'Go to ' + label, exact: true }))
  }
  if (!['home', 'share', 'outro'].includes(scene)) {
    const active = await page.locator('[data-scene]').getAttribute('data-scene')
    if (active !== scene) throw Error('Unexpected scene ' + active + ' at ' + scene)
  }
  await page.evaluate(async (scene) => {
    await document.fonts.ready
    await Promise.all([...document.images].map((img) => img.decode()))
    const selector =
      scene === 'home'
        ? '.hero .primary'
        : scene === 'welcome'
          ? '[data-scene="welcome"] button'
          : scene === 'guess'
            ? '.guess-list button'
            : scene === 'personality'
              ? '.share-cta'
              : null
    const target = selector
      ? Array.from(document.querySelectorAll(selector)).find(
          (el) => scene !== 'guess' || el.textContent.includes('CloudWatch'),
        )
      : null
    document.querySelector('.tap-pulse')?.remove()
    if (target) {
      const ring = document.createElement('div')
      ring.className = 'tap-pulse'
      document.body.append(ring)
      window.pulseTarget = target
    }
    const image = document.querySelector('.hero-art img, .stage-visual img')
    if (image && image.src.startsWith('data:image/svg+xml')) {
      const raw = decodeURIComponent(image.src.slice(image.src.indexOf(',') + 1))
      const svg = new DOMParser().parseFromString(raw, 'image/svg+xml').documentElement
      if (svg.localName !== 'svg') throw Error('Could not decode scene artwork')
      const css = getComputedStyle(image)
      Object.assign(svg.style, {
        display: 'block',
        width: css.width,
        height: css.height,
        animation: css.animation,
      })
      image.replaceWith(svg)
    }
    if (document.documentElement.scrollHeight > 721) throw new Error('Scene is cropped ' + scene)
    window.previewMotion = document.getAnimations().map((anim) => {
      anim.pause()
      return anim
    })
  }, scene)
}

async function seek(page, scene, ms, duration) {
  await page.evaluate(
    ({ scene, ms, duration }) => {
      for (const animation of window.previewMotion)
        animation.currentTime = ms + (scene === 'home' ? 950 : 0)
      const progress = document.querySelector('.seek .current i')
      if (progress)
        progress.style.transform =
          'scaleX(' +
          (['guess', 'personality', 'share'].includes(scene)
            ? 1
            : Math.min(1, 0.04 + ms / duration)) +
          ')'
      const ring = document.querySelector('.tap-pulse')
      if (ring) {
        const rect = window.pulseTarget.getBoundingClientRect()
        ring.style.left = rect.right - rect.width * 0.22 - 17.5 + 'px'
        ring.style.top = rect.top + rect.height / 2 - 17.5 + 'px'
        const a = Math.max(0, Math.min(1, 1 - (duration - ms) / 360))
        ring.style.opacity = String(Math.sin(Math.PI * a))
        ring.style.transform = 'scale(' + (0.34 + 1.3 * a) + ')'
      }
      const image = document.querySelector('.trailer-end .card')
      if (image && ms >= 600)
        image.style.translate = '0 ' + 5 * Math.sin(((ms - 600) * Math.PI) / 1000) + 'px'
    },
    { scene, ms, duration },
  )
}

await makePreview(settings, async (page) => {
  await page.clock.install({ time: new Date('2026-12-20T12:00:00Z') })
  await page.clock.pauseAt(new Date('2026-12-20T12:00:02Z'))
  await page.goto(app)
  await page.addStyleTag({ content: style })
  await page.getByRole('button', { name: 'Sound off' }).click()
  await page.getByRole('button', { name: 'Sound on' }).waitFor()
  await page.mouse.move(1, 1)
  const encoder = proof
    ? null
    : spawn(
        'ffmpeg',
        [
          '-v',
          'error',
          '-y',
          '-f',
          'image2pipe',
          '-framerate',
          String(fps),
          '-i',
          'pipe:0',
          '-i',
          'src/assets/airtime.mp3',
          '-map',
          '0:v',
          '-map',
          '1:a',
          '-t',
          String(videoSeconds),
          '-vf',
          'scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p',
          '-c:v',
          'libx264',
          '-threads',
          '4',
          '-preset',
          'medium',
          '-crf',
          '17',
          '-color_primaries',
          'bt709',
          '-color_trc',
          'bt709',
          '-colorspace',
          'bt709',
          '-movflags',
          '+faststart',
          '-af',
          'afade=t=out:st=' + (videoSeconds - 0.76).toFixed(2) + ':d=0.76',
          '-c:a',
          'aac',
          '-b:a',
          '192k',
          '-metadata',
          'title=AWS Wrapped · Demo',
          '-metadata',
          'artist=Arvind Ganesh',
          output,
        ],
        { stdio: ['pipe', 'ignore', 'inherit'] },
      )
  const finished = encoder ? once(encoder, 'close') : undefined
  let frameNumber = 0
  try {
    for (const [index, [scene, seconds]] of shots.entries()) {
      await prepare(page, scene)
      console.log(scene + ' · ' + seconds + 's')
      const duration = seconds * 1000
      let previous = 0
      for (let frame = 0; frame < seconds * fps; frame++) {
        if (proof && frame !== Math.floor(seconds * fps * 0.66)) continue
        const ms = Math.round((frame * 1000) / fps)
        if (ms > previous) await page.clock.runFor(ms - previous)
        previous = ms
        await seek(page, scene, ms, duration)
        if (proof) {
          await page.screenshot({
            path: 'artifacts/proof/' + String(index).padStart(2, '0') + '-' + scene + '.png',
          })
        } else {
          const image = await page.screenshot({ type: 'png', animations: 'allow' })
          if (!encoder.stdin.write(image)) await once(encoder.stdin, 'drain')
          frameNumber++
        }
      }
    }
  } finally {
    encoder?.stdin.end()
  }
  if (finished) {
    const [exit] = await finished
    if (exit !== 0 || frameNumber !== videoSeconds * fps) throw Error('Incomplete video render.')
    console.log('Saved ' + output)
  }
})
