import type {
  DbJob,
  EnhancedWithPgClient,
  WithPgClient,
  WorkerPool,
} from "../interfaces.ts";
import type { CompiledSharedOptions } from "../lib.ts";
interface Spec {
  job: DbJob;
  message: string;
  replacementPayload: undefined | unknown[];
}

export async function batchFailJobs(
  compiledSharedOptions: CompiledSharedOptions,
  withPgClient: WithPgClient,
  workerPool: WorkerPool,
  specs: ReadonlyArray<Spec>,
): Promise<void> {
  const poolId = workerPool.id;
  const {
    escapedWorkerSchema,
    workerSchema,
    resolvedPreset: {
      worker: { preparedStatements },
    },
  } = compiledSharedOptions;

  const specsWithQueues: Spec[] = [];
  const specsWithoutQueues: Spec[] = [];

  for (const spec of specs) {
    if (spec.job.job_queue_id != null) {
      specsWithQueues.push(spec);
    } else {
      specsWithoutQueues.push(spec);
    }
  }

  if (specsWithQueues.length > 0) {
    await withPgClient((client) =>
      client.query({
        text: `\
with j as (
update ${escapedWorkerSchema}._private_jobs as jobs
set
last_error = (el->>'message'),
run_at = greatest(now(), run_at) + (exp(least(attempts, 10)) * interval '1 second'),
locked_by = null,
locked_at = null,
payload = coalesce(el->'payload', jobs.payload)
from json_array_elements($2::json) as els(el)
where id = (el->>'jobId')::bigint and locked_by = $1::text and attempts = (el->>'attempts')::int
returning *
)
update ${escapedWorkerSchema}._private_job_queues as job_queues
set locked_by = null, locked_at = null
from j
where job_queues.id = j.job_queue_id and job_queues.locked_by = $1::text;`,
        values: [
          poolId,
          JSON.stringify(
            specsWithQueues.map(({ job, message, replacementPayload }) => ({
              jobId: job.id,
              // Only fail the attempt we ran: if this write is replayed after
              // a lost reply, the job may have been locked again since.
              attempts: job.attempts,
              message,
              payload: replacementPayload,
            })),
          ),
        ],
        name: !preparedStatements ? undefined : `fail_job_q/${workerSchema}`,
      }),
    );
  }
  if (specsWithoutQueues.length > 0) {
    await withPgClient((client) =>
      client.query({
        text: `\
update ${escapedWorkerSchema}._private_jobs as jobs
set
last_error = (el->>'message'),
run_at = greatest(now(), run_at) + (exp(least(attempts, 10)) * interval '1 second'),
locked_by = null,
locked_at = null,
payload = coalesce(el->'payload', jobs.payload)
from json_array_elements($2::json) as els(el)
where id = (el->>'jobId')::bigint and locked_by = $1::text and attempts = (el->>'attempts')::int;`,
        values: [
          poolId,
          JSON.stringify(
            specsWithoutQueues.map(({ job, message, replacementPayload }) => ({
              jobId: job.id,
              // Only fail the attempt we ran: if this write is replayed after
              // a lost reply, the job may have been locked again since.
              attempts: job.attempts,
              message,
              payload: replacementPayload,
            })),
          ),
        ],
        name: !preparedStatements ? undefined : `fail_job/${workerSchema}`,
      }),
    );
  }

  // Avoid slow drain of named queues by nudging now lock is released
  if (specsWithQueues.length > 0) {
    workerPool.nudge(specsWithQueues.length);
  }
}

export async function failJobs(
  compiledSharedOptions: CompiledSharedOptions,
  withPgClient: EnhancedWithPgClient,
  poolId: string,
  jobs: DbJob[],
  message: string,
): Promise<DbJob[]> {
  const {
    escapedWorkerSchema,
    workerSchema,
    resolvedPreset: {
      worker: { preparedStatements },
    },
  } = compiledSharedOptions;

  const { rows: failedJobs } = await withPgClient.withRetries((client) =>
    client.query<DbJob>({
      text: `\
with j as (
update ${escapedWorkerSchema}._private_jobs as jobs
set
last_error = $2::text,
run_at = greatest(now(), run_at) + (exp(least(attempts, 10)) * interval '1 second'),
locked_by = null,
locked_at = null
where id = any($1::bigint[]) and locked_by = $3::text
returning *
), queues as (
update ${escapedWorkerSchema}._private_job_queues as job_queues
set locked_by = null, locked_at = null
from j
where job_queues.id = j.job_queue_id and job_queues.locked_by = $3::text
)
select * from j;`,
      values: [jobs.map((job) => job.id), message, poolId],
      name: !preparedStatements ? undefined : `fail_jobs/${workerSchema}`,
    }),
  );
  return failedJobs;
}
