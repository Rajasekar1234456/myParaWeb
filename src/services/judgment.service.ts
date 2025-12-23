import api from '../config/api'
import { authService } from './auth.service'

export type QueryPayload = {
  query: string
  session_id: string
  user_id: string
  include_conversation_history?: boolean
  num_results?: number
  max_history_turns?: number
  max_context_tokens?: number
}

export type StreamCallbacks = {
  onToken: (chunk: string) => void
  onMeta?: (meta: any) => void
  onDone?: () => void
  onError?: (err: any) => void
}

/**
 * Streams results as SSE/NDJSON/line-delimited JSON.
 * Accepts both raw text deltas and JSON messages (`{ delta, meta }` or `{ content, meta }`).
 */
export async function streamJudgmentQuery(
  payload: QueryPayload,
  cbs: StreamCallbacks,
  abortSignal?: AbortSignal
) {
  const base = api.defaults.baseURL?.replace(/\/+$/, '') || ''
  const url = `${base}/api/v1/judgment/query/stream`
  const token = authService.getToken()

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
    signal: abortSignal,
  })

  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => '')
    const err = new Error(text || `Request failed: ${res.status}`)
    cbs.onError?.(err)
    throw err
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buf = ''

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buf += decoder.decode(value, { stream: true })

      // split on newlines (handles SSE `data:` or plain lines)
      const lines = buf.split(/\r?\n/)
      buf = lines.pop() || ''

      for (let line of lines) {
        line = line.trim()
        if (!line) continue
        if (line.startsWith('data:')) line = line.slice(5).trim()

        // Try JSON; otherwise forward as text
        try {
          const obj = JSON.parse(line)
          if (typeof obj.delta === 'string') cbs.onToken?.(obj.delta)
          if (typeof obj.content === 'string') cbs.onToken?.(obj.content)
          if (obj.meta) cbs.onMeta?.(obj.meta)
        } catch {
          cbs.onToken?.(line)
        }
      }
    }

    // flush residue (final JSON/meta or text)
    if (buf.trim()) {
      const maybe = buf.trim().startsWith('data:') ? buf.trim().slice(5).trim() : buf.trim()
      try {
        const obj = JSON.parse(maybe)
        if (obj.meta) cbs.onMeta?.(obj.meta)
        if (obj.delta) cbs.onToken?.(obj.delta)
        if (obj.content) cbs.onToken?.(obj.content)
      } catch {
        cbs.onToken?.(maybe)
      }
    }

    cbs.onDone?.()
  } catch (err) {
    if ((err as any).name === 'AbortError') return
    cbs.onError?.(err)
    throw err
  }
}
