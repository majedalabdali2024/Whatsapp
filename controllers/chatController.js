import { getChatList, isExists, waitForConnection, sendMessage, formatPhone, formatGroup, sendMediaMessage } from './../whatsapp.js'
import response from './../response.js'
import logger from './../logger.js'
import { maskJid } from './../maskJid.js'
import { enqueue, setLogger } from './../sendQueue.js'
import { notifyStatus } from './../statusWebhook.js'

setLogger(logger)

/**
 * يضع الإرسال في طابور الجلسة (فاصل MIN_SEND_INTERVAL_MS بين الرسائل) ويعود فورًا.
 * نأخذ الجلسة وقت الإرسال الفعلي لأن إعادة الاتصال تستبدل كائن الجلسة،
 * وننتظر حتى دقيقتين إن صادف الإرسال إعادة اتصال دورية بدل أن تضيع الرسالة.
 * مع `ref` من المستدعي تُبلَّغ النتيجة الفعلية (sent/failed) عبر statusWebhook.js.
 */
const queueSend = (sessionId, jid, doSend, ref = null) =>
    enqueue(
        sessionId,
        async () => {
            try {
                const session = await waitForConnection(sessionId, 120000)
                if (!session) throw new Error('Session not connected at send time')
                const result = await doSend(session)
                notifyStatus({ ref, sessionId, status: 'sent', messageId: result?.key?.id ?? null })
            } catch (error) {
                notifyStatus({ ref, sessionId, status: 'failed', error: error?.message ?? 'Send failed' })
                throw error
            }
        },
        { receiver: maskJid(jid), ref }
    )

/** مرجع الرسالة من المستدعي (معرّف سجل الإرسال عنده)؛ نص قصير آمن فقط. */
const readRef = (raw) => {
    const s = String(raw ?? '').trim()
    return /^[A-Za-z0-9_-]{1,64}$/.test(s) ? s : null
}

/** الجلسة المتصلة أو رد 503 (النظام المستدعي يعيد المحاولة لاحقًا). */
const connectedOr503 = async (res) => {
    const session = await waitForConnection(res.locals.sessionId, 20000)
    if (!session) {
        response(res, 503, false, 'WhatsApp session is not connected right now. Try again later.', { connected: false })
    }
    return session
}

/** Phone or WhatsApp group JID (@g.us). */
const resolveReceiver = (raw) => {
    const s = String(raw ?? '').trim()
    if (s.endsWith('@g.us') || /@g\.us$/i.test(s)) {
        return { jid: formatGroup(s), isGroup: true }
    }
    // Also accept bare group id like 1203630...-... without suffix if contains hyphen typical of groups
    if (/^\d{10,}-\d+$/.test(s)) {
        return { jid: formatGroup(s), isGroup: true }
    }
    return { jid: formatPhone(s), isGroup: false }
}

const getList = (req, res) => {
    return response(res, 200, true, '', getChatList(res.locals.sessionId))
}

const send = async (req, res) => {
    const session = await connectedOr503(res)
    if (!session) return
    const { jid, isGroup } = resolveReceiver(req.body.receiver)
    const { message } = req.body

    try {
        const exists = await isExists(session, jid, isGroup)

        if (!exists) {
            return response(res, 400, false, isGroup ? 'The group is not exists.' : 'The receiver number is not exists.')
        }

        const ref = readRef(req.body.ref)
        const { position, etaSeconds } = queueSend(res.locals.sessionId, jid, (s) =>
            sendMessage(s, jid, { text: message }), ref
        )

        response(res, 200, true, 'The message has been successfully sent.', { queued: true, position, etaSeconds, ref })
    } catch {
        response(res, 500, false, 'Failed to send the message.')
    }
}

const sendMedia = async (req, res) => {
    const session = await connectedOr503(res)
    if (!session) return
    const { jid, isGroup } = resolveReceiver(req.body.receiver)
    const mimetype = req.body.mimeType
    const filename = req.body.fileName
    const caption = req.body.caption
    const message = req.body.message

    try {
        const exists = await isExists(session, jid, isGroup)

        if (!exists) {
            return response(res, 400, false, isGroup ? 'The group is not exists.' : 'The receiver number is not exists.')
        }

        const ref = readRef(req.body.ref)
        const { position, etaSeconds } = queueSend(res.locals.sessionId, jid, (s) =>
            sendMediaMessage(s, jid, message, mimetype, filename, caption), ref
        )

        response(res, 200, true, 'The message has been successfully sent.', { queued: true, position, etaSeconds, ref })
    } catch {
        response(res, 500, false, 'Failed to send the message.')
    }
}

const sendBulk = async (req, res) => {
    const session = await connectedOr503(res)
    if (!session) return
    const errors = []
    let queued = 0

    for (const [key, data] of req.body.entries()) {
        if (!data.receiver || !data.message) {
            errors.push(key)
            continue
        }

        const { jid, isGroup } = resolveReceiver(data.receiver)
        data.receiver = jid

        try {
            const exists = await isExists(session, jid, isGroup)

            if (!exists) {
                errors.push(key)
                continue
            }

            const text = data.message
            queueSend(res.locals.sessionId, jid, (s) => sendMessage(s, jid, { text }), readRef(data.ref))
            queued++
        } catch {
            errors.push(key)
        }
    }

    if (errors.length === 0) {
        return response(res, 200, true, 'All messages has been successfully sent.', { queued })
    }

    const isAllFailed = errors.length === req.body.length

    response(
        res,
        isAllFailed ? 500 : 200,
        !isAllFailed,
        isAllFailed ? 'Failed to send all messages.' : 'Some messages has been successfully sent.',
        { errors, queued }
    )
}

export { getList, send, sendBulk, sendMedia }
