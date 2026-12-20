# Backstage Effect

Run Effect 4 programs in Backstage backend plugins. Backstage creates one runtime per consuming plugin. Calls in a plugin share the same Layer resources. The backend releases them when that plugin stops.

This is an experimental, independent integration for Node.js 24 and later. It has not been published to npm. To try it locally, run `npm ci`, `npm test`, and `npm pack`. Install the resulting tarball in a backend that uses `@backstage/backend-plugin-api` 1.12.1 or later in the 1.x line and `effect` 4.2.1 or later in the 4.x line.

## Register a service

Choose a unique Backstage service ID. The Layer factory receives the plugin ID and its Backstage logger.

```ts
import { createBackendPlugin } from '@backstage/backend-plugin-api';
import { createEffectService } from '@stanzilla/backstage-effect';
import { Context, Effect, Layer } from 'effect';

class Greeting extends Context.Service<Greeting, { text: string }>()(
  'example.Greeting'
) {}

export const greeting = createEffectService({
  id: 'example.greeting',
  layer: ({ pluginId }) =>
    Layer.succeed(Greeting, { text: 'Hello ' + pluginId }),
});

export const plugin = createBackendPlugin({
  pluginId: 'inventory',
  register(env) {
    env.registerInit({
      deps: { runtime: greeting.ref },
      async init({ runtime }) {
        await runtime.runPromise(
          Effect.gen(function* () {
            const message = yield* Greeting;
            yield* Effect.log(message.text);
          })
        );
      },
    });
  },
});
```

Add both `backend.add(greeting.factory)` and `backend.add(plugin)` before starting the backend. A Layer acquisition failure stops plugin initialization and releases resources acquired before the failure.

## Run callbacks

Use `runtime.runPromise(program, { signal })` inside a scheduled task or Scaffolder handler. Aborting that signal interrupts the invocation and runs its finalizers. Other calls keep using the runtime. Use `runtime.runPromiseExit` to handle typed failures and interruption explicitly.

The service does not install an HTTP router, authorize requests, or redirect Effect logs automatically. Use the supplied Backstage logger in your Layer if it needs to write to the plugin log.

## License

MIT
