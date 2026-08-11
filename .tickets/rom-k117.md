---
id: rom-k117
status: closed
deps: []
links: []
created: 2026-08-11T05:09:37Z
type: task
priority: 0
assignee: Shane Keulen
tags: [ops]
---

# Push romserve to Forgejo

The repo has no remote. Fourteen commits of working code exist only on one laptop, and the only thing standing between them and a disk failure is luck.

Forgejo is already up at forgejo.sthloc.vip with the homelab repo on it, so there is a forge, a runner, and a working pattern to copy.

## Design

Create sth/romserve on Forgejo — private, empty, no README or .gitignore, so the existing history pushes without a merge.

The default branch here is master, not main. Push master first so the forge's default matches, then projection-slice.

Auth is the same as homelab: an https remote with the automation token embedded, and push with -c http.sslVerify=false because Traefik's cert is not in the Mac's trust store.

## Acceptance Criteria

- sth/romserve exists on Forgejo and holds the full history of both branches
- The forge's default branch is master
- git push works from this machine without an interactive prompt
- The token is not committed to the repo
