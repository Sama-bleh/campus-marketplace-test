// SERVICE C routes (owner: Mostafa).
const express = require('express');
const c = require('../controllers/requestsController');
const { requireAuth } = require('../middleware/auth');

const requests = express.Router();
requests.use(requireAuth);
requests.post('/', c.create);
requests.get('/', c.list);
requests.get('/:id', c.getOne);
requests.patch('/:id/status', c.changeStatus);
requests.get('/:id/messages', c.listMessages);   // nested resource: messages belong to a request
requests.post('/:id/messages', c.sendMessage);

const reports = express.Router();
reports.use(requireAuth);
reports.post('/', c.createReport);

module.exports = { requests, reports };
