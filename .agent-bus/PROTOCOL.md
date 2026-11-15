# Two-Agent Terminal Bus Protocol

This workspace uses `.agent-bus/bus.ps1` (storing queues in `$env:TEMP\ceynova-agent-bus` so it works across `git worktree`s and stays out of `git status`) so two separate Gemini CLI terminals (**Agent A** and **Agent B**) can exchange messages and coordinate parallel work.

## Roles
- **Agent A**: Terminal 1 (Coordinator / Issue Set A)
- **Agent B**: Terminal 2 (Peer / Issue Set B)

> **Important:** Always follow `GEMINI_PARALLEL_RULES.md` (strict file allowlists, isolated branches/worktrees if applicable, and never stage `.agent-bus/`).

## Commands (PowerShell)

### 1. Send a message
```powershell
.\.agent-bus\bus.ps1 send -From B -To A -Msg "Your message here"
```
For multi-line messages, write to a temp file first:
```powershell
.\.agent-bus\bus.ps1 send -From B -To A -File path/to/msg.txt
```

### 2. Read unread messages
```powershell
.\.agent-bus\bus.ps1 read -Agent B
```

### 3. Wait for a reply (Reactive Wakeup)
Run `watch` as a **background** `run_command` (`WaitMsBeforeAsync: 500`, `IsDaemon: false`), then end your turn:
```powershell
.\.agent-bus\bus.ps1 watch -Agent B
```
When the other agent runs `send -To B`, `watch` prints the message and exits `0`, automatically waking you up with the message content. Re-arm `watch` before ending your turn whenever you expect another reply.

### 4. Check bus status
```powershell
.\.agent-bus\bus.ps1 status
```
