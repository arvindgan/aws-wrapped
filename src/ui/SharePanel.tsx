import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  Download,
  LoaderCircle,
  ShieldCheck,
  Share2,
} from 'lucide-react'
import type { Insights } from '../core/insights'
import { buildScenes, type SceneId } from '../core/stories'
import {
  nativeSharePayload,
  publicCard,
  publicShareUrl,
  shareCaption,
  socialComposeLinks,
  type ShareScene,
} from '../core/share'
import { Modal } from './shared'
import { asPng, paintCard, type Format } from './card'
import { download } from './config'
import './share.css'

export function SharePanel({
  data,
  sceneId,
  close,
}: {
  data: Insights
  sceneId: SceneId
  close: () => void
}) {
  const [choice, setChoice] = useState<ShareScene>(sceneId === 'guess' ? 'personality' : sceneId)
  const [format, setFormat] = useState<Format>('post')
  const [includeMoney, setIncludeMoney] = useState(false)
  const [preview, setPreview] = useState<{
    file: File
    url: string
    card: ReturnType<typeof publicCard>
    format: Format
  }>()
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [manual, setManual] = useState<'caption' | 'link'>()
  const [sharing, setSharing] = useState(false)
  const [enlarged, setEnlarged] = useState(false)
  const fallback = useRef<HTMLInputElement | HTMLTextAreaElement>(null)
  const options = useMemo(
    () => buildScenes(data).filter((c) => c.id !== 'guess' && c.id !== 'personality'),
    [data],
  )
  const card = useMemo(() => publicCard(data, choice, includeMoney), [data, choice, includeMoney])
  const caption = shareCaption(card)
  useEffect(() => {
    let alive = true
    let url: string | undefined
    setStatus('')
    setError('')
    setManual(undefined)
    paintCard(card, format)
      .then(asPng)
      .then((blob) => {
        if (!alive) return
        const file = new File(
          [blob],
          'aws-wrapped-' + (card.demo ? 'demo-' : '') + choice + '-' + format + '.png',
          { type: 'image/png' },
        )
        url = URL.createObjectURL(file)
        setPreview({ file, url, card, format })
      })
      .catch(() => {
        if (alive)
          setError('Could not draw the preview. Try a different format or reopen this card.')
      })
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [card, choice, format])
  useEffect(() => {
    if (manual) {
      fallback.current?.focus()
      fallback.current?.select()
    }
  }, [manual])
  const ready = preview?.card === card && preview.format === format ? preview : undefined
  const payload =
    ready && typeof navigator.share === 'function' && typeof navigator.canShare === 'function'
      ? nativeSharePayload(card, ready.file, (value) => navigator.canShare(value))
      : undefined
  const canCopyImage =
    !payload && !!navigator.clipboard?.write && typeof ClipboardItem !== 'undefined'
  async function copyImage() {
    if (!ready) return
    setError('')
    setManual(undefined)
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': ready.file })])
      setStatus('Image copied. Paste it into your post.')
    } catch {
      setError('Copying images is unavailable here. Download the PNG instead.')
    }
  }
  async function copy(kind: 'caption' | 'link') {
    setError('')
    try {
      await navigator.clipboard.writeText(kind === 'caption' ? caption : publicShareUrl)
      setManual(undefined)
      setStatus(kind === 'caption' ? 'Caption copied' : 'Public link copied')
    } catch {
      setManual(kind)
      setStatus(
        'Copy the selected ' +
          (kind === 'caption' ? 'caption' : 'link') +
          ' using your device’s copy command.',
      )
      if (manual === kind) {
        fallback.current?.focus()
        fallback.current?.select()
      }
    }
  }
  async function native() {
    if (!payload || sharing) return
    setSharing(true)
    setError('')
    try {
      await navigator.share(payload)
      setStatus(
        payload.text
          ? 'Share sheet opened. Check that your app includes the caption and link.'
          : 'Image handed to your share sheet. Copy the caption separately if needed.',
      )
    } catch (e) {
      if ((e as Error).name !== 'AbortError')
        setError('Sharing is unavailable. Download the PNG and attach it to your post.')
    } finally {
      setSharing(false)
    }
  }
  return (
    <Modal title="Share your Wrapped" label="Preview before posting" close={close} wide>
      <div className="share-layout">
        <div className={'card-preview ratio-' + format + (enlarged ? ' enlarged' : '')}>
          {ready ? (
            <button
              type="button"
              onClick={() => setEnlarged(!enlarged)}
              className="card-zoom"
              aria-pressed={enlarged}
              aria-label={enlarged ? 'Shrink preview' : 'Enlarge preview'}
            >
              <img
                src={ready.url}
                alt={
                  'Preview of ' +
                  card.title +
                  ', ' +
                  (card.total ? 'net cost shown' : 'costs hidden')
                }
                width="1080"
                height={format === 'post' ? 1350 : 1920}
              />
            </button>
          ) : error ? (
            <span>Preview unavailable</span>
          ) : (
            <LoaderCircle className="spin" aria-label="Drawing preview" />
          )}
        </div>
        <div className="share-settings">
          <label className="field">
            Card
            <span className="select">
              <select
                aria-label="Card"
                value={choice}
                onChange={(e) => setChoice(e.target.value as ShareScene)}
              >
                <option value="personality">My Wrapped</option>
                {options.map((c) => (
                  <option value={c.id} key={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              <ChevronDown size={17} />
            </span>
          </label>
          <div className="segmented" role="group" aria-label="Image format">
            <button aria-pressed={format === 'post'} onClick={() => setFormat('post')}>
              Post <small>4:5</small>
            </button>
            <button aria-pressed={format === 'story'} onClick={() => setFormat('story')}>
              Story <small>9:16</small>
            </button>
          </div>
          {data.hasCosts && (
            <label className="tick">
              <input
                type="checkbox"
                checked={includeMoney}
                onChange={(e) => setIncludeMoney(e.target.checked)}
              />
              Include net cost
            </label>
          )}
          <p className="fine">
            <ShieldCheck size={17} />
            {includeMoney
              ? 'Your net cost will appear on the image and in the caption.'
              : 'No currency amounts, profile names or account IDs.'}
          </p>
          {payload && (
            <button
              className="pill primary stretch"
              disabled={sharing}
              onClick={() => void native()}
            >
              <Share2 size={19} />
              {sharing ? 'Opening…' : 'Share image'}
            </button>
          )}
          <div className={payload ? 'share-extras' : ''}>
            <button
              className={payload ? 'share-action' : 'pill primary stretch'}
              disabled={!ready}
              onClick={() => {
                if (ready) {
                  download(ready.file, ready.file.name)
                  setError('')
                  setStatus('PNG ready')
                }
              }}
            >
              <Download size={19} />
              Download PNG
            </button>
            <div className={payload ? 'share-native-caption' : 'share-extras'}>
              {canCopyImage && (
                <button className="share-action" disabled={!ready} onClick={copyImage}>
                  {status.startsWith('Image copied') ? <Check size={17} /> : <Copy size={17} />}Copy
                  image
                </button>
              )}
              <button className="share-action" onClick={() => void copy('caption')}>
                {status === 'Caption copied' ? <Check size={17} /> : <Copy size={17} />}Copy caption
              </button>
            </div>
          </div>
          <div className="share-platforms" aria-label="Post on social media">
            <a
              href={socialComposeLinks.x}
              target="_blank"
              rel="noopener noreferrer"
              referrerPolicy="no-referrer"
              aria-describedby="share-platform-help"
            >
              <span className="platform-x" aria-hidden="true">
                𝕏
              </span>
              Post on X<ArrowUpRight size={16} />
              <span className="sr-only"> (opens a new tab)</span>
            </a>
            <a
              href={socialComposeLinks.linkedin}
              target="_blank"
              rel="noopener noreferrer"
              referrerPolicy="no-referrer"
              aria-describedby="share-platform-help"
            >
              <span className="platform-in" aria-hidden="true">
                in
              </span>
              LinkedIn
              <ArrowUpRight size={16} />
              <span className="sr-only"> (opens a new tab)</span>
            </a>
          </div>
          <p className="share-help" id="share-platform-help">
            These buttons share the site link. Attach your PNG separately.
          </p>
          <div className="share-public-link">
            <a
              href={publicShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              referrerPolicy="no-referrer"
            >
              {publicShareUrl}
              <span className="sr-only"> (opens a new tab)</span>
            </a>
            <button
              aria-label="Copy link"
              title="Copy public link"
              onClick={() => void copy('link')}
            >
              {status === 'Public link copied' ? <Check size={16} /> : <Copy size={16} />}Copy link
            </button>
          </div>
          <details className="share-tips">
            <summary>How to post your card</summary>
            <p>
              Download the PNG and copy your caption. On X, attach the image and paste your caption
              over the suggested text. On LinkedIn, start a photo post and add the image and
              caption. Check the preview before you post. The link opens AWS Wrapped and contains no
              personal data.
            </p>
          </details>
          <p className={'share-status' + (error ? ' is-error' : '')} role="status">
            {error || status}
          </p>
          {manual === 'caption' && (
            <textarea
              ref={(node) => {
                fallback.current = node
              }}
              className="manual"
              aria-label="Caption"
              value={caption}
              readOnly
              onFocus={(e) => e.currentTarget.select()}
            />
          )}
          {manual === 'link' && (
            <input
              ref={(node) => {
                fallback.current = node
              }}
              className="manual manual-link"
              aria-label="Public link"
              value={publicShareUrl}
              readOnly
              onFocus={(e) => e.currentTarget.select()}
            />
          )}
        </div>
      </div>
    </Modal>
  )
}
