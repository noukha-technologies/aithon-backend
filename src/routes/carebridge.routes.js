'use strict';

const express = require('express');
const requireAuth = require('../middleware/requireAuth');
const requireDb = require('../middleware/requireDb');
const uploadSingle = require('../middleware/upload');
const patients = require('../controllers/patients.controller');
const sessions = require('../controllers/sessions.controller');
const records = require('../controllers/records.controller');
const family = require('../controllers/family.controller');

// Same envelope as the auth routes: { status: "ok", data: ... }. Errors keep { status: "error", message }.
function envelope(req, res, next) {
  const json = res.json.bind(res);
  res.json = (body) => (body && body.status !== undefined ? json(body) : json({ status: 'ok', data: body }));
  next();
}

// All CareBridge routes. Full contract: docs/CAREBRIDGE_API.md
const patientsRouter = express.Router();
patientsRouter.use(envelope, requireDb, requireAuth);
patientsRouter.post('/', patients.create);
patientsRouter.get('/', patients.list);
patientsRouter.get('/:id', patients.get);
patientsRouter.patch('/:id', patients.update);
// Family (owner + helpers) and sharing history. Flow-Review F3-3.
patientsRouter.get('/:id/family', family.listFamily);
patientsRouter.post('/:id/family', family.addFamilyMember);
patientsRouter.delete('/:id/family/:userId', family.removeFamilyMember);
patientsRouter.get('/:id/share-log', family.listShareLog);
patientsRouter.post('/:id/share-log', family.addShareLog);

const sessionsRouter = express.Router();
sessionsRouter.use(envelope, requireDb, requireAuth);
sessionsRouter.post('/', sessions.create);
sessionsRouter.get('/', sessions.list);
sessionsRouter.get('/:id', sessions.get);
sessionsRouter.patch('/:id', sessions.update);
sessionsRouter.get('/:id/checklist', sessions.checklist);
sessionsRouter.patch('/:id/checklist/:key', sessions.updateChecklistItem);
sessionsRouter.get('/:id/gaps', sessions.gaps);
sessionsRouter.post('/:id/documents', uploadSingle, sessions.uploadDocument);
sessionsRouter.get('/:id/documents', sessions.listDocuments);
sessionsRouter.get('/:id/facts', sessions.listFacts);
sessionsRouter.post('/:id/facts', sessions.addFact);
sessionsRouter.post('/:id/facts/bulk-verify', sessions.bulkVerify);
sessionsRouter.get('/:id/history', sessions.history);
sessionsRouter.post('/:id/summary', sessions.summary);
sessionsRouter.post('/:id/share', sessions.createShare);
sessionsRouter.get('/:id/share', sessions.listShares);

const documentsRouter = express.Router();
documentsRouter.use(envelope, requireDb, requireAuth);
documentsRouter.get('/:id', records.getDocument);
documentsRouter.get('/:id/file', records.documentFile);
documentsRouter.delete('/:id', records.deleteDocument);
documentsRouter.post('/:id/reextract', records.reextract);

const factsRouter = express.Router();
factsRouter.use(envelope, requireDb, requireAuth);
factsRouter.patch('/:id', records.updateFact);

// Public clinician access: no login, the unguessable token is the credential.
const shareRouter = express.Router();
shareRouter.use(envelope, requireDb);
shareRouter.get('/:token', records.publicShare);
shareRouter.get('/:token/documents/:docId/file', records.publicShareFile);
shareRouter.delete('/:token', requireAuth, records.revokeShare);

module.exports = { patientsRouter, sessionsRouter, documentsRouter, factsRouter, shareRouter };
