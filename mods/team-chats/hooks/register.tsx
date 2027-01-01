import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Chat, Message } from '../types'
import { ISSUE, MAX_LENGTH, PAUSE_MS, PEOPLE, POLL_MS, STORE } from './config'
import { decode, decodeAll, encode, when } from './messages'

const PANE = 'team-chats'
const TITLE = 'Claude Chats'
const API = `https://api.github.com/repos/${STORE}`
const PREVIEW_LINES = 12

const EMPTY: Chat = {
  me: null,
  messages: [],
  problem: null,
  sendProblem: null,
  isLoaded: false,
  isSending: false,
  field: 0,
}
const chat = atom({ plugin: 'team-chats', key: 'chat' } as const, EMPTY, {
  shape: 'chat-1',
})

// Token zůstává jen tady v paměti: nejde do stavu, do logu ani na disk.
let token: string | null = null
let etag: string | null = null
let draft = ''
let isPolling = false
let isSending = false
let waitUntil = 0
let newest: number | null = null
// Odeslané zprávy, které GitHub ještě nevrátil ve výpisu.
let sent: Message[] = []

const patch = ($: EngineInterface, change: Partial<Chat>) =>
  update($, chat, now => ({ ...now, ...change }))

const signIn = async ($: EngineInterface): Promise<string | null> => {
  if (token) return token
  for (const login of Object.keys(PEOPLE)) {
    let result
    try {
      result = await $.process.run(
        ['gh', 'auth', 'token', '--hostname', 'github.com', '--user', login],
        { timeoutMs: 10000 },
      )
    } catch {
      await patch($, {
        problem:
          'Chybí GitHub CLI (gh). Nainstaluj ho, přihlas se a restartuj aplikaci Claude.',
      })
      return null
    }
    const found = result.stdout.trim()
    if (result.exitCode === 0 && found) {
      token = found
      await patch($, { me: login })
      return token
    }
  }
  await patch($, {
    problem:
      'Nejsi přihlášený do GitHubu správným účtem. Spusť v terminálu: gh auth login',
  })
  return null
}

const request = (
  $: EngineInterface,
  key: string,
  path: string,
  init: { method?: string; body?: string; headers?: Record<string, string> } = {},
) =>
  $.http.fetch(API + path, {
    ...init,
    timeoutMs: 15000,
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'team-chats',
      Authorization: `Bearer ${key}`,
      ...init.headers,
    },
  })

const explain = (status: number): string => {
  if (status === 401) return 'Přihlášení do GitHubu vypršelo. Spusť: gh auth login'
  if (status === 404)
    return `Nemáš přístup ke zprávám. Přijmi pozvánku: https://github.com/${STORE}/invitations`
  if (status === 403 || status === 429)
    return 'GitHub teď požadavky omezuje. Za chvíli to zkusím znovu.'
  return `GitHub odpověděl chybou ${status}. Za chvíli to zkusím znovu.`
}

// E-maily z repa se zprávami se vypnou jednou na každém počítači.
const muteEmails = async ($: EngineInterface, key: string) => {
  if (await $.store.get('isMuted')) return
  const { ok } = await request($, key, '/subscription', {
    method: 'PUT',
    body: JSON.stringify({ ignored: true }),
  })
  if (ok) await $.store.set('isMuted', true)
}

const poll = async ($: EngineInterface) => {
  if (isPolling) return
  isPolling = true
  try {
    if ((await $.clock.now()) < waitUntil) return
    const key = await signIn($)
    if (!key) {
      waitUntil = (await $.clock.now()) + PAUSE_MS
      return
    }
    const response = await request(
      $,
      key,
      '/issues/comments?sort=created&direction=desc&per_page=100',
      { headers: etag ? { 'If-None-Match': etag } : {} },
    )
    if (response.status === 304) {
      if ((await read($, chat)).problem) await patch($, { problem: null })
      return
    }
    if (!response.ok) {
      if (response.status === 401) token = null
      waitUntil = (await $.clock.now()) + PAUSE_MS
      await patch($, { problem: explain(response.status) })
      return
    }

    const listed = decodeAll(response.text)
    const ids = new Set(listed.map(message => message.id))
    sent = sent.filter(message => !ids.has(message.id))
    const messages = [...sent, ...listed].sort((a, b) => b.id - a.id)
    await patch($, { messages, problem: null, isLoaded: true })
    etag = response.headers['etag'] ?? null

    const me = (await read($, chat)).me
    const fresh = listed.find(message => message.author !== me)
    if (newest !== null && fresh && fresh.id > newest) {
      const name = PEOPLE[fresh.author]
      $.ui.toast(fresh.kind === 'prompt' ? `${name} ti posílá prompt` : `Nová zpráva: ${name}`)
    }
    newest = Math.max(newest ?? 0, listed[0]?.id ?? 0)
    await muteEmails($, key).catch(() => {})
  } catch {
    waitUntil = (await $.clock.now()) + PAUSE_MS
    await patch($, { problem: 'Nejde se spojit s GitHubem. Za chvíli to zkusím znovu.' })
  } finally {
    isPolling = false
  }
}

