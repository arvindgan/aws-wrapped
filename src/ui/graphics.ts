import type { SceneId } from '../core/stories'
import { imageUrl } from './shared'

const ink = '#17131f',
  paper = '#fff8ed',
  lav = '#b69afa',
  green = '#d6fa72',
  orange = '#ff8b38',
  pink = '#ffade0'
function star(x: number, y: number, size: number, color: string, deg = 0) {
  return (
    '<g transform="translate(' +
    x +
    ' ' +
    y +
    ') rotate(' +
    deg +
    ') scale(' +
    size +
    ')"><path class="gleam" d="M0 -36 Q5 -6 32 0 Q5 6 0 36 Q-5 6 -32 0 Q-5 -6 0 -36Z" fill="' +
    color +
    '" stroke="none"/></g>'
  )
}
function burst(n: number, r: number, inner: number, cx: number, cy: number) {
  return Array.from({ length: n * 2 }, (_, i) => {
    const a = (i * Math.PI) / n
    const d = i % 2 ? r : inner
    return [cx + Math.sin(a) * d, cy + Math.cos(a) * d].map((v) => v.toFixed(2)).join(',')
  }).join(' ')
}
function frame(art: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 580" fill="none" stroke="${ink}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">
    <defs>
      <pattern id="dot" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(25)">
        <circle cx="3.5" cy="3.5" r="1.6" fill="${ink}" stroke="none" opacity=".44"/>
      </pattern>
    </defs>${art}</svg>`
}
function groove(r: number) {
  return Array.from(
    { length: 12 },
    (_, i) =>
      '<circle cx="300" cy="289" r="' + (r - i * 7) + '" stroke="#40394b" stroke-width="1.5"/>',
  ).join('')
}
function smile(x: number, y: number, ratio = 1) {
  return `<g transform="translate(${x} ${y}) scale(${ratio})">
   <ellipse cx="-33" cy="-9" rx="11" ry="23" fill="${ink}" stroke="none"/><ellipse cx="33" cy="-9" rx="11" ry="23" fill="${ink}" stroke="none"/>
   <path d="M-49 29Q-2 91 53 23m-111 13 14-12m91-6 12 10"/>
 </g>`
}
const record = frame(`
  <path d="M86 128c-41 38-68 146-40 222m456-213c54 68 56 193 20 251" stroke-width="4"/>
  <circle cx="300" cy="289" r="225" fill="${ink}"/>
  ${groove(215)}
  <path class="spin" d="m93 205 208 83-163-154a236 236 0 0 0-45 71Zm414 165-208-83 163 154a236 236 0 0 0 45-71Z" stroke="none" fill="#c7c3d1" opacity=".23"/>
  <circle cx="300" cy="289" r="113" fill="${orange}"/>
  <circle cx="300" cy="289" r="94" stroke-width="3"/>
  <g transform="rotate(-12 300 289)">${smile(300, 287, 1.2)}</g>
  <g transform="rotate(11 469 125)">
    <rect x="399" y="56" width="133" height="134" rx="35" fill="${ink}"/>
    <rect x="395" y="47" width="133" height="134" rx="35" fill="${green}"/>
    <path d="m434 76 21 0 29 75h14m-70 0 30-62" stroke-width="13"/>
  </g>
  <g transform="rotate(-14 128 445)">
    <rect x="58" y="386" width="143" height="136" rx="37" fill="${ink}"/>
    <rect x="56" y="376" width="143" height="136" rx="37" fill="${pink}"/>
    <g stroke-width="6"><path d="M90 421 101 470Q132 488 155 470L166 421" fill="${paper}"/><ellipse cx="128" cy="422" rx="38" ry="14" fill="${paper}"/><path d="M98 438q30 48 62 1"/></g>
  </g>
  ${star(180, 67, 1.4, paper)}${star(57, 102, 0.67, ink)}${star(472, 479, 1.7, orange, 10)}${star(540, 448, 0.85, paper)}
`)
const globe = frame(`
  <g transform="rotate(21 300 286)">
    <circle cx="300" cy="286" r="196" fill="${green}"/>
    <path d="M107 287a193 193 0 0 0 381 42q-94 184-381-42Z" fill="url(#dot)" stroke="none"/>
    <g stroke-width="4.6">
      <ellipse cx="300" cy="286" rx="89" ry="196"/>
      <ellipse cx="300" cy="286" rx="151" ry="196"/>
      <path d="M105 286h390M300 90v392M123 204Q300 260 478 204M162 146Q308 195 437 146M123 368Q300 312 478 368M162 426Q308 377 437 426"/>
    </g>
  </g>
  <g transform="rotate(-27 300 291)">
    <path d="M106 237C-207 322 438 472 572 306Q605 258 492 235" stroke-width="14"/>
    <path d="M105 236C-207 321 438 471 572 305Q605 257 492 234" stroke="${lav}" stroke-width="6"/>
    <circle cx="442" cy="362" r="20" fill="${paper}"/>
  </g>
  <g transform="translate(341 172) rotate(16)">
    <g class="pin"><path d="M0 107C-20 69-79 21-79-24a79 79 0 1 1 158 0C79 21 22 69 0 107Z" fill="${orange}"/>
    <circle cy="-22" r="31" fill="${paper}"/></g>
  </g>
  ${star(89, 169, 1.3, ink, 15)}${star(517, 323, 1.4, paper, 9)}${star(460, 480, 1.6, ink, -5)}${star(84, 476, 0.7, orange)}
`)
const calendar = frame(`
  <g transform="rotate(-10 300 285)">
    <rect x="110" y="135" width="386" height="342" rx="43" fill="${ink}"/>
    <rect x="98" y="113" width="386" height="342" rx="43" fill="${lav}"/>
    <rect x="98" y="113" width="386" height="322" rx="43" fill="${paper}"/>
    <path d="M98 219v-63q0-43 43-43h300q43 0 43 43v63Z" fill="${orange}"/>
    <g fill="${paper}"><rect x="173" y="76" width="40" height="98" rx="20"/><rect x="369" y="76" width="40" height="98" rx="20"/></g>
    ${Array.from({ length: 15 }, (_, i) => `<rect x="${143 + (i % 5) * 66}" y="${254 + Math.floor(i / 5) * 56}" width="32" height="28" rx="6" stroke="none" fill="${i === 7 ? orange : ink}"/>`).join('')}
    <ellipse class="mark-date" cx="288" cy="324" rx="55" ry="43" stroke-width="14" stroke="${orange}" transform="rotate(-17 288 324)"/>
  </g>
  <g transform="translate(445 384) rotate(13)">
    <polygon points="${burst(15, 127, 105, 0, 0)}" fill="${orange}"/>
    <path d="m-4-77-51 88h45l-12 65 72-98H4L34-77Z" fill="${green}"/>
  </g>
  ${star(484, 75, 1.5, ink)}${star(110, 490, 1.3, paper)}${star(69, 429, 0.78, ink)}
`)
const bolt = frame(`
  <path d="M521 109C445-50 66 390 112 469S557 205 521 109Z" stroke-width="4"/>
  <path d="M554 244C579 93-26 357 48 406C139 461 525 327 554 244Z" stroke-width="5"/>
  <circle cx="105" cy="368" r="24" fill="${pink}"/>
  <circle cx="488" cy="88" r="21" fill="${orange}"/>
  <g transform="rotate(8 300 260)">
    <path d="M246 62h173l-89 158h119L233 526l32-184H156Z" fill="${ink}" transform="translate(11 9)"/>
    <path d="M246 62h173l-89 158h119L233 526l32-184H156Z" fill="${orange}"/>
    <path d="M273 90h96L266 111 207 291Z" fill="${paper}" stroke="none"/>
    <path d="m266 478 152-239h-33Z" fill="url(#dot)" stroke="none"/>
    ${smile(280, 253, 0.82)}
  </g>
  ${star(137, 159, 1.4, ink)}${star(462, 434, 1.9, lav, 9)}${star(507, 365, 0.86, paper)}
`)
const terminal = frame(`
  <g transform="rotate(8 300 276)">
    <rect x="98" y="129" width="416" height="323" rx="39" fill="${ink}"/>
    <rect x="84" y="111" width="416" height="326" rx="39" fill="${orange}"/>
    <rect x="84" y="111" width="416" height="310" rx="39" fill="${paper}"/>
    <rect x="115" y="173" width="354" height="216" rx="22" fill="${ink}"/>
    <circle cx="138" cy="144" r="8" fill="${orange}" stroke-width="4"/><circle cx="170" cy="144" r="8" fill="${green}" stroke-width="4"/>
    <path d="m167 222 56 54-56 52" stroke="${green}" stroke-width="18"/><path class="prompt" d="M260 328h82" stroke="${green}" stroke-width="18"/>
    <path d="M383 148h66" stroke-width="5"/>
  </g>
  <g transform="rotate(-14 442 393)">
    <circle cx="442" cy="393" r="104" fill="${green}"/>
    <path class="clock-hand" d="M442 318v81l43 29" stroke-width="13"/>
    <path d="M367 397h8m63 75v-8m66-66h8" stroke-width="5"/>
  </g>
  ${star(114, 428, 1.7, paper)}${star(58, 394, 0.9, ink)}${star(461, 72, 1.3, ink, 14)}
`)
const fire = frame(`
  <path d="M305 530C106 529 53 351 124 209Q164 290 199 276C169 133 306 135 279 41Q428 108 391 267Q450 252 459 169C615 372 480 538 305 530Z" fill="${ink}" transform="translate(6 11)"/>
  <path d="M305 530C106 529 53 351 124 209Q164 290 199 276C169 133 306 135 279 41Q428 108 391 267Q450 252 459 169C615 372 480 538 305 530Z" fill="${orange}"/>
  <path d="M299 493C170 490 146 368 162 337Q216 374 238 349Q218 259 295 198C322 309 386 306 375 375Q451 370 453 306C498 383 412 499 299 493Z" fill="#ffd678" stroke="none"/>
  <path d="M125 266C95 452 247 541 372 514Q113 554 110 325Z" stroke="none" fill="url(#dot)"/>
  <g transform="rotate(5 281 366)">
    <g fill="${ink}">
      <path d="M156 278Q222 267 277 280L271 329Q208 375 173 321Z"/>
      <path d="M302 280Q366 268 424 283L409 332Q335 373 309 323Z"/>
      <path d="M277 292H303" stroke-width="13"/>
    </g>
    <path class="shine" d="m190 315 23-25m-7 35 28-34m107 21 19-21m-5 32 27-31" stroke="${paper}" stroke-width="6"/>
    <path d="M245 382Q321 418 368 361m-10-6 20 13" stroke-width="10"/>
  </g>
  ${star(450, 98, 1.5, ink, 12)}${star(127, 112, 1.75, lav, -16)}${star(520, 460, 1.45, ink)}
`)
const pictures: Partial<Record<SceneId, string>> = {
  intro: record,
  peak: calendar,
  region: globe,
  lambda: bolt,
  trail: terminal,
  roast: fire,
}
const motion = `<style>
@keyframes glimmer { 0%,100%{transform:scale(.78) rotate(-14deg)} 50%{transform:scale(1.08) rotate(8deg)} }
@keyframes rotate { to{transform:rotate(360deg)} }
@keyframes locate { 0%,28%,100%{transform:translateY(0)} 12%{transform:translateY(-20px)} }
@keyframes circle-date { from{stroke-dashoffset:316} to{stroke-dashoffset:0} }
@keyframes type { 50%{opacity:0} }
@keyframes reflect { 0%,65%,100%{opacity:.95} 80%{opacity:.3} }
.gleam{transform-origin:center;transform-box:fill-box;animation:glimmer 2s infinite ease-in-out}
.spin{transform-origin:300px 289px;animation:rotate 6s infinite linear}
.pin{animation:locate 2s infinite ease-in-out}
.mark-date{stroke-dasharray:316;animation:circle-date .64s .21s both ease-in-out}
.prompt{animation:type 1s infinite steps(1)}
.clock-hand{transform-origin:442px 399px;animation:rotate 20s infinite steps(20)}
.shine{animation:reflect 2s infinite ease-in-out}
</style>`
const sources = new Map<string, string>()
export function artwork(id: SceneId, moving = false) {
  const raw = pictures[id]
  if (!raw) return
  const key = id + (moving ? 'live' : 'still')
  if (!sources.has(key))
    sources.set(key, imageUrl(moving ? raw.replace('<defs>', '<defs>' + motion) : raw))
  return sources.get(key)
}
