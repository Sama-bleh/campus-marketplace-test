// Unit tests for the business rules. No database, no internet: run with  npm test
// Each test name = a row you can copy into the report's test table.
const test = require('node:test');
const assert = require('node:assert/strict');
const r = require('../src/rules/marketplaceRules');

const SELLER = 'seller-1';
const BUYER = 'buyer-1';
const listing = (status, sellerId = SELLER) => ({ id: 'l1', sellerId, status });

test('B: only the owner can edit a listing (403)', () => {
  assert.equal(r.canEdit(listing('available'), BUYER).status, 403);
});
test('B: owner can edit an available listing', () => {
  assert.equal(r.canEdit(listing('available'), SELLER).ok, true);
});
test('B: a reserved listing cannot be edited (409)', () => {
  assert.equal(r.canEdit(listing('reserved'), SELLER).code, 'LISTING_NOT_EDITABLE');
});
test('B: a reserved listing cannot be deleted (409)', () => {
  assert.equal(r.canDelete(listing('reserved'), SELLER).code, 'LISTING_RESERVED');
});
test('B: a hidden listing cannot be deleted by its owner (evidence kept)', () => {
  assert.equal(r.canDelete(listing('hidden'), SELLER).code, 'LISTING_UNDER_MODERATION');
});
test('B: cannot mark sold while a request is still pending', () => {
  assert.equal(r.canMarkSold(listing('reserved'), SELLER, { status: 'pending' }).code, 'REQUEST_PENDING');
});
test('B: can mark sold when the request was accepted', () => {
  assert.equal(r.canMarkSold(listing('reserved'), SELLER, { status: 'accepted' }).ok, true);
});
test('B: cannot mark an already sold listing as sold again', () => {
  assert.equal(r.canMarkSold(listing('sold'), SELLER, null).code, 'ALREADY_SOLD');
});
test('B: active listing limit is enforced', () => {
  assert.equal(r.canCreateListing(10, 10).code, 'LISTING_LIMIT_REACHED');
  assert.equal(r.canCreateListing(9, 10).ok, true);
});
test('B: hidden listings are invisible (404) to other students', () => {
  assert.equal(r.canView(listing('hidden'), { id: BUYER, role: 'student' }).status, 404);
});
test('B: hidden listings are visible to their owner and to admins', () => {
  assert.equal(r.canView(listing('hidden'), { id: SELLER, role: 'student' }).ok, true);
  assert.equal(r.canView(listing('hidden'), { id: 'admin-1', role: 'admin' }).ok, true);
});

test('C: buyers cannot request their own listing (403)', () => {
  assert.equal(r.canRequest(listing('available'), SELLER).code, 'OWN_LISTING');
});
test('C: a reserved listing cannot be reserved again (409)', () => {
  assert.equal(r.canRequest(listing('reserved'), BUYER).code, 'LISTING_RESERVED');
});
test('C: a sold listing cannot be requested (409)', () => {
  assert.equal(r.canRequest(listing('sold'), BUYER).status, 409);
});
test('C: a hidden listing cannot be requested (404)', () => {
  assert.equal(r.canRequest(listing('hidden'), BUYER).status, 404);
});
test('C: an available listing can be requested', () => {
  assert.equal(r.canRequest(listing('available'), BUYER).ok, true);
});

const request = (status) => ({ id: 'r1', buyerId: BUYER, sellerId: SELLER, status });
test('C: only the seller can accept', () => {
  assert.equal(r.canChangeRequestStatus(request('pending'), BUYER, 'accepted').code, 'ACTION_NOT_ALLOWED');
  assert.equal(r.canChangeRequestStatus(request('pending'), SELLER, 'accepted').ok, true);
});
test('C: only the buyer can cancel, also after acceptance', () => {
  assert.equal(r.canChangeRequestStatus(request('accepted'), SELLER, 'cancelled').status, 403);
  assert.equal(r.canChangeRequestStatus(request('accepted'), BUYER, 'cancelled').ok, true);
});
test('C: a declined request cannot be accepted (409)', () => {
  assert.equal(r.canChangeRequestStatus(request('declined'), SELLER, 'accepted').status, 409);
});
test('C: strangers cannot touch a request (403)', () => {
  assert.equal(r.canChangeRequestStatus(request('pending'), 'stranger', 'accepted').code, 'NOT_REQUEST_PARTICIPANT');
});
test('C: thread is closed after decline/cancel/complete', () => {
  assert.equal(r.isThreadOpen('pending'), true);
  assert.equal(r.isThreadOpen('accepted'), true);
  for (const s of ['declined', 'cancelled', 'completed']) assert.equal(r.isThreadOpen(s), false);
});
test('C: cannot report your own listing', () => {
  assert.equal(r.canReport(listing('available'), SELLER).code, 'OWN_LISTING');
});
test('C: auto-hide when the report threshold is reached', () => {
  assert.equal(r.shouldAutoHide(3, 3, 'available'), true);
  assert.equal(r.shouldAutoHide(2, 3, 'available'), false);
  assert.equal(r.shouldAutoHide(5, 3, 'sold'), false);
});

test('A: admins cannot be suspended through a report', () => {
  assert.equal(r.canApplyReportAction('suspend', 'available', 'admin').code, 'CANNOT_SUSPEND_ADMIN');
});
test('A: unknown moderation action is rejected (400)', () => {
  assert.equal(r.canApplyReportAction('delete-everything', 'available', 'student').status, 400);
});
test('A: a sold listing cannot be hidden', () => {
  assert.equal(r.canApplyReportAction('hide', 'sold', 'student').status, 409);
});
