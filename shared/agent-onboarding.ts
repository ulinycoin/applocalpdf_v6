/**
 * Copy shown in the Studio "Connect an agent" panel. Kept outside the component so the wording that
 * promises "your file never leaves this device" can be unit-tested: the prompt must name a real job,
 * forbid edits, and the tools list must match what localpdf-mcp actually exposes.
 */
export const AGENT_INSTALL_COMMAND = 'claude mcp add localpdf -- npx -y localpdf-mcp';

export const AGENT_JSON_CONFIG = `{
  "mcpServers": {
    "localpdf": {
      "command": "npx",
      "args": ["-y", "localpdf-mcp"]
    }
  }
}`;

export const AGENT_PROMPT =
  'Use the localpdf MCP server. Open the PDF at ~/Downloads/document.pdf (replace this path with your file), list its page count, metadata and embedded files, and tell me whether any text sits under a filled shape. Do not modify the original file.';

/** Mirrors the nine tools in localpdf-mcp/src/server.mjs. */
export const AGENT_TOOLS = [
  ['inspect', 'pages, sizes, SHA-256, embedded files — no document text leaves the process'],
  ['metadata', 'the whole info dictionary, XMP, attachments with sizes, annotations, incremental saves'],
  ['shapes', 'fills and images in paint order, plus text that still copies from under them'],
  ['merge', 'combines PDFs into one output file'],
  ['split', 'cuts a document into separate files'],
  ['compress', 'shrinks file size; images are not recompressed'],
  ['extract text', 'returns the text layer, page by page'],
  ['replace text', 'edits through an overlay; the original stays intact'],
  ['OCR', 'adds a searchable text layer to scans, including Cyrillic'],
] as const;

export type AgentAction = 'copy_command' | 'copy_prompt' | 'open_docs';
export type AgentCommand = 'claude_mcp_add' | 'npx';
