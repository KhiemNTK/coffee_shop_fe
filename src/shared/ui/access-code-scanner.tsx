import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Camera, X } from 'lucide-react'
import { Button } from './button'

export function AccessCodeScanner({
  onScan,
  disabled,
  parseToken,
  label,
  invalidMessage,
}: {
  onScan: (token: string) => void
  disabled: boolean
  parseToken: (value: string) => string | null
  label: string
  invalidMessage: string
}) {
  const { t } = useTranslation()
  const video = useRef<HTMLVideoElement>(null)
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!scanning || disabled) return
    let cancelled = false
    let stream: MediaStream | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    const hide = () => {
      if (document.hidden) setScanning(false)
    }
    document.addEventListener('visibilitychange', hide)
    async function start() {
      try {
        if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
          setError(t('qrScanner.unsupported'))
          setScanning(false)
          return
        }
        const { default: decodeQr } = await import('jsqr')
        if (cancelled) return
        const canvas = document.createElement('canvas')
        const context = canvas.getContext('2d', { willReadFrequently: true })
        if (!context) throw new Error('Camera frame cannot be read')
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        })
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        const preview = video.current
        if (!preview) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        preview.srcObject = stream
        await preview.play()
        const deadline = Date.now() + 30_000
        const scan = () => {
          if (cancelled) return
          if (Date.now() >= deadline) {
            setError(t('qrScanner.timeout'))
            setScanning(false)
            return
          }
          try {
            const { videoWidth, videoHeight, readyState } = preview
            if (readyState >= 2 && videoWidth && videoHeight) {
              const scale = Math.min(1, 640 / Math.max(videoWidth, videoHeight))
              const width = Math.max(1, Math.round(videoWidth * scale))
              const height = Math.max(1, Math.round(videoHeight * scale))
              if (canvas.width !== width) canvas.width = width
              if (canvas.height !== height) canvas.height = height
              context.drawImage(preview, 0, 0, width, height)
              const { data } = context.getImageData(0, 0, width, height)
              const code = decodeQr(data, width, height, { inversionAttempts: 'dontInvert' })
              const token = code ? parseToken(code.data) : null
              if (token) {
                setError(null)
                setScanning(false)
                stream?.getTracks().forEach((track) => track.stop())
                onScan(token)
                return
              }
              if (code) setError(invalidMessage)
            }
          } catch {
            if (!cancelled) {
              setError(t('qrScanner.failed'))
              setScanning(false)
            }
            return
          }
          if (!cancelled) timer = setTimeout(scan, 250)
        }
        scan()
      } catch {
        if (!cancelled) {
          setError(t('qrScanner.failed'))
          setScanning(false)
        }
      }
    }
    void start()
    return () => {
      cancelled = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', hide)
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [scanning, disabled, onScan, parseToken, invalidMessage, t])
  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        disabled={disabled}
        aria-pressed={scanning && !disabled}
        onClick={() => {
          setError(null)
          setScanning((value) => !value)
        }}
      >
        {scanning ? <X size={16} aria-hidden="true" /> : <Camera size={16} aria-hidden="true" />}
        {scanning ? t('common.cancel') : label}
      </Button>
      {scanning && !disabled && (
        <video
          ref={video}
          muted
          playsInline
          aria-label={label}
          className="aspect-[4/3] w-full rounded-md bg-black object-cover"
        />
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
