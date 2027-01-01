/** Soukromé repo, kde jsou zprávy. Každý komentář u ISSUE je jedna zpráva. */
export const STORE = 'marcokrystyn/claude-chats-zpravy'
export const ISSUE = 1

/** Jediní dva lidé v chatu: přihlašovací jméno na GitHubu a jméno v panelu. */
export const PEOPLE: Record<string, string> = {
  marcokrystyn: 'Marco',
  'pavelkubinec007-cpu': 'Pavel',
}

export const POLL_MS = 3000
/** Po chybě nebo omezení od GitHubu se čeká déle. */
export const PAUSE_MS = 30000
export const MAX_LENGTH = 60000
