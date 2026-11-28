/**
 * Security Rules Specification Verification Suite for Multiplex Firestore Rules
 * Verifies the "Dirty Dozen" adversarial payloads against /users/{userId}/albums/{albumId}.
 */

export const DIRTY_DOZEN_CASES = [
  {
    name: '1. Unauthenticated access denied',
    auth: null,
    operation: 'get',
    path: '/users/user1/albums/active',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Cross-user read denied',
    auth: { uid: 'attacker', email_verified: true },
    operation: 'get',
    path: '/users/victim/albums/active',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Cross-user list scraping denied',
    auth: { uid: 'attacker', email_verified: true },
    operation: 'list',
    path: '/users/victim/albums',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Identity spoofing on create denied',
    auth: { uid: 'user1', email_verified: true },
    operation: 'create',
    path: '/users/user1/albums/active',
    payload: { id: 'active', ownerId: 'victim' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Unverified email write denied',
    auth: { uid: 'user1', email_verified: false },
    operation: 'create',
    path: '/users/user1/albums/active',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Shadow field injection denied',
    auth: { uid: 'user1', email_verified: true },
    operation: 'create',
    path: '/users/user1/albums/active',
    payload: { id: 'active', ownerId: 'user1', isVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. ID poisoning denied',
    auth: { uid: 'user1', email_verified: true },
    operation: 'create',
    path: `/users/user1/albums/${'a'.repeat(130)}`,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Post-lock mutation denied',
    auth: { uid: 'user1', email_verified: true },
    operation: 'update',
    existing: { isLocked: true, ownerId: 'user1' },
    payload: { isLocked: false, title: 'Tampered' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Post-lock deletion denied',
    auth: { uid: 'user1', email_verified: true },
    operation: 'delete',
    existing: { isLocked: true, ownerId: 'user1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Immutable ownerId tampering denied',
    auth: { uid: 'user1', email_verified: true },
    operation: 'update',
    existing: { isLocked: false, ownerId: 'user1' },
    payload: { ownerId: 'user2' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Value type poisoning denied',
    auth: { uid: 'user1', email_verified: true },
    operation: 'update',
    existing: { isLocked: false, ownerId: 'user1' },
    payload: { tracks: 'invalid-string' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Client timestamp forgery denied',
    auth: { uid: 'user1', email_verified: true },
    operation: 'create',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
];
