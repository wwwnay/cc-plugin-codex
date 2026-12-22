---
name: plan
description: 'Ask Claude Code for a read-only, evidence-based implementation plan before any code is edited. Args: --background, --wait, --resume, --resume-last, --fresh, --model <model>, --effort <low|medium|high|xhigh|max>, --prompt-file <path>, [request text]. Defaults to CC_PLUGIN_CODEX_DEFAULT_MODEL (otherwise opus) and CC_PLUGIN_CODEX_DEFAULT_EFFORT (otherwise no forced effort). Use when the user wants a plan, approach, or design for a change, not a review of existing changes and not implementation.'
---

# Claude Code Plan

Use this skill when the user wants Claude Code to inspect the repository and propose how to make a change: an implementation plan, a design approach, a migration strategy, or the steps to investigate and fix something.
Claude reads and reasons only. It does not edit files, so it is the right delegation before implementation starts.
Do not use plan for reviewing an existing diff; route that to `$cc:review` or `$cc:adversarial-review`. If Claude should actually investigate by changing code, running tests that mutate state, or fixing the issue, route to `$cc:rescue` instead.
If the user asks to plan and then implement, keep the Claude Code plan in this skill and let the main Codex thread decide what to execute next unless the user explicitly wants Claude Code to own the implementation.

Resolve `<plugin-root>` as two directories above this `SKILL.md` file. Always run the companion from that active plugin root:
`node "<plugin-root>/scripts/claude-companion.mjs" plan ...`

Raw slash-command arguments:
`$ARGUMENTS`

Supported arguments: `--background`, `--wait`, `--resume`, `--resume-last`, `--fresh`, `--model <model>`, `--effort <low|medium|high|xhigh|max>`, `--prompt-file <path>`, plus free-text request

The companion `plan` command is always read-only. Reject `--write`; never add it. The plan prompt asks Claude to return goals, relevant current state, an ordered approach, risks, validation, and open questions. Keep the user's request text; do not turn it into a different task.

## Examples

```text
$cc:plan add rate limiting to the public API
$cc:plan --background design a retry layer for the webhook worker
$cc:plan --resume-last focus on rollout and rollback
```

## Request tips

- State the outcome you want and any constraints that are not obvious from the repository.
- Mention what should stay unchanged when compatibility or scope matters.
- For broad planning work, prefer `--background` so the Codex thread can keep going; use `--resume-last` to refine the previous plan.

Companion defaults: model=CC_PLUGIN_CODEX_DEFAULT_MODEL (otherwise opus), and effort=CC_PLUGIN_CODEX_DEFAULT_EFFORT (otherwise omitted). The companion forwards `--effort` only when the user passes it or that variable is set, so `fable`, `opus`, `sonnet`, and `haiku` each keep Claude Code's own effort default when neither is set. Claude Code owns which effort levels each model supports.

When the user omits `--model`, omit it from the companion command so the configured default can apply.
When the user omits `--effort`, omit it from the companion command so `CC_PLUGIN_CODEX_DEFAULT_EFFORT` can apply. Do not invent an effort when that variable is unset.
Forward an explicit `--model` value unchanged to the companion. The companion trims surrounding whitespace, canonicalizes the friendly aliases `fable`, `opus`, `sonnet`, and `haiku` to lowercase, then forwards every other `--model` value unchanged to Claude Code. Claude Code owns alias resolution and supported effort levels; `/model` is the authoritative picker for the current account and provider.

