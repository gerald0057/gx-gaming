# GX A5 protocol

Pure TypeScript implementation of [the confirmed HID protocol](../../../../docs/protocol/hid-protocol-v1.md).

Create one `createGxClient(channel)` per physical connection; obtain logical targets with `client.target(id)`. Target requests share one complete request/response queue. `Command` and inferred request/response types cover system/version, profiles, mouse, keyboard, macros, lighting, sensor and power.

64B reports use a 4B header and fixed60B payload. Replies contain error_code in payload, not the header. `GxDeviceError.code` preserves device failure codes. No write retries; timeout, malformed response, disconnect or target-list changes invalidate the connection. Reconnect and rediscover UIDs before resuming. A request guard can cancel queued work for one logical target without closing sibling sessions.

The package imports only the generic HID contract. Browser handles, Vue, model mapping and firmware maintenance are outside it. Existing OTA/RF packets are not wrapped in A5.
