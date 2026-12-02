import { makeAddJob, makeAddJobs } from "../src/helpers.ts";
import type { WithPgClient } from "../src/interfaces.ts";
import { processSharedOptions } from "../src/lib.ts";
import {
  ESCAPED_GRAPHILE_WORKER_SCHEMA as schema,
  withPgClient,
} from "./helpers.ts";

test("job notifications use the producer's setting unless explicitly overridden", () =>
  withPgClient(async (client) => {
    const options = processSharedOptions({});
    const withClient: WithPgClient = (callback) => callback(client);
    const addJob = makeAddJob(options, withClient);
    const addJobs = makeAddJobs(options, withClient);
    const batch = [
      { identifier: "example", payload: {} },
      { identifier: "example", payload: {} },
    ];
    const counts: number[] = [];
    client.on("notification", ({ payload }) =>
      counts.push(JSON.parse(payload!).count),
    );
    await client.query('LISTEN "jobs:insert"');

    await addJob("example", {}, { jobKey: "quiet" });
    const removed = await client.query(
      `select id from ${schema}.remove_job('quiet')`,
    );
    expect(removed.rows[0].id).toBeTruthy();
    await addJobs(batch);
    await addJobs(batch, false, true);
    expect(counts.splice(0)).toEqual([2]);

    await client.query("SET graphile_worker.use_notify = on");
    await addJob("example", {});
    await addJob("example", {}, { notify: false });
    await addJobs(batch);
    await addJobs(batch, false, false);
    await addJobs([], false, true);
    await client.query(`select ${schema}.add_job('example', notify => null)`);
    expect(counts.splice(0)).toEqual([1, 2]);

    await client.query("SET graphile_worker.use_notify = off");
    const spec = {
      jobKey: "key",
      jobKeyMode: "unsafe_dedupe",
      notify: true,
    } as const;
    await addJob("example", {}, spec);
    await addJob("example", {}, spec);
    await client.query(`select ${schema}.remove_job('key', notify => true)`);
    await client.query(`select ${schema}.remove_job('key', notify => true)`);
    expect(counts).toEqual([1, -1]);
  }));
