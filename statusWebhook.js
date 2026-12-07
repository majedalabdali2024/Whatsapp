/**
 * إبلاغ النظام المستدعي (IMDAD) بحالة كل رسالة أرسلها مع مرجع `ref`:
 * sent / failed من الطابور، و delivered / read من تأكيدات واتساب (messages.update).
 *
 * - يعمل فقط عند ضبط STATUS_WEBHOOK_URL و STATUS_WEBHOOK_SECRET، وفقط للرسائل التي أُرسلت بمرجع.
 * - الجسم موقّع: الترويسة X-WA-Signature = sha256=<HMAC-SHA256(secret, body)>، والجسم يحمل `ts` لمنع إعادة الإرسال.
 * - المحاولة حتى 4 مرات بتأخير متزايد؛ الفشل يُسجَّل ولا يوقف الإرسال.
 */
import { createHmac } from 'crypto'

const TRACK_MAX = 10000
const RETRY_DELAYS_MS = [0, 2000, 10000, 60000]

/** messageId -> { ref, sessionId } للرسائل المرسلة بمرجع (لربط تأكيدات الوصول/القراءة بها). */
const tracked = new Map()

let log = { warn: () => {}, info: () => {} }
let doFetch = (...args) => fetch(...args)

const configure = ({ logger, fetchImpl } = {}) => {
    if (logger) log = logger
    if (fetchImpl) doFetch = fetchImpl
}

const settings = () => ({
    url: process.env.STATUS_WEBHOOK_URL ?? '',
    secret: process.env.STATUS_WEBHOOK_SECRET ?? '',
})

const isEnabled = () => {
    const { url, secret } = settings()
    return url !== '' && secret !== ''
}

const sign = (secret, body) => `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`

const post = async (payload, attempt = 0) => {
    const { url, secret } = settings()
    const body = JSON.stringify({ ...payload, ts: Math.floor(Date.now() / 1000) })
    try {
        const res = await doFetch(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-wa-signature': sign(secret, body) },
            body,
            signal: AbortSignal.timeout(10000),
        })
        // 4xx (غير 429) = رفض نهائي من المستقبِل، لا فائدة من الإعادة
        if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) {
            if (!res.ok) log.warn('Status webhook rejected', { ref: payload.ref, status: res.status })
            return
        }
        throw new Error(`HTTP ${res.status}`)
    } catch (error) {
        const next = attempt + 1
        if (next >= RETRY_DELAYS_MS.length) {
            log.warn('Status webhook gave up', { ref: payload.ref, status: payload.status, error: error?.message })
            return
        }
        setTimeout(() => post(payload, next), RETRY_DELAYS_MS[next])
    }
}

/** يبلّغ بحالة رسالة مرسلة بمرجع. لا شيء إن لم يُضبط الـ webhook أو لا مرجع. */
const notifyStatus = ({ ref, sessionId, status, messageId = null, error = null }) => {
    if (!ref || !isEnabled()) return
    if (messageId && status === 'sent') {
        tracked.set(messageId, { ref, sessionId })
        if (tracked.size > TRACK_MAX) tracked.delete(tracked.keys().next().value)
    }
    post({ ref, sessionId, status, messageId, error: error ? String(error).slice(0, 300) : null })
}

/** حالات Baileys (proto.WebMessageInfo.Status): 3 = وصلت، 4 = قُرئت، 5 = شُغّلت (صوت/فيديو). */
const ACK_STATUS = { 3: 'delivered', 4: 'read', 5: 'read' }

/** من حدث messages.update: يبلّغ بالوصول/القراءة للرسائل المتتبَّعة فقط. */
const onMessagesUpdate = (sessionId, updates) => {
    if (!isEnabled()) return
    for (const { key, update } of updates ?? []) {
        if (!key?.fromMe || update?.status == null) continue
        const status = ACK_STATUS[update.status]
        const entry = tracked.get(key.id)
        if (!status || !entry || entry.sessionId !== sessionId) continue
        if (status === 'read') tracked.delete(key.id)
        post({ ref: entry.ref, sessionId, status, messageId: key.id, error: null })
    }
}

export { configure, notifyStatus, onMessagesUpdate, sign, isEnabled }
