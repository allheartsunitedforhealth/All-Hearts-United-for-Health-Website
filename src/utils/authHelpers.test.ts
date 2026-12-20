import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractFirebaseAuthCode,
  formatGoogleAuthError,
  shouldFallbackToRedirect,
} from './authHelpers.ts';

test('extractFirebaseAuthCode reads code property or message parenthesis code', () => {
  assert.equal(
    extractFirebaseAuthCode({ code: 'auth/popup-blocked', message: 'blocked' }),
    'auth/popup-blocked'
  );
  assert.equal(
    extractFirebaseAuthCode(new Error('Firebase: Error (auth/unauthorized-domain).')),
    'auth/unauthorized-domain'
  );
  assert.equal(extractFirebaseAuthCode(new Error('Unknown failure')), '');
});

test('shouldFallbackToRedirect returns true only outside iframes for popup-blocked/unsupported', () => {
  assert.equal(
    shouldFallbackToRedirect({ code: 'auth/popup-blocked' }, false),
    true
  );
  assert.equal(
    shouldFallbackToRedirect({ code: 'auth/operation-not-supported-in-this-environment' }, false),
    true
  );
  assert.equal(
    shouldFallbackToRedirect({ code: 'auth/popup-blocked' }, true),
    false
  );
  assert.equal(
    shouldFallbackToRedirect({ code: 'auth/popup-closed-by-user' }, false),
    false
  );
});

test('formatGoogleAuthError formats helpful iframe and domain messages', () => {
  const iframeMsg = formatGoogleAuthError(
    { code: 'auth/popup-blocked' },
    { inIframe: true }
  );
  assert.match(iframeMsg, /new tab/i);

  const domainMsg = formatGoogleAuthError(
    { code: 'auth/unauthorized-domain' },
    { hostname: 'allhearts.vercel.app' }
  );
  assert.match(domainMsg, /allhearts\.vercel\.app/);
  assert.match(domainMsg, /Authorized domains/i);
  assert.match(domainMsg, /heroic-visitor-cpd8p/);

  const accessMsg = formatGoogleAuthError(
    { code: 'auth/access-denied' },
    { hostname: 'allhearts.vercel.app' }
  );
  assert.match(accessMsg, /Test User/i);
  assert.match(accessMsg, /heroic-visitor-cpd8p/);
});
