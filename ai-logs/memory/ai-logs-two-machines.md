---
name: ai-logs-two-machines
description: Session logs live on two machines; user merges them into one flat ai-logs/ folder themselves at submission
metadata:
  node_type: memory
  type: project
  originSessionId: 8bfaa267-8ef9-474b-8c7c-aab9b68d47eb
  modified: 2026-12-01T03:03:20.206Z
---

Planning sessions (PRD, epic, UX, 2026-11-30) ran on another machine (Linux, user `kiddihub`); story work from 2026-12-01 runs on this Mac. Claude Code logs are per machine. The user decided (2026-12-01) to submit one flat `ai-logs/` folder (no per-machine subfolders) and will copy the other machine's logs in themselves later.

**Why:** the take-home brief requires every AI session log, unedited, in `ai-logs/`; the git history has 2026-11-30 commits whose logs are not on this Mac.
**How to apply:** don't create per-machine subfolders or copy/edit logs; at submission time remind the user to add the other machine's logs, and note in NOTES.md if any are missing. Also still pending: a README.md (required by the brief).
