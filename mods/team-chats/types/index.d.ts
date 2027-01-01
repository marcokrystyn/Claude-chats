export type Message = {
  id: number
  author: string
  kind: 'text' | 'prompt'
  text: string
  at: string
}

export type Chat = {
  me: string | null
  messages: Message[]
  /** Co je potřeba vyřešit, jinak null. */
  problem: string | null
  /** Proč se poslední zpráva neodeslala, jinak null. */
  sendProblem: string | null
  isLoaded: boolean
  isSending: boolean
  /** Zvýší se po odeslání, aby panel nakreslil nové prázdné pole. */
  field: number
}

declare module 'claude-code' {
  interface PluginState {
    'team-chats': { chat: Shaped<Chat> }
  }
}
