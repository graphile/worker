---
title: FAQ
---

Got a question?
[Submit an issue](https://github.com/graphile/worker/issues/new?assignees=&labels=%E2%9D%94+question&projects=&template=ask_a_question.md)
and maybe it'll end up on this page!

## Is LISTEN/NOTIFY used by default, and will this pose a problem for pgBouncer?

Yes, it's on by default. Yes, pgbouncer _might_ pose an issue if it's not done
in "connection" mode. We could probably disable it and do polling only (but we
don't currently have an option for that), or we could use a separate connection
string for the polling (but, again, we don't currently have an option for that
IIRC). The issue would be that the events won't necessarily be received, and too
many connections will be in the `LISTEN` state (potentially). Or none... Really
depends on the setup.

If you'd like to sponsor improvements in Graphile Worker to accommodate
pgBouncer better, please get in touch!

## If we have jobs that are scheduled in the future/failed will workers continuously poll to run those jobs, or will the LISTEN/NOTIFY mechanism be used for that?

We use polling for this. We cannot use `LISTEN`/`NOTIFY` since there's nothing
to generate an event when the time "ticks over".

You can change the poll frequency depending on how accurate you need these to
be; it defaults to 2 seconds, but 30 or even 60 seconds is probably fine if
you're having performance issues. That said; we always request a new job when
the previous job finishes anyway, so if you're scaled enough that your worker is
always at full capacity then the poll frequency (and `LISTEN`/`NOTIFY`) are kind
of irrelevant.

## Does each concurrent worker poll the db, or does each instance poll the db and then distribute the jobs to concurrent workers?

Each concurrent worker will ask for a job as soon as the previous job finishes.
Each instance will `LISTEN` for events and when it receives one it will pick an
idle worker to ask for jobs. If there is no idle worker then it'll drop the
event knowing that when one of the workers finishes they'll ask for the next job
anyway.

## Are there any security considerations I should be aware of?

If you're a PostgreSQL professional you probably don't need to read this because
it's all pretty standard/obvious stuff, but LLMs are "helpfully" submitting
"vulnerability" reports about basic stuff along the lines of "if a user points
the gun at their foot and pulls the trigger then their foot can become injured."
To save explaining these standard assumptions to each reporter in turn, I'm
beginning to catalogue the assumptions here.

**Adding a job is a privileged operation.** Tasks execute with the role that
Graphile Worker runs as, typically the database owner role. As such, adding jobs
to the job queue should be seen as a privileged operation. We recommend that
unprivileged code is not allowed to call `graphile_worker.add_job`/etc directly,
and instead you define your own `SECURITY DEFINER` database functions to
delegate access and perform your necessary validations to keep your logic
secure.

**Do not allow untrusted publishing of notifications to PostgreSQL.** Graphile
Worker uses `LISTEN`/`NOTIFY` for various tasks, and takes action based on the
messages it receives. Since PostgreSQL notification channels do not have a
permission system, Worker assumes that you only allow trusted processes to
publish notifications to PostgreSQL. Allowing untrusted processes to publish
arbitrary notifications may cause issues for Graphile Worker and anything else
built on the PostgreSQL `LISTEN`/`NOTIFY` system, so as is standard security
practice for PostgreSQL, issuing `NOTIFY` or `pg_notify(...)` should be
restricted to trusted processes only, and naming conventions should be used to
ensure there are no conflicts. Worker uses the `worker:`, `jobs:` and
`workerpro:` prefixes on notifications it publishes/consumes, so no other
software should allow messages to be published with these prefixes.

**Don't shoot yourself in the foot.** Graphile Worker trusts your configuration
and code to be sensible and safe. We do not go out of our way to protect you
from yourself. You are responsible for your own actions. For example, we assume
that the `workerSchema` setting you will provide us will be fairly standard
letters and numbers, and do not go out of our way to validate this. If you
populate it with one of the JS regexp replacement expressions (`$&`, `$$`,
``$` ``, `$'`, etc) then it shouldn't be much of a surprise that things end up
wonky... Who would put such characters in a PostgreSQL schema name?! Also you'd
presumably notice this the first time you ran it and it would never reach
production.
