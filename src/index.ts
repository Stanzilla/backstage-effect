import {
  coreServices,
  createServiceFactory,
  createServiceRef,
  type LoggerService,
} from '@backstage/backend-plugin-api';
import type * as Layer from 'effect/Layer';
import * as ManagedRuntime from 'effect/ManagedRuntime';

/** Run programs without giving callers ownership of the plugin's resources. */
export type EffectService<R, E> = Pick<
  ManagedRuntime.ManagedRuntime<R, E>,
  'runPromise' | 'runPromiseExit'
>;

/** Register the factory once. Backstage creates a runtime for each consuming plugin. */
export function createEffectService<R, E>(options: {
  id: string;
  layer: (plugin: {
    pluginId: string;
    logger: LoggerService;
  }) => Layer.Layer<R, E>;
}) {
  const ref = createServiceRef<EffectService<R, E>>({ id: options.id });
  const factory = createServiceFactory({
    service: ref,
    deps: {
      lifecycle: coreServices.lifecycle,
      metadata: coreServices.pluginMetadata,
      logger: coreServices.logger,
    },
    async factory({ lifecycle, metadata, logger }) {
      const runtime = ManagedRuntime.make(
        options.layer({ pluginId: metadata.getId(), logger })
      );
      try {
        await runtime.context();
        lifecycle.addShutdownHook(() => runtime.dispose());
      } catch (error) {
        await runtime.dispose();
        throw error;
      }
      return {
        runPromise: runtime.runPromise,
        runPromiseExit: runtime.runPromiseExit,
      };
    },
  });
  return { ref, factory };
}
