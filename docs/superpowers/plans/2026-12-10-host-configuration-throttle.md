# Host configuration throttle implementation plan

> Execute inline with superpowers:executing-plans; retain the user-authorized scope and verification ledger.

**Goal:** Bound replaceable writes with 100ms start spacing and 300ms quiet readback.
**Spec:** `/home/zhuhy/workspace/nc/sagitta/gx-gaming/apps/mouse_demo/app_web_driver/HOST_THROTTLE_SPEC.md` and the user-supplied `webdrv_host_throttle_spec.md` were read and are byte-identical.
**Tech Stack:** TypeScript, existing workspace packages, Vitest fake timers and Playwright/Chrome; no new dependencies.
**Architecture:** DeviceDefinition opts in; GX classifies; Runtime schedules; UI and protocol stay unchanged.

- [x] RED: batching, baseline, readback, FIFO, cancellation and flush regressions.
- [x] Implement optional contract, GX classifier and Runtime scheduling.
- [x] GREEN: unit/native, type/build, lint/format/boundaries, package consumption and browser regression.
- [x] Review the whole change; physical 2.4G acceptance remains separate.

Ruling: One shared deferred per replaceable batch, no waiter list. Completed applies settle if newer input cancels their quiet readback; the final batch resolves after actual readback for existing await/update consumers. ACK remains revision protected.
Ruling: Transaction batches remain FIFO; only the replaceable tail slot is bounded. Definitions without the hook retain existing behavior. The implementation run did not include commits, merges, pushes, deployments or physical USB writes; a later user request authorized local commits.


## Final verification (2026-12-10)

- 143 SDK tests passed, including 7 real C/TS joint tests; 35 Vue tests passed.
- Production build/type checks, lint, format, dependency boundaries and 12 independently consumed SDK packages passed.
- 15 production Chrome tests passed, using the native C tool without physical USB access.
- Native fixture: `/tmp/mouse-webdrv-maintenance/firmware`, SHA-256 `604ac6a04ca0ee1894fe3f01510a9ac06a76014a3ac7e881085498e7714ad5d8`.
- Independent review found two races; both reproduced RED then fixed GREEN and rechecked: status I/O is now inside the complete refresh barrier; saving/maintenance compare an independent batch-failure version so observer edits cannot erase a failed flush.
- Source changes are limited to the four specified files. UI, protocol client and firmware are unchanged. The implementation run did not commit, push or deploy; 2.4G 125Hz + report-idle physical verification is still outstanding.

- Pre-commit verification reran 143 SDK tests (including 7 native C/TS), 35 Vue tests, build/type checks, lint, format and dependency boundaries. The Chrome and package-consumption results above are from the preceding implementation verification.
