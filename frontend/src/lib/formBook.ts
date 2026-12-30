// イラスト帳（#87）: これまでに見たスライムの姿。
// アカウントの記録（サーバーの seenForms, #118）が正。この端末の記録は、#118 より前に見た姿を消さないために合わせて使う
import type { Form } from './care'
import { readLocal, writeLocal } from './storage'

const KEY = 'pomo-slime:seen-forms'

export function seenForms(): Set<Form> {
  try {
    return new Set(JSON.parse(readLocal(KEY) ?? '[]') as Form[])
  } catch {
    return new Set()
  }
}

/** 見た姿を記録する。新しく見た姿なら true */
export function markSeen(form: Form): boolean {
  const seen = seenForms()
  if (seen.has(form)) return false
  seen.add(form)
  writeLocal(KEY, JSON.stringify([...seen]))
  return true
}

/** アカウントの記録とこの端末の記録を合わせる（#118） */
export function mergeSeen(server: readonly string[] | undefined, local: Set<Form>): Set<Form> {
  const all = new Set(local)
  for (const f of server ?? []) all.add(f as Form)
  return all
}
