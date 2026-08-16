---
id: rom-9ckq
status: in_progress
deps: [rom-c184, rom-hcmu]
links: []
created: 2026-08-15T22:13:38Z
type: task
priority: 1
assignee: Shane Keulen
parent: rom-7ma0
tags: [review, rpc, agent]
---

# Review queue as an agent workflow: match what DATs never will

Give the unmatched bucket a surface. Import already hashes unmatched files into the CAS and writes review entries with inferred tag proposals (ImportReviewRepository, closed in cli-1bs9) — but nothing can read that queue, so roughly a third of a real library is invisible after import.

The intended consumer is an agent: read the filename and folder context, look the title up online or reason about it, and record a match or a tag set. A human UI over the same RPC calls is fine later, but is not what unblocks this.

## Design

Three verbs over the existing repository: list, propose, confirm.

listUnmatched returns everything an agent needs to decide without touching the disk: source path, filename, parent folder, size, SHA1, and the inferred tag proposals import already computes. Folder context matters — VISION 3.1 gives '4 - HACKS & TRANSLATIONS/Kaizo/...' inferring source:romhack — so the path is signal, not decoration.

confirmMatch is the only thing that creates a rom row. Two distinct outcomes, and they must be separate verbs rather than one call with optional fields (VISION 12, make illegal states unrepresentable):

confirmMatch(sha1, gameId, tags) this file is that known game
confirmStandalone(sha1, title, tags) this file is its own thing, no DAT will ever carry it

The second is the romhack case and it is the common one. The blob is already in the CAS under its own SHA1 and stays there; confirming does not move or rehash it, it records identity and tags.

Confirmations are training data for the inference rules (VISION 3.1) — record what was proposed alongside what was chosen, so proposal quality can be measured later rather than guessed at.

Nothing here should call out to the internet. The server exposes facts and accepts decisions; the lookup is the agent's job, which keeps RomServe free of metadata-provider coupling and matches the same reasoning that keeps downloading in an external Indexer plugin.

## Acceptance Criteria

- listUnmatched returns path, filename, parent folder, size, sha1 and proposed tags for every unconfirmed entry
- confirmMatch creates a rom row against an existing game; confirmStandalone creates one with its own identity
- Neither confirm path rehashes or moves the blob
- A confirmed entry leaves the queue and does not reappear on the next import of the same bytes
- Both the proposal and the confirmed result are recorded
- The server makes no outbound network call in any of these paths

## Notes

**2026-08-16T00:06:47Z**

Catalog review workflow now lists context, records proposals/decisions, supports match/standalone/tag, preserves CAS identity, and has 164 catalog tests plus server routing tests green. Full production HTTP verification remains.
