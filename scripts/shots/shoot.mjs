// Screenshots of the real notch page, for the README and the site. Needs Google Chrome and Node 22+ (global WebSocket).
// Serve out/renderer first (python3 -m http.server 8765 -d out/renderer), build the stub (see stub.ts), then:
//   node scripts/shots/shoot.mjs <outdir> home:everything music:expanded ...
import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
const [outDir, ...shots] = process.argv.slice(2)
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=9333', '--hide-scrollbars', '--user-data-dir=/tmp/notchy-shots-profile', 'about:blank'], { stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let target
for (let i = 0; i < 50 && !target; i++) { await sleep(200); try { target = (await (await fetch('http://127.0.0.1:9333/json')).json()).find((t) => t.type === 'page') } catch {} }
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r))
let id = 0; const wait = new Map()
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (wait.has(m.id)) { wait.get(m.id)(m.result); wait.delete(m.id) } })
const send = (method, params = {}) => new Promise((r) => { const n = ++id; wait.set(n, r); ws.send(JSON.stringify({ id: n, method, params })) })
await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 700, deviceScaleFactor: 2, mobile: false })
await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } })
for (const s of shots) {
  const [screen, state] = s.split(':')
  await send('Page.navigate', { url: `http://localhost:8765/notch/shot.html?s=${screen}&st=${state}` })
  await sleep(2600)
  // The island's own box: every drawn element under the stage, plus room for its shadow.
  const box = JSON.parse((await send('Runtime.evaluate', { expression: `(() => { let l=1e9,t=1e9,r=0,b=0; for (const e of document.querySelectorAll('[data-notchy-screen] *')) { const q=e.getBoundingClientRect(); if (q.width<2||q.height<2) continue; l=Math.min(l,q.left); t=Math.min(t,q.top); r=Math.max(r,q.right); b=Math.max(b,q.bottom) } return JSON.stringify({l,t,r,b}) })()`, returnByValue: true })).result.value)
  const m = 36
  const clip = { x: Math.max(0, box.l - m), y: Math.max(0, box.t - m), width: box.r - box.l + 2 * m, height: box.b - box.t + 2 * m, scale: 1 }
  const { data } = await send('Page.captureScreenshot', { format: 'png', clip })
  // Trim to the island itself (alpha over 30: its soft shadow and empty padding go), in the page's own canvas.
  const trimmed = (await send('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(async () => {
    const img = new Image(); img.src = 'data:image/png;base64,${data}'; await img.decode()
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
    const x = c.getContext('2d'); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data
    let l = c.width, t = c.height, r = 0, b = 0
    for (let y = 0; y < c.height; y++) for (let i = 0; i < c.width; i++) if (d[(y * c.width + i) * 4 + 3] > 30) { if (i < l) l = i; if (i > r) r = i; if (y < t) t = y; if (y > b) b = y }
    const o = document.createElement('canvas'); o.width = r - l + 1; o.height = b - t + 1
    o.getContext('2d').drawImage(c, -l, -t); return o.toDataURL('image/png').split(',')[1] })()` })).result.value
  writeFileSync(`${outDir}/${screen}-${state}.png`, Buffer.from(trimmed, 'base64'))
}
ws.close(); chrome.kill()
