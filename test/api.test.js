const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/server');
process.env.JWT_SECRET = 'test-secret-with-at-least-thirty-two-characters';

test('version endpoint and ride validation respond correctly', async () => {
  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    listener.once('error', reject);
  });
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const version = await fetch(`${base}/api/version`).then(r => r.json());
    assert.equal(version.version, require('../package.json').version);
    const invalid = await fetch(`${base}/api/rides`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ available_seats: -1 }) });
    assert.equal(invalid.status, 401);
    const booking = await fetch(`${base}/api/rides/1/join`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ passenger_name: 'A', passenger_phone: '123', seats_requested: 0 }) });
    assert.equal(booking.status, 401);
    const metrics = await fetch(`${base}/metrics`).then(r => r.text());
    assert.match(metrics, /unipool_http_requests_total/);
  } finally { server.close(); }
});
