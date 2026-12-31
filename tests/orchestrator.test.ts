import test from 'node:test';
import assert from 'node:assert/strict';
import { EventDrivenOrchestrator, Event } from '../src/index';

function orderSaga(o: EventDrivenOrchestrator, failAt?: string) {
  const calls: string[] = [];
  const step = (name: string) => async () => {
    calls.push(name);
    if (name === failAt) throw new Error(`${name} is down`);
    return `${name}-ok`;
  };
  o.registerAction('process-payment', step('process-payment'))
    .registerAction('refund', step('refund'))
    .registerAction('reserve-items', step('reserve-items'))
    .registerAction('unreserve', step('unreserve'))
    .registerAction('schedule-shipment', step('schedule-shipment'))
    .registerAction('cancel-shipment', step('cancel-shipment'));
  const saga = o.createSaga(
    [
      { id: 'payment', action: 'process-payment', compensation: 'refund' },
      { id: 'inventory', action: 'reserve-items', compensation: 'unreserve' },
      { id: 'shipping', action: 'schedule-shipment', compensation: 'cancel-shipment' },
    ],
    { orderId: 'A-1' }
  );
  return { saga, calls };
}

test('publishes events and calls subscribers', () => {
  const o = new EventDrivenOrchestrator();
  const seen: Event[] = [];
  o.subscribe('user.created', (e) => {
    seen.push(e);
  });
  const event = o.publishEvent('user.created', { userId: '123' }, 'auth-service');
  assert.equal(event.type, 'user.created');
  assert.equal(event.payload.userId, '123');
  assert.match(event.id, /^[0-9a-f-]{36}$/);
  assert.deepEqual(seen, [event]);
  assert.equal(o.getEventLog().length, 1);
});

test('wildcard subscribers see every event, and unsubscribe works', () => {
  const o = new EventDrivenOrchestrator();
  const types: string[] = [];
  const stop = o.subscribe('*', (e) => {
    types.push(e.type);
  });
  o.publishEvent('a', {}, 's');
  stop();
  o.publishEvent('b', {}, 's');
  assert.deepEqual(types, ['a']);
});

test('a throwing subscriber does not break the publisher', async () => {
  const o = new EventDrivenOrchestrator();
  o.subscribe('x', () => {
    throw new Error('boom');
  });
  o.subscribe('y', async () => {
    throw new Error('async boom');
  });
  o.publishEvent('x', {}, 's');
  o.publishEvent('y', {}, 's');
  await new Promise((r) => setImmediate(r));
  const failures = o.getEventLog().filter((e) => e.type === 'orchestrator.handler.failed');
  assert.deepEqual(failures.map((e) => e.payload.error), ['boom', 'async boom']);
});

test('a saga runs every step in order and shares results', async () => {
  const o = new EventDrivenOrchestrator();
  const seenResults: unknown[] = [];
  o.registerAction('first', () => 41);
  o.registerAction('second', (ctx) => {
    seenResults.push(ctx.results.one, ctx.data.orderId);
    return (ctx.results.one as number) + 1;
  });
  const saga = o.createSaga(
    [
      { id: 'one', action: 'first' },
      { id: 'two', action: 'second' },
    ],
    { orderId: 'A-1' }
  );
  const result = await o.executeSaga(saga.id);
  assert.equal(result.status, 'completed');
  assert.deepEqual(result.completedSteps, ['one', 'two']);
  assert.deepEqual(result.results, { one: 41, two: 42 });
  assert.deepEqual(seenResults, [41, 'A-1']);
  assert.deepEqual(
    o.getSagaEvents(saga.id).map((e) => e.type),
    ['saga.started', 'saga.step.completed', 'saga.step.completed', 'saga.completed']
  );
});

test('a failing step compensates completed steps in reverse order', async () => {
  const o = new EventDrivenOrchestrator();
  const { saga, calls } = orderSaga(o, 'schedule-shipment');
  const result = await o.executeSaga(saga.id);
  assert.equal(result.status, 'failed');
  assert.match(result.error ?? '', /Step "shipping" failed: schedule-shipment is down/);
  assert.deepEqual(result.completedSteps, ['payment', 'inventory']);
  assert.deepEqual(result.compensatedSteps, ['inventory', 'payment']);
  assert.deepEqual(calls, ['process-payment', 'reserve-items', 'schedule-shipment', 'unreserve', 'refund']);
  assert.deepEqual(
    o.getSagaEvents(saga.id).map((e) => e.type),
    [
      'saga.started',
      'saga.step.completed',
      'saga.step.completed',
      'saga.step.failed',
      'saga.compensation.executed',
      'saga.compensation.executed',
      'saga.failed',
    ]
  );
});

test('failure in the first step needs no compensation', async () => {
  const o = new EventDrivenOrchestrator();
  const { saga, calls } = orderSaga(o, 'process-payment');
  const result = await o.executeSaga(saga.id);
  assert.equal(result.status, 'failed');
  assert.deepEqual(result.compensatedSteps, []);
  assert.deepEqual(calls, ['process-payment']);
});

test('a compensation that throws is recorded and the others still run', async () => {
  const o = new EventDrivenOrchestrator();
  const { saga } = orderSaga(o, 'schedule-shipment');
  o.registerAction('unreserve', () => {
    throw new Error('warehouse offline');
  });
  const result = await o.executeSaga(saga.id);
  assert.deepEqual(result.compensatedSteps, ['payment']);
  assert.deepEqual(result.compensationErrors, { inventory: 'warehouse offline' });
  assert.ok(o.getSagaEvents(saga.id).some((e) => e.type === 'saga.compensation.failed'));
});

test('missing handlers fail the step, and missing compensations are skipped', async () => {
  const o = new EventDrivenOrchestrator();
  o.registerAction('pay', () => 'paid');
  const saga = o.createSaga([
    { id: 'pay', action: 'pay', compensation: 'not-registered' },
    { id: 'ship', action: 'ship' },
  ]);
  const result = await o.executeSaga(saga.id);
  assert.equal(result.status, 'failed');
  assert.match(result.error ?? '', /No handler registered for action "ship"/);
  assert.match(result.compensationErrors.pay, /No handler registered for compensation/);
  assert.ok(o.getSagaEvents(saga.id).some((e) => e.type === 'saga.compensation.skipped'));
});

test('invalid sagas are rejected', async () => {
  const o = new EventDrivenOrchestrator();
  assert.throws(() => o.createSaga([]), /at least one step/);
  assert.throws(() => o.createSaga([{ id: '', action: 'x' }]), /id and an action/);
  assert.throws(
    () =>
      o.createSaga([
        { id: 'a', action: 'x' },
        { id: 'a', action: 'y' },
      ]),
    /Duplicate step id/
  );
  await assert.rejects(o.executeSaga('nope'), /not found/);
});

test('a saga runs only once', async () => {
  const o = new EventDrivenOrchestrator();
  o.registerAction('x', () => undefined);
  const saga = o.createSaga([{ id: 'a', action: 'x' }]);
  assert.equal(saga.status, 'pending');
  await o.executeSaga(saga.id);
  await assert.rejects(o.executeSaga(saga.id), /already run/);
  assert.equal(o.getSaga(saga.id)?.status, 'completed');
});
