import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEGAL_POLICY_SECTIONS,
  STOP_USE_NOTICE,
  getPolicySection,
  isServiceBlockedByDisagreement,
} from './legalPolicies';

test('LEGAL_POLICY_SECTIONS covers all 5 protective legal areas', () => {
  const ids = LEGAL_POLICY_SECTIONS.map((s) => s.id);
  assert.deepEqual(ids, ['terms', 'operations', 'medical', 'liability', 'privacy']);
  for (const section of LEGAL_POLICY_SECTIONS) {
    assert.ok(section.title.length > 0);
    assert.ok(section.clauses.length >= 3);
  }
});

test('STOP_USE_NOTICE and terms explicitly instruct users who disagree to stop using the service', () => {
  assert.match(STOP_USE_NOTICE, /stop using our service/i);
  const terms = getPolicySection('terms');
  const fullText = terms.clauses.map((c) => c.body).join(' ');
  assert.match(fullText, /stop using our service immediately/i);
});

test('operations, medical, and liability sections include AI disclosure, no medical advice, limitation of liability, and indemnification', () => {
  const opsText = getPolicySection('operations').clauses.map((c) => c.body).join(' ');
  const medText = getPolicySection('medical').clauses.map((c) => c.body).join(' ');
  const liabText = getPolicySection('liability').clauses.map((c) => c.body).join(' ');

  assert.match(opsText, /Gemini/i);
  assert.match(opsText, /sole and final discretion/i);
  assert.match(medText, /Not|Nothing on this platform constitutes medical advice/i);
  assert.match(medText, /AED/i);
  assert.match(liabText, /AS IS/i);
  assert.match(liabText, /indemnify/i);
  assert.match(liabText, /shall not be liable/i);
});

test('isServiceBlockedByDisagreement blocks service only when explicitly declined', () => {
  assert.equal(isServiceBlockedByDisagreement('undecided'), false);
  assert.equal(isServiceBlockedByDisagreement('accepted'), false);
  assert.equal(isServiceBlockedByDisagreement('declined'), true);
});
