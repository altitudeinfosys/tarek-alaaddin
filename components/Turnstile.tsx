'use client'

import { useEffect, useRef, useCallback } from 'react'

interface TurnstileProps {
  siteKey: string
  onVerify: (token: string) => void
  onError?: () => void
  /** Tokens expire after about five minutes; clear any stored token when this fires. */
  onExpire?: () => void
  theme?: 'light' | 'dark' | 'auto'
}

declare global {
  interface Window {
    turnstile: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string
          callback: (token: string) => void
          'error-callback'?: () => void
          'expired-callback'?: () => void
          theme?: 'light' | 'dark' | 'auto'
        }
      ) => string
      reset: (widgetId: string) => void
      remove: (widgetId: string) => void
    }
  }
}

export default function Turnstile({ siteKey, onVerify, onError, onExpire, theme = 'auto' }: TurnstileProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const widgetIdRef = useRef<string | null>(null)
  const renderedRef = useRef(false)

  // Store callbacks in refs to avoid re-render issues
  const onVerifyRef = useRef(onVerify)
  const onErrorRef = useRef(onError)
  const onExpireRef = useRef(onExpire)

  // Update refs when callbacks change
  onVerifyRef.current = onVerify
  onErrorRef.current = onError
  onExpireRef.current = onExpire

  const handleVerify = useCallback((token: string) => {
    onVerifyRef.current(token)
  }, [])

  const handleError = useCallback(() => {
    onErrorRef.current?.()
  }, [])

  useEffect(() => {
    // Prevent double rendering in strict mode
    if (renderedRef.current) return

    const renderWidget = () => {
      if (containerRef.current && window.turnstile && !widgetIdRef.current) {
        renderedRef.current = true
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          callback: handleVerify,
          'error-callback': handleError,
          'expired-callback': () => onExpireRef.current?.(),
          theme,
        })
      }
    }

    // A route change can unmount this widget while the shared script loads.
    const script =
      document.querySelector<HTMLScriptElement>('script[src*="turnstile"]') ?? document.createElement('script')
    function loadFailed() {
      script.remove()
      handleError()
    }
    if (window.turnstile) {
      renderWidget()
    } else {
      script.addEventListener('load', renderWidget)
      script.addEventListener('error', loadFailed)
      if (!script.isConnected) {
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
        script.async = true
        script.defer = true
        document.head.appendChild(script)
      }
    }

    return () => {
      script.removeEventListener('load', renderWidget)
      script.removeEventListener('error', loadFailed)
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current)
        } catch (e) {
          // Widget may already be removed
        }
        widgetIdRef.current = null
        renderedRef.current = false
      }
    }
  }, [siteKey, theme, handleVerify, handleError])

  return <div ref={containerRef} className="mt-4 max-[347px]:flex max-[347px]:justify-center" />
}
