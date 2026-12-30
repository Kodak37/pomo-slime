// 通知を出すためだけの Service Worker（#350）。
// Android の Chrome では、ページから new Notification(...) が使えず、
// Service Worker の registration.showNotification(...) でないと通知が出せない（#316）。
//
// 画面のファイルの取りおき（キャッシュ）はしない。fetch を受けないので、
// この Service Worker が端末に残っていても、古い画面が出つづけることはない（本番を戻すときも困らない）。
// やめたいときは、このファイルを消さずに self.registration.unregister() を呼ぶだけの中身にする（AGENTS.md）。

self.addEventListener('install', () => {
  // 新しい版は待たずにすぐ使う（前の版との違いは通知の出し方だけなので、入れかえても困らない）
  self.skipWaiting()
})

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim())
})

// 通知を押したら、開いているポモスライムの画面に切りかえる。なければ / を開く
self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const own = windows.find(c => {
      const url = new URL(c.url)
      // ためし用ページ（/try/）は本番の画面ではないので選ばない
      return url.origin === self.location.origin && !url.pathname.startsWith('/try')
    })
    if (own) {
      try {
        await own.focus()
        return
      } catch {
        // 切りかえられないときは新しく開く
      }
    }
    await self.clients.openWindow('/')
  })())
})
