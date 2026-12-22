import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { parseOrderInput } from '../dist/order-input.js';
import { saveOrder } from '../dist/order-service.js';

const body = {
  requestId: '550e8400-e29b-41d4-a716-446655440000',
  name: 'Client Test', phone: '+221770000000', fulfillment: 'pickup',
  payment: 'cash', items: [{ id: 'hijab-test', quantity: 2 }], totalFcfa: 1,
};

test('order validation discards browser totals and checks delivery address', () => {
  assert.ok(parseOrderInput(body));
  assert.equal('totalFcfa' in parseOrderInput(body), false);
  assert.equal(parseOrderInput({ ...body, fulfillment: 'delivery' }), null);
  assert.ok(parseOrderInput({ ...body, fulfillment: 'delivery', address: 'Adresse de test' }));
  assert.equal(parseOrderInput({ ...body, payment: 'card' }), null);
  assert.equal(parseOrderInput({ ...body, items: [...body.items, ...body.items] }), null);
  assert.equal(parseOrderInput({ ...body, items: [{id: 'hijab-test', quantity: 0}] }), null);
});

test('receipt comes from the insert, not from the client', async () => {
  const db = { query: async (sql, params) => {
    assert.match(sql, /catalog\.public_products/);
    assert.match(sql, /ON CONFLICT \(request_id\) DO NOTHING/);
    assert.deepEqual(JSON.parse(params[6]), [{ id: 'hijab-test', quantity: 2 }]);
    return { rows: [{ id: 'receipt', subtotal_fcfa: 4000, total_fcfa: 4000 }] };
  } };
  assert.deepEqual(await saveOrder(db, parseOrderInput(body)), {
    id: 'receipt', subtotalFcfa: 4000, totalFcfa: 4000, status: 'pending_confirmation',
  });
  assert.equal(await saveOrder({ query: async () => ({ rows: [] }) }, parseOrderInput(body)), null);
});
