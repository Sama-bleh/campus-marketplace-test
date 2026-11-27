// SERVICE B routes (owner: Marvel).
const express = require('express');
const c = require('../controllers/listingsController');
const { requireAuth } = require('../middleware/auth');

const listings = express.Router();
listings.use(requireAuth); // campus-only marketplace: browsing needs a login too
listings.get('/', c.search);
listings.post('/', c.create);
listings.get('/mine', c.listMine); // must come BEFORE '/:id', otherwise "mine" is read as an id
listings.get('/:id', c.getOne);
listings.put('/:id', c.update);
listings.patch('/:id/status', c.changeStatus);
listings.delete('/:id', c.remove);

const uploads = express.Router();
uploads.use(requireAuth);
uploads.post('/signatures', c.createUploadSignature);

module.exports = { listings, uploads };
