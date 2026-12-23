export async function readSseStream(response, onEvent, signal) {
  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw new Error(text || `HTTP ${response.status}`)
  }
  if (!response.body) {
    throw new Error('Response body is empty')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''

  const dispatchBlock = (block) => {
    const lines = block.split(/\r?\n/)
    let eventName = 'message'
    const dataLines = []

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim()
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart())
      }
    }

    if (dataLines.length === 0) return
    const rawData = dataLines.join('\n')
    try {
      onEvent(eventName, JSON.parse(rawData))
    } catch {
      onEvent(eventName, { raw: rawData })
    }
  }

  while (true) {
    if (signal?.aborted) {
      await reader.cancel().catch(() => {})
      return
    }
    const { done, value } = await reader.read()
    if (done) break

    buffer += decoder.decode(value, { stream: true })
    const blocks = buffer.split(/\r?\n\r?\n/)
    buffer = blocks.pop() ?? ''

    for (const block of blocks) {
      if (block.trim()) dispatchBlock(block)
    }
  }

  buffer += decoder.decode()
  if (buffer.trim()) dispatchBlock(buffer)
}