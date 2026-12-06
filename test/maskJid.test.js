import { test } from 'node:test'
import assert from 'node:assert/strict'
import { maskJid } from '../maskJid.js'

test('phone numbers keep only the last 3 digits', () => {
    assert.equal(maskJid('966500000123@s.whatsapp.net'), '••••123@s.whatsapp.net')
    assert.equal(maskJid('123456789012345@lid'), '••••345@lid')
    assert.equal(maskJid('966500000123'), '••••123')
})

test('group ids and empty values are left as is', () => {
    assert.equal(maskJid('120363000000000000@g.us'), '120363000000000000@g.us')
    assert.equal(maskJid(undefined), undefined)
})
