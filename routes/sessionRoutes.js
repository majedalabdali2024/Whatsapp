import { Router } from 'express'
import { body } from 'express-validator'
import requestValidator from './../middlewares/requestValidator.js'
import * as controller from './../controllers/sessionController.js'

const router = Router()

router.get('/find/:id', controller.find)

router.get('/status/:id', controller.status)

router.get('/qr/:id', controller.qr)

router.post('/add', body('id').notEmpty(), body('isLegacy').notEmpty(), requestValidator, controller.add)

router.post('/pair', body('id').notEmpty(), body('phone').notEmpty(), requestValidator, controller.pair)

router.post('/disconnect/:id', controller.disconnect)

router.delete('/delete/:id', controller.del)

export default router
