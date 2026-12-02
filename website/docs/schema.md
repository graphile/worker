---
title: Database schema
sidebar_position: 63
---

By default, Graphile Worker installs its tables and functions into a database
schema (namespace) called `graphile_worker`, though this is configurable.

## Only use public APIs

**Treat the Worker schema as read-only. Graphile Worker supports no application
modifications to the schema or anything it owns.** This includes `GRANT` and
`REVOKE` on the schema or its functions, RLS and policies,
`ALTER FUNCTION ... SET`, table settings, triggers, indexes, and direct inserts,
updates, or deletes. Do not create objects in the Worker schema. Migrations may
drop and recreate Worker objects.

Use the [enqueue functions](/docs/sql-add-job), the
[administrative functions](/docs/admin-functions), and the documented
[`jobs` view](/docs/jobs-view). Documented connection settings such as
`SET graphile_worker.use_notify = on` configure the producer session and are
supported.

:::warning

Do not access internal tables (`_private_jobs`, `_private_job_queues`,
`_private_known_crontabs`, `_private_tasks`, `migrations`) directly from
application code or scripts.

1. The various tables may change in a minor version, breaking your assumptions
   (see, for example, the v0.13 ➡️ v0.14 or v0.15 ➡️ v0.16 big shifts)
2. Reading from the jobs table (or the jobs view) impacts performance of the
   queue &mdash; especially when scanning over all records
3. Reading from the jobs table inside a transaction prevents those jobs being
   worked on (they may be skipped over as if they don't exist) &mdash; this can
   lead to unexpected results, such as out-of-order execution.

:::

:::tip

It should be safe to read from [the `jobs` view](/docs/jobs-view) in a read
replica, but be aware that certain data such as locking information may be out
of date or incorrect therein.

:::

## Tracking jobs

Should you need to track completed jobs or associate additional data with any
jobs, we suggest that you create a "shadow" table in your own application's
schema in which you can store additional details.

1. Create your own function to add jobs that delegates to
   `graphile_worker.add_job(...)` under the hood
2. In your function, insert details of the job into your own "shadow" table
3. Store the returned job ID as application data if needed. Do not create a
   foreign key to a Worker table.
4. Optionally, add the id of this "shadow" record into the job payload (before
   calling `graphile_worker.add_job(...)`); then you can update this "shadow"
   row from your task code. This is particularly useful to keep the end user
   abreast of the progress of their various background jobs, but is also useful
   for tracking completed jobs (which Graphile Worker will delete on success).

## Using a PostgreSQL user with restricted rights

Graphile Worker expects to run as the database owner (not superuser) role,
including when running its migrations. Running Graphile Worker as another role
is possible but unsupported, and means that you must take extra care when
upgrading between versions, even patch releases.

For application roles with limited permissions, create a `SECURITY DEFINER`
wrapper in your own schema and grant access to that wrapper. See the
[SQL example and upgrade guidance](/docs/sql-add-job#giving-application-roles-access).
