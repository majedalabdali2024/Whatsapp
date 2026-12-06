import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { proto } from '@whiskeysockets/baileys'
import { createSentStore } from '../sentStore.js'

const doc = () => ({
    key: { id: 'ABC123', remoteJid: '000@s.whatsapp.net', fromMe: true },
    message: proto.Message.fromObject({
        documentMessage: { fileName: 'invoice-1.pdf', mimetype: 'application/pdf', mediaKey: Buffer.from([1, 2, 3]) },
    }),
})

test('a sent message survives a restart (read back from disk)', () => {
    const root = mkdtempSync(join(tmpdir(), 'sent-'))
    createSentStore(root).remember('s1', doc())

    // مخزن جديد بذاكرة فارغة = عملية جديدة بعد إعادة التشغيل، فالقراءة من القرص
    const msg = createSentStore(root).get('s1', 'ABC123')
    assert.equal(msg.documentMessage.fileName, 'invoice-1.pdf')
    assert.deepEqual(Buffer.from(msg.documentMessage.mediaKey), Buffer.from([1, 2, 3]))
})

test('messages are kept per session; unknown ids return undefined', () => {
    const store = createSentStore(mkdtempSync(join(tmpdir(), 'sent-')))
    store.remember('s1', doc())
    assert.equal(store.get('s2', 'ABC123'), undefined)
    assert.equal(store.get('s1', 'nope'), undefined)
    assert.equal(store.get('s1', undefined), undefined)
})

test('results without a message are ignored', () => {
    const store = createSentStore(mkdtempSync(join(tmpdir(), 'sent-')))
    store.remember('s1', { key: { id: 'X' } })
    store.remember('s1', undefined)
    assert.equal(store.get('s1', 'X'), undefined)
})
