import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AGENT_INSTALL_COMMAND,
  AGENT_JSON_CONFIG,
  AGENT_PROMPT,
  AGENT_TOOLS,
} from '../shared/agent-onboarding';

/**
 * The panel tells people to run a command and paste a prompt. If either drifts from the published
 * package, the first thing a new user sees is a failure, so the copy is pinned here.
 */
test('the install command points at the published localpdf-mcp package', () => {
  assert.equal(AGENT_INSTALL_COMMAND, 'claude mcp add localpdf -- npx -y localpdf-mcp');
  assert.match(AGENT_INSTALL_COMMAND, /npx -y localpdf-mcp$/);
});

test('the JSON config registers a local stdio server', () => {
  const parsed = JSON.parse(AGENT_JSON_CONFIG) as {
    mcpServers: Record<string, { command: string; args: string[] }>;
  };
  assert.deepEqual(parsed.mcpServers.localpdf, {
    command: 'npx',
    args: ['-y', 'localpdf-mcp'],
  });
});

test('the starting prompt names a real job and forbids edits', () => {
  assert.match(AGENT_PROMPT, /^Use the localpdf MCP server\./);
  assert.match(AGENT_PROMPT, /list its page count, metadata and embedded files/);
  assert.match(AGENT_PROMPT, /Do not modify the original file/);
  assert.match(AGENT_PROMPT, /replace this path with your file/);
});

test('the tool list mirrors the nine tools the server exposes', () => {
  assert.equal(AGENT_TOOLS.length, 9);
  assert.deepEqual(
    AGENT_TOOLS.map(([name]) => name),
    ['inspect', 'metadata', 'shapes', 'merge', 'split', 'compress', 'extract text', 'replace text', 'OCR'],
  );
});
