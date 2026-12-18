import * as assert from "assert";

import type { EnhancedWithPgClient, TaskList } from "./interfaces.ts";
import type { CompiledSharedOptions } from "./lib.ts";

export interface SupportedTaskIdentifierByTaskId {
  [id: number]: string;
}

interface TaskDetails {
  supportedTaskIdentifierByTaskId: SupportedTaskIdentifierByTaskId;
  taskIds: number[];
}

interface Cache {
  lastStr: string | Promise<string>;
  lastDigest: TaskDetails | Promise<TaskDetails>;
}
const cacheByOptions = new WeakMap<CompiledSharedOptions, Cache>();

export function getTaskDetails(
  compiledSharedOptions: CompiledSharedOptions,
  withPgClient: EnhancedWithPgClient,
  tasks: TaskList,
): TaskDetails | Promise<TaskDetails> {
  let cache = cacheByOptions.get(compiledSharedOptions);
  if (!cache) {
    cache = {
      lastStr: "",
      lastDigest: {
        supportedTaskIdentifierByTaskId: {},
        taskIds: [],
      },
    };
    cacheByOptions.set(compiledSharedOptions, cache);
  }
  const supportedTaskNames = Object.keys(tasks);
  const str = JSON.stringify(supportedTaskNames);
  if (str !== cache.lastStr) {
    const { escapedWorkerSchema } = compiledSharedOptions;
    assert.ok(supportedTaskNames.length, "No runnable tasks!");
    cache.lastStr = str;
    const pending = (async () => {
      const { rows } = await withPgClient.withRetries(async (client) => {
        await client.query({
          text: `insert into ${escapedWorkerSchema}._private_tasks as tasks (identifier) select i from unnest($1::text[]) as u(i) where not exists (select 1 from ${escapedWorkerSchema}._private_tasks as existing where existing.identifier = u.i) on conflict do nothing`,
          values: [supportedTaskNames],
        });
        return client.query<{ id: number; identifier: string }>({
          text: `select id, identifier from ${escapedWorkerSchema}._private_tasks as tasks where identifier = any($1::text[])`,
          values: [supportedTaskNames],
        });
      });

      const supportedTaskIdentifierByTaskId = Object.create(null);
      for (const row of rows) {
        supportedTaskIdentifierByTaskId[row.id] = row.identifier;
      }

      const taskIds = Object.keys(supportedTaskIdentifierByTaskId).map((s) =>
        parseInt(s, 10),
      );

      return { supportedTaskIdentifierByTaskId, taskIds };
    })().then(
      (result) => {
        // A changed task list may have started a newer lookup meanwhile.
        if (cache.lastDigest === pending) {
          cache.lastDigest = result;
        }
        return result;
      },
      (error) => {
        // Let the next poll retry rather than caching a rejection indefinitely.
        if (cache.lastDigest === pending) {
          cacheByOptions.delete(compiledSharedOptions);
        }
        throw error;
      },
    );
    cache.lastDigest = pending;
  }
  return cache.lastDigest;
}

export function getSupportedTaskIdentifierByTaskId(
  compiledSharedOptions: CompiledSharedOptions,
  withPgClient: EnhancedWithPgClient,
  tasks: TaskList,
): SupportedTaskIdentifierByTaskId | Promise<SupportedTaskIdentifierByTaskId> {
  const p = getTaskDetails(compiledSharedOptions, withPgClient, tasks);
  if ("supportedTaskIdentifierByTaskId" in p) {
    return p.supportedTaskIdentifierByTaskId;
  } else {
    return p.then((o) => o.supportedTaskIdentifierByTaskId);
  }
}

export function getSupportedTaskIds(
  compiledSharedOptions: CompiledSharedOptions,
  withPgClient: EnhancedWithPgClient,
  tasks: TaskList,
): number[] | Promise<number[]> {
  const p = getTaskDetails(compiledSharedOptions, withPgClient, tasks);
  if ("taskIds" in p) {
    return p.taskIds;
  } else {
    return p.then((o) => o.taskIds);
  }
}
