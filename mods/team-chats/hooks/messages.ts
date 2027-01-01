import type { Message } from '../types'
import { PEOPLE } from './config'

const PROMPT_MARK = '<!-- claude-chats:prompt -->\n'

export const encode = (kind: Message['kind'], text: string): string =>
  kind === 'prompt' ? PROMPT_MARK + text : text

type Comment = {
  id: number
  body?: string | null
  created_at: string
  user?: { login?: string } | null
}

/** Komentář z GitHubu na zprávu; komentář od kohokoli jiného se zahodí. */
export const decode = (comment: Comment): Message | null => {
  const author = comment.user?.login ?? ''
  if (!Object.hasOwn(PEOPLE, author)) return null
  const body = (comment.body ?? '').replaceAll('\r\n', '\n')
  const isPrompt = body.startsWith(PROMPT_MARK)
  return {
    id: comment.id,
    author,
    kind: isPrompt ? 'prompt' : 'text',
    text: isPrompt ? body.slice(PROMPT_MARK.length) : body,
    at: comment.created_at,
  }
}

export const decodeAll = (json: string): Message[] =>
  (JSON.parse(json) as Comment[])
    .map(decode)
    .filter(message => message !== null)
    .sort((a, b) => b.id - a.id)

const two = (n: number): string => String(n).padStart(2, '0')

export const when = (at: string, now: number): string => {
  const date = new Date(at)
  const time = `${date.getHours()}:${two(date.getMinutes())}`
  return date.toDateString() === new Date(now).toDateString()
    ? time
    : `${date.getDate()}. ${date.getMonth() + 1}. ${time}`
}
