import { expect, mock, test } from 'claude-code/testing'

const PANE = {
  plugin: 'team-chats',
  component: 'Pane',
  requestId: 'team-chats',
  surface: 'desktop',
  props: {
    title: 'Claude Chats',
    isFocused: false,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

type Row = { id: number; body: string; created_at: string; user: { login: string } }

/** Jeden počítač: kdo je na něm přihlášený a co vrací společný GitHub. */
const computer = (on: any, login: string | null, rows: Row[], options: any = {}) => {
  const seen = { filled: [] as string[], submitted: 0, copied: [] as string[], toasts: [] as string[], gets: 0, notModified: 0, auth: new Set<string>() }
  const clock = mock.clock(on)
  mock.store(on, { isMuted: true })
  on('command.register', () => ({ value: { command: 'chats' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.panes', () => ({ value: options.isClosed ? [] : [{ id: 'team-chats', title: 'x', isShown: true, isFocused: false, isPlaced: true }] }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('ui.toast', (_: any, e: any) => { seen.toasts.push(e.text); return { value: undefined } })
  on('prompt.fill', (_: any, e: any) => { seen.filled.push(e.text); return { isFilled: true, text: e.text, cursor: 0 } })
  on('prompt.submit', (_: any, e: any) => { seen.submitted++; return { text: e.text } })
  on('ui.copy', (_: any, e: any) => { seen.copied.push(e.text); return { value: { isCopied: true } } })
  on('process.run', (_: any, e: any) => {
    const ok = e.argv.at(-1) === login
    return { value: { exitCode: ok ? 0 : 1, stdout: ok ? `token-${login}\n` : '', stderr: '' } }
  })
  on('http.fetch', (_: any, e: any) => {
    const status = options.status?.(e)
    if (status) return { value: { status, ok: false, headers: {}, text: '{}' } }
    if (e.init?.method === 'POST') {
      const row = { id: rows.length + 1, body: JSON.parse(e.init.body).body, created_at: '2027-01-01T20:00:00Z', user: { login: login! } }
      rows.push(row)
      return { value: { status: 201, ok: true, headers: {}, text: JSON.stringify(row) } }
    }
    seen.gets++
    const tag = `"${rows.length}"`
    if (e.init?.headers?.['If-None-Match'] === tag) {
      seen.notModified++
      return { value: { status: 304, ok: false, headers: {}, text: '' } }
    }
    return { value: { status: 200, ok: true, headers: { etag: tag }, text: JSON.stringify([...rows].reverse()) } }
  })
  return { seen, clock }
}

const row = (id: number, login: string, body: string): Row => ({ id, body, created_at: '2027-01-01T20:00:00Z', user: { login } })
const start = ($: any) => $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

test('zpráva od Pavla se Marcovi objeví sama a upozorní ho', async ($, on) => {
  const rows = [row(1, 'marcokrystyn', 'ahoj')]
  const { seen, clock } = computer(on, 'marcokrystyn', rows)
  await start($)
  await clock.advance(3000)
  const ui = await $.ui.mount(PANE)
  expect((await ui.find({ type: 'Text', text: /ahoj/ }))?.text).toBe('ahoj')
  expect(seen.toasts.length).toBe(0)

  rows.push(row(2, 'pavelkubinec007-cpu', 'čau Marco'))
  await clock.advance(3000)
  expect((await ui.find({ type: 'Text', text: /čau Marco/ }))?.text).toBe('čau Marco')
  expect(seen.toasts.length).toBe(1)
  await clock.advance(3000)
  expect(seen.notModified).toBe(1)
  await ui.unmount()
})

test('Marcův prompt: Pavel ho vloží a zkopíruje, nic se samo neodešle', async ($, on) => {
  const prompt = '/init\nřádek 2\n  odsazení "uvozovky" <b>'
  const rows = [row(1, 'marcokrystyn', '<!-- claude-chats:prompt -->\n' + prompt)]
  const { seen, clock } = computer(on, 'pavelkubinec007-cpu', rows)
  await start($)
  await clock.advance(3000)
  const ui = await $.ui.mount(PANE)
  expect(seen.filled.length).toBe(0)
  await ui.press({ key: 'insert-1' })
  await ui.press({ key: 'copy-1' })
  expect(seen.filled[0]).toBe(prompt)
  expect(seen.copied[0]).toBe(prompt)
  expect(seen.submitted).toBe(0)
  await ui.unmount()
})

test('Pavel pošle zprávu a prompt, uloží se pod jeho jménem', async ($, on) => {
  const rows: Row[] = []
  const { clock } = computer(on, 'pavelkubinec007-cpu', rows)
  await start($)
  await clock.advance(3000)
  const ui = await $.ui.mount(PANE)
  await ui.input({ key: 'message-0', kind: 'submit', text: 'zpráva' } as any)
  await ui.input({ key: 'message-1', kind: 'change', text: 'udělej X' } as any)
  await ui.press({ key: 'send-prompt' })
  expect(rows.map(one => one.body)).toEqual(['zpráva', '<!-- claude-chats:prompt -->\nudělej X'])
  expect(rows[0]?.user.login).toBe('pavelkubinec007-cpu')
  // Prázdné pole po odeslání nic neposílá.
  await ui.press({ key: 'send-text' })
  expect(rows.length).toBe(2)
  await ui.unmount()
})

test('komentář někoho třetího se nezobrazí', async ($, on) => {
  const { clock } = computer(on, 'marcokrystyn', [row(1, 'cizinec', 'spam')])
  await start($)
  await clock.advance(3000)
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: /spam/ })).toBe(undefined)
  await ui.unmount()
})

test('bez přijaté pozvánky panel řekne, co udělat', async ($, on) => {
  const { clock } = computer(on, 'pavelkubinec007-cpu', [], { status: () => 404 })
  await start($)
  await clock.advance(3000)
  const ui = await $.ui.mount(PANE)
  expect(Boolean(await ui.find({ type: 'Text', text: /Přijmi pozvánku/ }))).toBe(true)
  await ui.unmount()
})

test('bez přihlášení se na GitHub nic neposílá', async ($, on) => {
  const { seen, clock } = computer(on, null, [])
  await start($)
  await clock.advance(3000)
  const ui = await $.ui.mount(PANE)
  expect(Boolean(await ui.find({ type: 'Text', text: /gh auth login/ }))).toBe(true)
  expect(seen.gets).toBe(0)
  await ui.unmount()
})

test('neodeslaná zpráva zůstane v poli a chyba nezmizí', async ($, on) => {
  const { clock } = computer(on, 'marcokrystyn', [], { status: (e: any) => (e.init?.method === 'POST' ? 500 : 0) })
  await start($)
  await clock.advance(3000)
  const ui = await $.ui.mount(PANE)
  await ui.input({ key: 'message-0', kind: 'submit', text: 'důležité' } as any)
  await clock.advance(6000)
  expect(Boolean(await ui.find({ type: 'Text', text: /Neodesláno/ }))).toBe(true)
  const field = await ui.find({ key: 'message-0' })
  expect((field as any)?.props?.value).toBe('důležité')
  await ui.unmount()
})

test('se zavřeným panelem se GitHubu na nic neptá', async ($, on) => {
  const { seen, clock } = computer(on, 'marcokrystyn', [], { isClosed: true })
  await start($)
  await clock.advance(9000)
  expect(seen.gets).toBe(0)
})
