import { randomUUID } from 'node:crypto';

/** An event recorded in the orchestrator's log. */
export interface Event<T = Record<string, unknown>> {
  id: string;
  type: string;
  payload: T;
  timestamp: Date;
  source: string;
  /** Id that ties together every event of one saga run. */
  correlationId?: string;
}

export type EventHandler = (event: Event) => void | Promise<void>;

/** One step of a saga. `action` and `compensation` name registered actions. */
export interface WorkflowStep {
  id: string;
  action: string;
  /** Action that undoes this step if a later step fails. */
  compensation?: string;
  /** Free-form notes kept for documentation; the orchestrator runs steps in order. */
  onSuccess?: string;
  onFailure?: string;
}

/** What an action handler receives. */
export interface StepContext {
  sagaId: string;
  stepId: string;
  action: string;
  /** Input given to createSaga, shared by every step. */
  data: Record<string, unknown>;
  /** Values returned by the steps that already ran, by step id. */
  results: Record<string, unknown>;
}

export type ActionHandler = (context: StepContext) => unknown | Promise<unknown>;

export type SagaStatus = 'pending' | 'running' | 'completed' | 'compensating' | 'failed';

export interface SagaTransaction {
  id: string;
  steps: WorkflowStep[];
  currentStep: number;
  status: SagaStatus;
  completedSteps: string[];
  /** Steps whose compensation ran, in the order it ran. */
  compensatedSteps: string[];
  data: Record<string, unknown>;
  results: Record<string, unknown>;
  /** Why the saga failed, when it failed. */
  error?: string;
  /** Compensations that threw, by step id. */
  compensationErrors: Record<string, string>;
}

const HANDLER_FAILED = 'orchestrator.handler.failed';

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * A small in-process event bus with orchestrated sagas.
 *
 * Steps run in order. If one throws, the compensations of the steps that
 * already completed run in reverse order, and the saga ends as `failed`.
 */
export class EventDrivenOrchestrator {
  private eventLog: Event[] = [];
  private sagaRegistry: Map<string, SagaTransaction> = new Map();
  private eventHandlers: Map<string, EventHandler[]> = new Map();
  private actions: Map<string, ActionHandler> = new Map();

  /** Record an event and call its subscribers (and `*` subscribers). */
  publishEvent(
    type: string,
    payload: Record<string, unknown>,
    source: string,
    correlationId?: string
  ): Event {
    const event: Event = { id: randomUUID(), type, payload, timestamp: new Date(), source };
    if (correlationId) event.correlationId = correlationId;
    this.eventLog.push(event);

    const handlers = [...(this.eventHandlers.get(type) ?? []), ...(this.eventHandlers.get('*') ?? [])];
    for (const handler of handlers) {
      try {
        const result = handler(event);
        if (result && typeof (result as Promise<void>).catch === 'function') {
          (result as Promise<void>).catch((err) => this.reportHandlerError(event, err));
        }
      } catch (err) {
        this.reportHandlerError(event, err);
      }
    }
    return event;
  }

  private reportHandlerError(event: Event, err: unknown): void {
    if (event.type === HANDLER_FAILED) return;
    this.publishEvent(HANDLER_FAILED, { eventId: event.id, eventType: event.type, error: message(err) }, 'orchestrator');
  }

  /** Listen for one event type, or `*` for all. Returns a function that stops listening. */
  subscribe(eventType: string, handler: EventHandler): () => void {
    const list = this.eventHandlers.get(eventType) ?? [];
    list.push(handler);
    this.eventHandlers.set(eventType, list);
    return () => {
      const current = this.eventHandlers.get(eventType) ?? [];
      this.eventHandlers.set(eventType, current.filter((h) => h !== handler));
    };
  }

  /** Register the code behind an action or compensation name. */
  registerAction(name: string, handler: ActionHandler): this {
    this.actions.set(name, handler);
    return this;
  }