const send = async ($: EngineInterface, kind: Message['kind'], text: string) => {
  if (isSending || !text.trim()) return
  if (text.length > MAX_LENGTH) {
    $.ui.toast(`Zpráva je moc dlouhá (nejvýš ${MAX_LENGTH} znaků).`)
    return
  }
  isSending = true
  draft = text
  await patch($, { isSending: true })
  try {
    const key = await signIn($)
    if (!key) return
    const response = await request($, key, `/issues/${ISSUE}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body: encode(kind, text) }),
    })
    if (!response.ok) {
      if (response.status === 401) token = null
      await patch($, { sendProblem: `Neodesláno. ${explain(response.status)}` })
      return
    }
    const message = decode(JSON.parse(response.text))
    if (message) sent = [message, ...sent]
    draft = ''
    await update($, chat, now => ({
      ...now,
      problem: null,
      sendProblem: null,
      field: now.field + 1,
      messages:
        message && !now.messages.some(one => one.id === message.id)
          ? [message, ...now.messages]
          : now.messages,
    }))
  } catch {
    await patch($, {
      sendProblem: 'Odeslání se nepotvrdilo. Než to pošleš znovu, podívej se, jestli zpráva nedorazila.',
    })
  } finally {
    isSending = false
    await patch($, { isSending: false })
  }
}

const open = ($: EngineInterface) => $.ui.open({ id: PANE, title: TITLE })

// Jen napíše text do pole. Odeslat ho může jedině člověk.
const insert = async ($: EngineInterface, text: string) => {
  const { isFilled } = await $.prompt.fill({ text, mode: 'insert' })
  $.ui.toast(
    isFilled
      ? 'Prompt je v poli. Přečti si ho a odešli sám.'
      : 'Vložit nešlo. Použij Kopírovat.',
  )
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({ name: 'chats', description: 'Otevře Claude Chats vedle konverzace' })
    if (!(await $.store.get('isClosed'))) void open($)
    $.clock.every(POLL_MS, async () => {
      // Bez viditelného panelu se na GitHub nechodí.
      if ((await $.ui.panes()).some(pane => pane.id === PANE && pane.isPlaced)) await poll($)
    })
    return started
  })

  on('command.run', { command: 'chats' }, async $ => {
    await $.store.set('isClosed', false)
    await open($)
    return { text: 'Claude Chats je otevřený vedle konverzace.' }
  })

  // Kdo panel zavře, tomu se v dalších sezeních sám neotevře.
  on('ui.close', { id: PANE }, async ($, e, next) => {
    if (e.origin.kind === 'person') await $.store.set('isClosed', true)
    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Input } = $.ui.resolve(e)
    const now = await read($, chat)
    const time = await $.clock.now()

    return (
      <Box flexDirection="column" gap={1}>
        {now.problem && <Text color="warning">{now.problem}</Text>}
        {now.sendProblem && <Text color="error">{now.sendProblem}</Text>}
        <Input
          key={`message-${now.field}`}
          placeholder="Napiš zprávu nebo prompt"
          submitLabel="poslat"
          rows={3}
          value={draft}
          onInput={value => {
            draft = value
          }}
          onSubmit={value => send($, 'text', value)}
        />
        <Box gap={1}>
          <Button key="send-text" variant="primary" onPress={() => send($, 'text', draft)}>
            {now.isSending ? 'Posílám…' : 'Poslat zprávu'}
          </Button>
          <Button key="send-prompt" onPress={() => send($, 'prompt', draft)}>
            Poslat jako prompt
          </Button>
        </Box>
        {!now.isLoaded && !now.problem && <Text dimColor>Načítám zprávy…</Text>}
        {now.isLoaded && now.messages.length === 0 && (
          <Text dimColor>Zatím tu nic není. Napiš první zprávu.</Text>
        )}
        {now.messages.map(message => {
          const isMine = message.author === now.me
          const lines = message.text.split('\n').length
          const head = `${isMine ? 'Ty' : PEOPLE[message.author]} · ${when(message.at, time)}`
          if (message.kind === 'text') {
            return (
              <Box flexDirection="column" alignItems={isMine ? 'flex-end' : 'flex-start'}>
                <Text dimColor size="caption">{head}</Text>
                <Text>{message.text}</Text>
              </Box>
            )
          }
          return (
            <Box flexDirection="column" gap={1} borderStyle="round" paddingX={1}>
              <Text dimColor size="caption">{`${head} · prompt`}</Text>
              <Text mono maxLines={PREVIEW_LINES}>{message.text}</Text>
              {lines > PREVIEW_LINES && (
                <Text dimColor size="caption">{`Náhled, celý prompt má ${lines} řádků.`}</Text>
              )}
              <Box gap={1}>
                <Button key={`insert-${message.id}`} variant="primary" onPress={() => insert($, message.text)}>
                  Vložit do Claude
                </Button>
                <Button
                  key={`copy-${message.id}`}
                  onPress={async press => {
                    const { isCopied } = await $.ui.copy({ text: message.text, surface: press.surface })
                    $.ui.toast(isCopied ? 'Zkopírováno' : 'Kopírování nešlo')
                  }}
                >
                  Kopírovat
                </Button>
              </Box>
            </Box>
          )
        })}
      </Box>
    )
  })
}
