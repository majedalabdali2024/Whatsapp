/** يخفي رقم المستلم في السجلات: يبقي آخر 3 أرقام ونوع المعرّف فقط (مثل ••••567@s.whatsapp.net). */
const maskJid = (jid) => {
    if (!jid) return jid
    const s = String(jid)
    const at = s.indexOf('@')
    const user = at === -1 ? s : s.slice(0, at)
    const domain = at === -1 ? '' : s.slice(at)
    if (domain === '@g.us') return s // معرّف المجموعة ليس رقماً شخصياً
    return `••••${user.slice(-3)}${domain}`
}

export { maskJid }
