import { useEffect, useMemo, useState } from 'react'
import { Check, ChevronDown, Copy, Download, LoaderCircle, ShieldCheck, Share2 } from 'lucide-react'
import type { Insights } from '../core/insights'
import { buildScenes, type SceneId } from '../core/stories'
import { publicCard, shareCaption, type ShareScene } from '../core/share'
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
  const [preview, setPreview] = useState<{ file: File; url: string; token: string }>()
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [manual, setManual] = useState(false)
  const options = useMemo(
    () => buildScenes(data).filter((c) => c.id !== 'guess' && c.id !== 'personality'),
    [data],
  )
  const card = useMemo(() => publicCard(data, choice, includeMoney), [data, choice, includeMoney])
  const stamp = [format, choice, includeMoney].join('-')
  const caption = shareCaption(card)
  useEffect(() => {
    let alive = true
    let url: string | undefined
    setStatus('')
    setError('')
    setManual(false)
    paintCard(card, format)
      .then(asPng)
      .then((blob) => {
        if (!alive) return
        const name =
          'aws-wrapped-' +
          data.report.year +
          (card.demo ? '-demo-' : '-') +
          choice +
          '-' +
          format +
          '.png'
        const file = new File([blob], name, { type: 'image/png' })
        url = URL.createObjectURL(file)
        setPreview({ file, url, token: stamp })
      })
      .catch(() => {
        if (alive)
          setError('Could not draw the preview. Try a different format or reopen this card.')
      })
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [card, choice, data.report.year, format, stamp])
  const ready = preview?.token === stamp ? preview : undefined
  const canShare = ready && navigator.canShare?.({ files: [ready.file] })
  async function copy() {
    try {
      await navigator.clipboard.writeText(caption)
      setStatus('Caption copied')
    } catch {
      setManual(true)
      setStatus('Select the caption to copy it.')
    }
  }
  async function native() {
    if (!ready) return
    try {
      await navigator.share({ files: [ready.file] })
      setStatus('Shared')
    } catch (e) {
      if ((e as Error).name !== 'AbortError')
        setError('Sharing is unavailable. Download the PNG and attach it to your post.')
    }
  }
  return (
    <Modal title="Share your Wrapped" label="Preview before posting" close={close} wide>
      <div className="share-layout">
        <div className={'card-preview ratio-' + format}>
          {ready ? (
            <img
              src={ready.url}
              alt={
                'Preview of ' + card.title + ', ' + (card.total ? 'net cost shown' : 'costs hidden')
              }
              width="1080"
              height={format === 'post' ? 1350 : 1920}
            />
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
          <button
            className="pill primary stretch"
            disabled={!ready}
            onClick={() => {
              if (ready) {
                download(ready.file, ready.file.name)
                setStatus('PNG ready')
              }
            }}
          >
            <Download size={19} />
            Download PNG
          </button>
          <div className="share-extras">
            {canShare && (
              <button className="text-link" onClick={native}>
                <Share2 size={17} />
                Share image
              </button>
            )}
            <button className="text-link" onClick={copy}>
              {status === 'Caption copied' ? <Check size={17} /> : <Copy size={17} />}Copy caption
            </button>
          </div>
          <small className="share-status" role="status">
            {status || error}
          </small>
          {manual && (
            <textarea
              className="manual"
              aria-label="Caption"
              value={caption}
              readOnly
              onFocus={(e) => e.currentTarget.select()}
            />
          )}
        </div>
      </div>
    </Modal>
  )
}
