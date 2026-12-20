import assert from 'node:assert/strict';
import test from 'node:test';
import { createBackendPlugin } from '@backstage/backend-plugin-api';
import {
  ServiceFactoryTester,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { Context, Effect, Exit, Layer } from 'effect';
import { createEffectService } from '@stanzilla/backstage-effect';

const Owner = Context.Service('example.Owner');

test('plugins share resources across calls and release only their own resources', async () => {
  const opened = [];
  const closed = [];
  const runtimes = new Map();
  const { ref, factory } = createEffectService({
    id: 'example.owner',
    layer: ({ pluginId }) =>
      Layer.effect(
        Owner,
        Effect.acquireRelease(
          Effect.sync(() => {
            opened.push(pluginId);
            return { pluginId };
          }),
          () => Effect.sync(() => closed.push(pluginId))
        )
      ),
  });
  const plugin = (pluginId) =>
    createBackendPlugin({
      pluginId,
      register(env) {
        env.registerInit({
          deps: { runtime: ref },
          async init({ runtime }) {
            runtimes.set(pluginId, runtime);
          },
        });
      },
    });
  const backend = await startTestBackend({
    features: [factory, plugin('first'), plugin('second')],
  });
  try {
    assert.deepEqual(opened.sort(), ['first', 'second']);
    const first = runtimes.get('first');
    const owner = await first.runPromise(Owner);
    assert.equal(owner.pluginId, 'first');
    assert.equal(await first.runPromise(Owner), owner);
    assert.equal(
      (await runtimes.get('second').runPromise(Owner)).pluginId,
      'second'
    );

    const controller = new AbortController();
    const started = Promise.withResolvers();
    let interrupted = false;
    const pending = first.runPromiseExit(
      Effect.gen(function* () {
        started.resolve();
        yield* Effect.never;
      }).pipe(
        Effect.ensuring(
          Effect.sync(() => {
            interrupted = true;
          })
        )
      ),
      { signal: controller.signal }
    );
    await started.promise;
    controller.abort();
    assert.ok(Exit.isFailure(await pending));
    assert.equal(interrupted, true);
    assert.equal(await first.runPromise(Owner), owner);
    assert.deepEqual(closed, []);
  } finally {
    await backend.stop();
  }
  assert.deepEqual(closed.sort(), ['first', 'second']);
});

test('failed startup releases resources acquired before the failure', async () => {
  const events = [];
  const { factory } = createEffectService({
    id: 'example.startup',
    layer: () =>
      Layer.effect(
        Owner,
        Effect.gen(function* () {
          yield* Effect.acquireRelease(
            Effect.sync(() => events.push('open')),
            () => Effect.sync(() => events.push('close'))
          );
          return yield* Effect.fail(new Error('offline'));
        })
      ),
  });
  const tester = ServiceFactoryTester.from(factory);
  await assert.rejects(tester.getSubject('startup'), /offline/);
  assert.deepEqual(events, ['open', 'close']);
});