Main-thread routing:
- If the user did not supply a request and is not resuming a previous plan, ask what they want planned.
- Treat `--background` and `--wait` as Codex-side execution controls only. Never forward either flag to `claude-companion.mjs plan`.
- The main Codex thread owns the execution-mode choice. If the user passed `--background`, spawn the plan subagent in the background. If the user passed `--wait`, or neither flag is present, wait for the subagent in this turn.
- Treat `--model`, `--effort`, `--resume`, `--resume-last`, `--fresh`, and `--prompt-file` as runtime or routing controls, not request text. Keep the user's request text otherwise unchanged.
- If the request text itself begins with a slash command such as `/simplify`, preserve it verbatim as literal text for Claude Code. Do not execute or reinterpret it in the Codex thread.
- Plan starts a fresh Claude session by default. Only forward `--resume` or `--resume-last` when the user asks to continue earlier Claude Code work; forward `--fresh` when the user wants a new session. Do not explore resumable sessions with `task-resume-candidate` for plan.
- Never add `--write` or ask the child to edit files as part of planning.
- A plan is near-instant only for trivial requests. Plans that inspect a large repository can take a while; when neither mode flag is present, prefer foreground for a small bounded question and background for a broad, open-ended planning request. This heuristic belongs to the main thread.

Subagent launch:
- Hand this work off through Codex's built-in `default` subagent. Do not do the planning inline in the main Codex thread.
- Use `spawn_agent` with `fork_context: false`, omit `agent_type` (the omitted value selects the built-in default agent), omit `model` so the child inherits the parent model, and set `reasoning_effort: "medium"`.
- The child is a transient forwarder, not a planner. It runs exactly one companion `plan` command in the foreground and returns that command's stdout.
- Capture routing context once before spawning:
  `node "<plugin-root>/scripts/claude-companion.mjs" background-routing-context --kind task --json`
- If the response has a non-empty `ownerSessionId`, include `--owner-session-id <owner-session-id>` in the companion command. If it is empty, omit the flag entirely.
- If the response has a non-empty `jobId`, include `--job-id <job-id>` and `--cwd <workspaceRoot>` using `workspaceRoot` from the same response. Never emit an empty placeholder such as `--owner-session-id  --job-id`.
- Include `--view-state on-success` when the main thread waits for the result (foreground), and `--view-state defer` when it does not (background).
- Remove `--background` and `--wait` before building the companion command. The child must not add them back.
- If the request is multi-line or contains quotes, backticks, or XML-style blocks that would make a single inline shell command fragile, save the exact request text to a temporary prompt file outside the repository and pass its absolute path with `--prompt-file` instead.
- If routing context returned a non-empty `parentThreadId`, put it in the child prompt for the one-shot completion notification. If it is empty, continue without notification.

Child forwarding message:
- Tell the child it is a transient forwarder for Claude Code plan, not the planner. It must not inspect the repository, read files, run tests, or do the planning itself.
- Give it exactly one shell command to run, built from the arguments above.
- Run that command in the foreground, not as a background terminal or detached process. Do not start a second command or return before the companion exits.
- If the available shell tool is `exec_command`, call it in non-interactive mode with the longest `yield_time_ms` it allows; if it returns a session id before the command exits, keep waiting on that same session with `write_stdin` and empty `chars` until it exits.
- For that call, pass `sandbox_permissions: "require_escalated"` and the justification `Allow the Claude Code companion to contact the Claude API for this requested plan.` Do not first try the command in the default network-disabled sandbox.
- For foreground plan, tell the child to return the command's stdout exactly as text, with no added preamble, summary, or code fence, ignoring stderr progress lines such as `[cc] ...`.
- For background plan, the child still runs the command in the foreground of its own thread. If a parent thread id was provided, allow at most one `send_input` call after a successful shell result, using the exact shape `send_input({ target: <parent-thread-id>, message: <steering-message> })`. The child's final assistant message should be that same steering message instead of the raw result.
- The steering message is exactly `Background Claude Code plan finished. Open it with $cc:result <jobId>.` when a reserved job id is available; otherwise `Background Claude Code plan finished. Inspect it with $cc:status first, then use $cc:result for the finished job you want to open.` Do not embed the raw plan in it and do not send it on failure.
- Tell the child to return companion errors unchanged so setup or authentication problems reach the user.

Execution:
- Foreground: spawn the subagent, wait for it, and return its stdout exactly. Do not summarize or reformat the plan.
- Background: spawn the subagent without waiting in this turn. Tell the user `Claude Code plan started in the background. Check the subagent session or $cc:status for progress, and once it is done we will let you know to see the results.`
- If the companion reports missing setup or authentication, direct the user to `$cc:setup`.
