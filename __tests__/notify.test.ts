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
    const expectCounts = (expected: number[]) => {
      expect(counts.splice(0)).toEqual(expected);
    };
    client.on("notification", ({ payload }) =>
      counts.push(JSON.parse(payload!).count),
    );
    await client.query('LISTEN "jobs:insert"');

    await addJob("example", {}, { jobKey: "quiet" });
    expectCounts([]);
    const removed = await client.query(
      `select id from ${schema}.remove_job('quiet')`,
    );
    expect(removed.rows[0].id).toBeTruthy();
    expectCounts([]);
    await addJobs(batch);
    expectCounts([]);
    await addJobs(batch, { notify: true });
    expectCounts([2]);

    await client.query("BEGIN");
    await client.query("SET LOCAL graphile_worker.use_notify = on");
    await addJob("example", {});
    expectCounts([]);
    await client.query("COMMIT");
    expectCounts([1]);

    // The expired custom setting can be an empty string on this same connection.
    await addJob("example", {});
    expectCounts([]);
    await addJobs(batch);
    expectCounts([]);

    await client.query("SET graphile_worker.use_notify = on");
    await addJob("example", {});
    expectCounts([1]);
    await addJob("example", {}, { notify: false });
    expectCounts([]);
    await addJobs(batch);
    expectCounts([2]);
    await addJobs(batch, { notify: false });
    expectCounts([]);
    await addJobs([], { notify: true });
    expectCounts([]);
    await client.query(`select ${schema}.add_job('example', notify => null)`);
    expectCounts([1]);
    await addJob(
      "example",
      {},
      { jobKey: "dedupe-default", jobKeyMode: "unsafe_dedupe", notify: null },
    );
    expectCounts([1]);

    await addJob("example", {}, { jobKey: "removed", notify: false });
    expectCounts([]);
    await client.query(`select ${schema}.remove_job('removed')`);
    expectCounts([]);

    await client.query("SET graphile_worker.use_notify = off");
    await client.query(
      `select ${schema}.add_job('example', '{}', 'mail', now(), 3, 'email', -1, null, 'replace', true)`,
    );
    expectCounts([1]);

    const spec = {
      jobKey: "key",
      jobKeyMode: "unsafe_dedupe",
      notify: true,
    } as const;
    await addJob("example", {}, spec);
    expectCounts([1]);
    await addJob("example", {}, spec);
    expectCounts([]);
    await client.query(`select ${schema}.remove_job('key')`);
    expectCounts([]);
    await client.query(`select ${schema}.remove_job('key')`);
    expectCounts([]);
  }));

test("legacy positional calls resolve even with untyped literals and NULLs", () =>
  withPgClient(async (client) => {
    await client.query(`select ${schema}.add_job('example')`);
    await client.query(`select ${schema}.add_job('example', null)`);
    await client.query(`select ${schema}.add_job('example', '{}', null, null)`);
    const job = await client.query(
      `select job_queue_id from ${schema}.add_job('example', '{}', 'true')`,
    );
    const { rows } = await client.query(
      `select queue_name from ${schema}._private_job_queues where id = $1`,
      [job.rows[0].job_queue_id],
    );
    expect(rows).toEqual([{ queue_name: "true" }]);
  }));
