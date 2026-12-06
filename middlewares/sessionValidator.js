import { getSession } from '../whatsapp.js'
import response from './../response.js'

const validate = (req, res, next) => {
    const sessionId = req.query.id
    const session = getSession(sessionId)

    if (!session) {
        return response(res, 404, false, 'Session not found.')
    }

    // الرقم أُلغي ربطه: لا نقبل الإرسال ونعيد 409 بدل «تم الإرسال» ثم ضياع الرسالة بصمت
    if (session.loggedOut === true) {
        return response(res, 409, false, 'Session is logged out; re-link it by scanning a new QR.', {
            connected: false,
            loggedOut: true,
        })
    }

    res.locals.sessionId = sessionId
    next()
}

export default validate
