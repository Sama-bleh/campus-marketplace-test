const test = require('node:test');
const assert = require('node:assert/strict');
const v = require('../src/utils/validators');

test('A: university e-mail domains are enforced', () => {
  assert.equal(v.isUniversityEmail('sara@bue.edu.eg', ['bue.edu.eg']), true);
  assert.equal(v.isUniversityEmail('sara@students.bue.edu.eg', ['bue.edu.eg']), true);
  assert.equal(v.isUniversityEmail('sara@gmail.com', ['bue.edu.eg']), false);
  assert.equal(v.isUniversityEmail('sara@fakebue.edu.eg', ['bue.edu.eg']), false); // look-alike domain
});
test('A: e-mails are normalised to lower case', () => {
  assert.equal(v.normalizeEmail('  Sara@BUE.edu.eg '), 'sara@bue.edu.eg');
});
test('A: password strength rules', () => {
  assert.equal(v.isStrongPassword('short1'), false);
  assert.equal(v.isStrongPassword('onlyletters'), false);
  assert.equal(v.isStrongPassword('12345678'), false);
  assert.equal(v.isStrongPassword('goodPass123'), true);
  assert.equal(v.isStrongPassword('a1'.repeat(40)), false); // over bcrypt's 72-byte limit
});
test('B: price validation', () => {
  assert.equal(v.isPrice(150), true);
  assert.equal(v.isPrice(19.99), true);
  assert.equal(v.isPrice(-5), false);
  assert.equal(v.isPrice('150'), false); // must be a JSON number, not text
  assert.equal(v.isPrice(1.234), false);
});
test('B: LIKE wildcards in search text are escaped', () => {
  assert.equal(v.escapeLike('100%_off'), '100\\%\\_off');
});
test('ids must be UUIDs', () => {
  assert.equal(v.isUuid('7c0e9a43-2a1c-4c38-9a2a-3b3f2f6b8e11'), true);
  assert.equal(v.isUuid("1' OR '1'='1"), false);
});
