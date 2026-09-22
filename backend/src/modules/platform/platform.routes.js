const express = require('express');
const platformController = require('./platform.controller');
const { auth, requirePanel } = require('../../common/middlewares/auth');
const {
  createClientSchema,
  updateClientSchema,
  updateClientStatusSchema,
  createPlanSchema,
  updateClientModulesSchema,
  validate
} = require('./platform.validation');

const router = express.Router();

router.use(auth, requirePanel('super_admin'));

router.post('/clients', validate(createClientSchema), platformController.createClient);
router.get('/clients', platformController.listClients);
router.get('/clients/:id', platformController.getClient);
router.put('/clients/:id', validate(updateClientSchema), platformController.updateClient);
router.delete('/clients/:id', platformController.deleteClient);
router.patch('/clients/:id/status', validate(updateClientStatusSchema), platformController.updateClientStatus);
router.get('/plans', platformController.listPlans);
router.post('/plans', validate(createPlanSchema), platformController.createPlan);
router.get('/modules', platformController.listModules);
router.patch('/clients/:id/modules', validate(updateClientModulesSchema), platformController.updateClientModules);
router.get('/users', platformController.listUsers);
router.get('/audit-logs', platformController.listAuditLogs);

module.exports = router;
