// Run with: npm run example
// An order saga where shipping fails, so inventory and payment are undone.
import { EventDrivenOrchestrator } from '../src/index';

async function main(): Promise<void> {
  const orchestrator = new EventDrivenOrchestrator();
  const failShipping = !process.argv.includes('--ok');

  orchestrator
    .registerAction('process-payment', (ctx) => `charged ${ctx.data.total}`)
    .registerAction('refund', () => 'refunded')
    .registerAction('reserve-items', () => 'reserved 2 items')
    .registerAction('unreserve', () => 'released')
    .registerAction('schedule-shipment', () => {
      if (failShipping) throw new Error('carrier API timed out');
      return 'shipment booked';
    })
    .registerAction('cancel-shipment', () => 'cancelled');

  orchestrator.subscribe('*', (e) => {
    const detail = e.payload.stepId ? String(e.payload.stepId) : '';
    const error = e.payload.error && e.type !== 'saga.failed' ? `  (${e.payload.error})` : '';
    console.log(`  ${e.type.padEnd(27)}${detail}${error}`.trimEnd());
  });

  const saga = orchestrator.createSaga(
    [
      { id: 'payment', action: 'process-payment', compensation: 'refund' },
      { id: 'inventory', action: 'reserve-items', compensation: 'unreserve' },
      { id: 'shipping', action: 'schedule-shipment', compensation: 'cancel-shipment' },
    ],
    { orderId: 'A-1042', total: '$59.90' }
  );

  console.log(`Order A-1042, saga ${saga.id.slice(0, 8)}`);
  const result = await orchestrator.executeSaga(saga.id);
  console.log(`Result: ${result.status}${result.error ? `, ${result.error}` : ''}`);
  if (result.compensatedSteps.length) console.log(`Undone: ${result.compensatedSteps.join(', ')}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
