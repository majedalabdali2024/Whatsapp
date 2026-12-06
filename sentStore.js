/**
 * مخزن الرسائل المرسلة: عندما يفشل جوال المستلم في فك تشفير رسالة يطلب إعادة إرسالها،
 * وتحتاج Baileys نص الرسالة الأصلي (getMessage). بدونه تبقى عند المستلم
 * «في انتظار هذه الرسالة». نحفظها في الذاكرة وعلى القرص الدائم حتى تنجو من إعادة التشغيل.
 */
import { mkdirSync, writeFileSync, readFileSync, readdirSync, statSync, rmSync } from 'fs'
import { join } from 'path'
import { BufferJSON, proto } from '@whiskeysockets/baileys'

const MEMORY_MAX = 2000
const KEEP_MS = 7 * 24 * 60 * 60 * 1000
const PRUNE_EVERY = 200

const safe = (s) => String(s).replace(/[^A-Za-z0-9_-]/g, '_')

const createSentStore = (root) => {
    const memory = new Map()
    let writes = 0
    const dirFor = (sessionId) => join(root, 'sent', safe(sessionId))

    const prune = (dir) => {
        try {
            const now = Date.now()
            for (const f of readdirSync(dir)) {
                const p = join(dir, f)
                if (now - statSync(p).mtimeMs > KEEP_MS) rmSync(p, { force: true })
            }
        } catch {
            /* ignore */
        }
    }

    const remember = (sessionId, result) => {
        const id = result?.key?.id
        if (!id || !result.message) return
        const key = `${sessionId}:${id}`
        memory.set(key, result.message)
        if (memory.size > MEMORY_MAX) memory.delete(memory.keys().next().value)

        try {
            const dir = dirFor(sessionId)
            mkdirSync(dir, { recursive: true })
            writeFileSync(join(dir, `${safe(id)}.json`), JSON.stringify(result.message, BufferJSON.replacer))
            if (++writes % PRUNE_EVERY === 0) prune(dir)
        } catch {
            /* الذاكرة تكفي إن تعذّر القرص */
        }
    }

    const get = (sessionId, id) => {
        if (!id) return undefined
        const cached = memory.get(`${sessionId}:${id}`)
        if (cached) return cached
        try {
            const raw = readFileSync(join(dirFor(sessionId), `${safe(id)}.json`), 'utf8')
            return proto.Message.fromObject(JSON.parse(raw, BufferJSON.reviver))
        } catch {
            return undefined
        }
    }

    return { remember, get }
}

export { createSentStore }
