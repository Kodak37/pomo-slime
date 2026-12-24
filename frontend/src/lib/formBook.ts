// イラスト帳（#87）: これまでに見たスライムの姿。この端末に保存する
import type { Form } from './care'

const KEY = 'pomo-slime:seen-forms'

export function seenForms(): Set<Form> {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]') as Form[])
  } catch {
    return new Set()
  }
}

/** 見た姿を記録する。新しく見た姿なら true */
export function markSeen(form: Form): boolean {
  const seen = seenForms()
  if (seen.has(form)) return false
  seen.add(form)
  localStorage.setItem(KEY, JSON.stringify([...seen]))
  return true
}