  /** Create a saga. Nothing runs until executeSaga. */
  createSaga(steps: WorkflowStep[], data: Record<string, unknown> = {}): SagaTransaction {
    if (!Array.isArray(steps) || steps.length === 0) throw new Error('A saga needs at least one step');
    const ids = new Set<string>();
    for (const step of steps) {
      if (!step.id || !step.action) throw new Error('Every step needs an id and an action');
      if (ids.has(step.id)) throw new Error(`Duplicate step id: ${step.id}`);
      ids.add(step.id);
    }
    const saga: SagaTransaction = {
      id: randomUUID(),
      steps: steps.map((s) => ({ ...s })),
      currentStep: 0,
      status: 'pending',
      completedSteps: [],
      compensatedSteps: [],
      data,
      results: {},
      compensationErrors: {},
    };
    this.sagaRegistry.set(saga.id, saga);
    return saga;
  }

  /** Run a saga's steps in order, compensating on failure. */
  async executeSaga(sagaId: string): Promise<SagaTransaction> {
    const saga = this.sagaRegistry.get(sagaId);
    if (!saga) throw new Error(`Saga ${sagaId} not found`);
    if (saga.status !== 'pending') throw new Error(`Saga ${sagaId} has already run (status: ${saga.status})`);

    saga.status = 'running';
    this.publishEvent('saga.started', { sagaId, steps: saga.steps.length }, 'orchestrator', sagaId);

    while (saga.currentStep < saga.steps.length) {
      const step = saga.steps[saga.currentStep];
      try {
        const handler = this.actions.get(step.action);
        if (!handler) throw new Error(`No handler registered for action "${step.action}"`);
        saga.results[step.id] = await handler(this.context(saga, step, step.action));
      } catch (err) {
        saga.error = `Step "${step.id}" failed: ${message(err)}`;
        this.publishEvent('saga.step.failed', { sagaId, stepId: step.id, action: step.action, error: message(err) }, 'orchestrator', sagaId);
        await this.compensateSaga(saga);
        return saga;
      }
      saga.completedSteps.push(step.id);
      saga.currentStep += 1;
      this.publishEvent('saga.step.completed', { sagaId, stepId: step.id, action: step.action }, 'orchestrator', sagaId);
    }

    saga.status = 'completed';
    this.publishEvent('saga.completed', { sagaId }, 'orchestrator', sagaId);
    return saga;
  }

  private context(saga: SagaTransaction, step: WorkflowStep, action: string): StepContext {
    return { sagaId: saga.id, stepId: step.id, action, data: saga.data, results: { ...saga.results } };
  }

  private async compensateSaga(saga: SagaTransaction): Promise<void> {
    saga.status = 'compensating';
    for (let i = saga.completedSteps.length - 1; i >= 0; i -= 1) {
      const step = saga.steps.find((s) => s.id === saga.completedSteps[i]);
      if (!step?.compensation) continue;
      const handler = this.actions.get(step.compensation);
      if (!handler) {
        saga.compensationErrors[step.id] = `No handler registered for compensation "${step.compensation}"`;
        this.publishEvent('saga.compensation.skipped', { sagaId: saga.id, stepId: step.id, action: step.compensation }, 'orchestrator', saga.id);
        continue;
      }
      try {
        await handler(this.context(saga, step, step.compensation));
        saga.compensatedSteps.push(step.id);
        this.publishEvent('saga.compensation.executed', { sagaId: saga.id, stepId: step.id, action: step.compensation }, 'orchestrator', saga.id);
      } catch (err) {
        saga.compensationErrors[step.id] = message(err);
        this.publishEvent('saga.compensation.failed', { sagaId: saga.id, stepId: step.id, action: step.compensation, error: message(err) }, 'orchestrator', saga.id);
      }
    }
    saga.status = 'failed';
    this.publishEvent('saga.failed', { sagaId: saga.id, error: saga.error, compensatedSteps: [...saga.compensatedSteps] }, 'orchestrator', saga.id);
  }

  /** A copy of every event recorded so far, oldest first. */
  getEventLog(): Event[] {
    return [...this.eventLog];
  }

  /** Events of one saga run, oldest first. */
  getSagaEvents(sagaId: string): Event[] {
    return this.eventLog.filter((e) => e.correlationId === sagaId);
  }

  getSaga(sagaId: string): SagaTransaction | undefined {
    return this.sagaRegistry.get(sagaId);
  }
}
