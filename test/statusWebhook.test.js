import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'crypto'

process.env.STATUS_WEBHOOK_URL = 'https://imdad.invalid/webhooks/whatsapp/status'
process.env.STATUS_WEBHOOK_SECRET = 's3cret'

const { configure, notifyStatus, onMessagesUpdate } = await import('../statusWebhook.js')

let calls = []
beforeEach(() => {
    calls = []
    configure({ fetchImpl: async (url, init) => { calls.push({ url, init }); return { ok: true, status: 200 } } })
})
const flush = () => new Promise((r) => setImmediate(r))
const bodyOf = (i) => JSON.parse(calls[i].init.body)

test('sent/failed are posted with a valid HMAC signature over the exact body', async () => {
    notifyStatus({ ref: 'log-1', sessionId: 's1', status: 'sent', messageId: 'M1' })
    await flush()
    assert.equal(calls.length, 1)
    const { body, headers } = calls[0].init
    const expected = 'sha256=' + createHmac('sha256', 's3cret').update(body).digest('hex')
    assert.equal(headers['x-wa-signature'], expected)
    assert.deepEqual({ ...bodyOf(0), ts: 0 }, { ref: 'log-1', sessionId: 's1', status: 'sent', messageId: 'M1', error: null, ts: 0 })
})

test('no ref = nothing is posted (other systems using the service are unaffected)', async () => {
    notifyStatus({ ref: null, sessionId: 's1', status: 'sent', messageId: 'M9' })
    await flush()
    assert.equal(calls.length, 0)
})

test('delivered/read come only for tracked messages of the same session', async () => {
    notifyStatus({ ref: 'log-2', sessionId: 's1', status: 'sent', messageId: 'M2' })
    await flush()
    onMessagesUpdate('s1', [
        { key: { id: 'M2', fromMe: true }, update: { status: 3 } },
        { key: { id: 'UNKNOWN', fromMe: true }, update: { status: 3 } },
        { key: { id: 'M2', fromMe: false }, update: { status: 4 } },
    ])
    onMessagesUpdate('s2', [{ key: { id: 'M2', fromMe: true }, update: { status: 4 } }])
    onMessagesUpdate('s1', [{ key: { id: 'M2', fromMe: true }, update: { status: 4 } }])
    await flush()
    assert.deepEqual(calls.slice(1).map((_, i) => [bodyOf(i + 1).ref, bodyOf(i + 1).status]), [['log-2', 'delivered'], ['log-2', 'read']])
})

test('a 4xx rejection is not retried', async () => {
    configure({ fetchImpl: async (url, init) => { calls.push({ url, init }); return { ok: false, status: 401 } } })
    notifyStatus({ ref: 'log-3', sessionId: 's1', status: 'failed', error: 'x' })
    await new Promise((r) => setTimeout(r, 50))
    assert.equal(calls.length, 1)
})
