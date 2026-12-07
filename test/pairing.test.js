import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

process.env.WHATSAPP_SESSIONS_PATH = mkdtempSync(join(tmpdir(), 'wa-'))
const { requestPairing, linkedAccount } = await import('../whatsapp.js')

test('pairing rejects a number that is too short or too long, before touching WhatsApp', async () => {
    await assert.rejects(requestPairing('s1', '12345'), (e) => e.status === 422)
    await assert.rejects(requestPairing('s1', '+1234567890123456'), (e) => e.status === 422)
})

test('linked account: digits of the phone and the WhatsApp name', () => {
    assert.deepEqual(linkedAccount({ me: { id: '966551234821:12@s.whatsapp.net', name: 'Najah Co' } }), { phone: '966551234821', name: 'Najah Co' })
    assert.deepEqual(linkedAccount({ me: { id: '966551234821@s.whatsapp.net', name: '~' } }), { phone: '966551234821', name: null })
    assert.equal(linkedAccount({}), null)
})
