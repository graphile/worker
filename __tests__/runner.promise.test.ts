import { run } from "../src/index.ts";
import { EventMonitor, reset, withOptions } from "./helpers.ts";

// https://github.com/graphile/worker/issues/635
test("runner.promise rejects when the worker pool exits with an error", () =>
  withOptions(async (options) => {
    const { pgPool } = options;
    await reset(pgPool, options);
    const monitor = new EventMonitor();
    const created = monitor.count("worker:create");
    const runner = await run({ ...options, events: monitor.events });
    try {
      await runner.addJob("job1", { id: "1" });
      const { worker } = created.lastEvent!;
      // Trigger an error by closing a worker directly
      await worker.release();
      await expect(runner.promise).rejects.toThrow(
        `Worker ${worker.workerId} exited unexpectedly`,
      );
    } finally {
      await runner.stop().catch(() => {});
    }
  }));

test("runner.promise still resolves after runner.stop()", () =>
  withOptions(async (options) => {
    await reset(options.pgPool, options);
    const runner = await run({
      ...options,
      taskList: { job1: async () => {} },
    });
    await runner.stop();
    await expect(runner.promise).resolves.toBeUndefined();
  }));
