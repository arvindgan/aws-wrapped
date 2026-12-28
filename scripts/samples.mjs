import { makePreview } from './preview-browser.mjs'
import { copyFile } from 'node:fs/promises'

await makePreview({}, async (page) => {
  const capture = async (path) => {
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all([...document.images].map((im) => im.decode()))
    })
    await page.screenshot({ path, fullPage: true })
  }
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [390, 844],
    [360, 640],
  ]) {
    await page.setViewportSize({ width, height })
    await capture('artifacts/home-' + width + '.png')
  }
  await copyFile('artifacts/home-1440.png', 'docs/images/aws-wrapped.png')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Try demo' }).click()
  const photos = []
  await page.locator('[data-scene="welcome"]').waitFor()
  const count = await page.locator('.seek button').count()
  if (count < 16) throw new Error('Expected the full demo chapter set')
  for (let i = 0; i < count; i++) {
    const scene = await page.locator('[data-scene]').getAttribute('data-scene')
    const path = 'artifacts/390-' + i + '-' + scene + '.png'
    await capture(path)
    if (['intro', 'top', 'spend', 'personality'].includes(scene))
      photos.push('data:image/png;base64,' + (await page.screenshot()).toString('base64'))
    if (scene === 'guess')
      await page.locator('.guess-list button').filter({ hasText: 'CloudWatch' }).click()
    else if (i < count - 1) await page.keyboard.press('ArrowRight')
  }
  await page.locator('[data-scene="personality"]').waitFor()
  await page.getByRole('button', { name: 'Get my share card' }).click()
  const choice = page.getByLabel('Card', { exact: true })
  const preview = page.locator('.card-preview img')
  const options = await choice
    .locator('option')
    .evaluateAll((list) => list.map((option) => option.value))
  for (const format of ['post', 'story']) {
    await page.getByRole('button', { name: format === 'post' ? 'Post 4:5' : 'Story 9:16' }).click()
    for (const id of options) {
      await choice.selectOption(id)
      await preview.waitFor()
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Download PNG' }).click(),
      ])
      const file = 'card-' + format + '-' + id + '.png'
      await download.saveAs('artifacts/' + file)
      await copyFile('artifacts/' + file, 'release/social/' + file)
    }
  }
  // A strip of real screens for the README, kept separate from private reports.
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 390 * photos.length + 8 * (photos.length - 1), height: 844 })
  await page.evaluate(async (photos) => {
    document.body.replaceChildren()
    document.body.style.cssText = 'display:flex;gap:8px;background:#100f16'
    for (const src of photos) {
      const image = new Image(390, 844)
      image.src = src
      document.body.append(image)
      await image.decode()
    }
  }, photos)
  await page.screenshot({ path: 'docs/images/recap.png' })
  console.log('Saved two README previews and ' + options.length * 2 + ' demo images.')
})

// A landscape link preview, made from the same type, credit and dancing cloud.
await makePreview({ viewport: { width: 1200, height: 630 } }, async (page) => {
  await page.addStyleTag({
    content: `
    .cover{display:grid;isolation:isolate;position:relative;background:radial-gradient(ellipse at 81% 42%,#211933,transparent 59%),var(--night);height:630px;width:1200px;overflow:hidden;padding:50px 66px}
    .cover .brand{font-size:34px;align-self:start;gap:15px}
    .cover .brand img{width:61px;height:auto}
    .cover h1{font:900 99px/.95 var(--display);font-variation-settings:'wdth' 82;letter-spacing:-.038em;word-spacing:.036em;margin-left:-3px;align-self:center}
    .cover h1 span{color:var(--orange)}
    .cover .headliner{position:absolute;right:29px;top:45px;width:575px;height:auto;z-index:-1}
    .cover .credit{font-size:21px;gap:18px;justify-self:start;align-self:end}
    .cover .credit svg{width:18px;height:18px}
    .cover .credit a{gap:9px}
  `,
  })
  await page.evaluate(async () => {
    const poster = document.createElement('div')
    poster.className = 'cover'
    const title = document.createElement('h1')
    title.innerHTML = 'What’s your<br>cloud<br><span>personality?</span>'
    poster.append(
      document.querySelector('.brand'),
      title,
      document.querySelector('.credit'),
      document.querySelector('.headliner'),
    )
    document.body.replaceChildren(poster)
    await document.fonts.ready
    await Promise.all([...document.images].map((im) => im.decode()))
  })
  await page.screenshot({ path: 'docs/images/social-preview.png' })
  await copyFile('docs/images/social-preview.png', 'release/social/AWS-Wrapped-cover.png')
  await copyFile('docs/images/social-preview.png', 'dist/web/social-preview.png')
})
