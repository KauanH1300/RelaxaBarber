import assert from 'node:assert/strict';

export function comCsrfEquipe(responder) {
  return async (config) => {
    if (config.url === '/auth/csrf') {
      assert.equal(config.method, 'post');
      assert.equal(config.withCredentials, true);
      return { status: 200, data: { csrf: 'csrf-fixture' }, headers: {}, config };
    }
    if (['post', 'put', 'patch', 'delete'].includes(config.method)) {
      assert.equal(config.withCredentials, true);
      assert.equal(config.headers.get('X-Equipe-CSRF'), 'csrf-fixture');
      assert.equal(config.headers.get('Authorization'), undefined);
    }
    return responder(config);
  };
}
