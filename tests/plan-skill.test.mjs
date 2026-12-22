/**
 * Copyright 2026 Sendbird, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const PROJECT_ROOT = path.resolve(
  fileURLToPath(new URL("../", import.meta.url))
);

function read(relativePath) {
  return fs.readFileSync(path.join(PROJECT_ROOT, relativePath), "utf8");
}

test("plan skill delegates a read-only planning request to the companion", () => {
  const skill = read("skills/plan/SKILL.md");
  const meta = read("skills/plan/agents/openai.yaml");

  assert.match(skill, /^---\nname: plan\n/);
  assert.match(skill, /description: '.*read-only.*implementation plan/);
  assert.match(skill, /Resolve `<plugin-root>` as two directories above this `SKILL\.md` file/);
  assert.match(skill, /claude-companion\.mjs" plan/);
  assert.match(skill, /always read-only/i);
  assert.match(skill, /Never add `--write`/);
  assert.match(skill, /Do not use plan for reviewing an existing diff/);
  assert.match(skill, /\$cc:rescue/);
  assert.match(skill, /background-routing-context --kind task --json/);
  assert.match(skill, /--view-state on-success/);
  assert.match(skill, /--view-state defer/);
  assert.match(skill, /sandbox_permissions: "require_escalated"/);
  assert.match(skill, /Background Claude Code plan finished\. Open it with \$cc:result <jobId>\./);
  assert.match(meta, /display_name: "Claude Code Plan"/);
  assert.match(meta, /read-only implementation plan/);
  assert.match(meta, /allow_implicit_invocation: false/);
});

test("plan prompt asks for an evidence-based plan and forbids implementation", () => {
  const prompt = read("prompts/plan.md");
  const readme = read("README.md");

  assert.match(prompt, /\{\{USER_REQUEST\}\}/);
  assert.match(prompt, /read-only mode/);
  assert.match(prompt, /Do not implement the plan/);
  assert.match(prompt, /Goal and success criteria/);
  assert.match(prompt, /Recommended approach/);
  assert.match(prompt, /Validation/);
  assert.match(readme, /nine commands/);
  assert.match(readme, /\$cc:plan/);
});
