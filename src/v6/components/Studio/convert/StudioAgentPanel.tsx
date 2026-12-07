import { useCallback, useRef, useState } from 'react';
import { LinearIcon } from '../../icons/linear-icon';
import type { PlatformRuntime } from '../../../../app/platform/create-platform';
import {
  AGENT_INSTALL_COMMAND,
  AGENT_JSON_CONFIG,
  AGENT_PROMPT,
  AGENT_TOOLS,
  type AgentAction,
  type AgentCommand,
} from '../../../../../shared/agent-onboarding';

interface StudioAgentPanelProps {
  onClose: () => void;
  runtime: PlatformRuntime;
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Falls through to the textarea path: http origins and some browsers block the async API.
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

function AgentCopyButton({
  text,
  label,
  action,
  command,
  onCopied,
}: {
  text: string;
  label: string;
  action: AgentAction;
  command?: AgentCommand;
  onCopied: (action: AgentAction) => void;
}): JSX.Element {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleClick = useCallback(async () => {
    onCopied(action);
    const ok = await copyToClipboard(text);
    if (!ok) {
      return;
    }
    setCopied(true);
    if (timer.current) {
      clearTimeout(timer.current);
    }
    timer.current = setTimeout(() => { setCopied(false); }, 1500);
  }, [action, onCopied, text]);

  return (
    <button type="button" className="agent-copy" onClick={() => { void handleClick(); }} aria-live="polite">
      <LinearIcon name="copy" size={12} />
      {copied ? 'Copied' : label}
    </button>
  );
}

export function StudioAgentPanel({ onClose, runtime }: StudioAgentPanelProps): JSX.Element {
  const track = useCallback((action: AgentAction, command?: AgentCommand) => {
    runtime.telemetry.track({
      type: 'MCP_INSTALL_INTENT',
      runId: crypto.randomUUID(),
      toolId: 'studio.agent',
      surface: 'studio',
      action,
      ...(command ? { command } : {}),
    });
  }, [runtime]);

  return (
    <div className="cvt-shell">
      <nav className="cvt-nav">
        <a className="studio-logo" href="#" onClick={(event) => { event.preventDefault(); onClose(); }}>
          <div className="studio-nav-logo-icon">L</div>
          <span className="studio-logo-title">LocalPDF</span>
        </a>
        <span className="studio-nav-sep">/</span>
        <span className="cvt-nav-tool">Connect an agent</span>
        <div style={{ flex: 1 }} />
        <button type="button" className="cvt-nav-btn" onClick={onClose}>
          <LinearIcon name="chevron-left" size={12} />
          All tools
        </button>
        <button type="button" className="cvt-nav-btn" onClick={onClose}>
          Studio
        </button>
      </nav>

      <div className="cvt-page-wrap custom-scrollbar">
        <div className="cvt-page">
          <div className="cvt-tool-header">
            <div className="cvt-tool-icon">
              <LinearIcon name="cursor" size={20} />
            </div>
            <div>
              <div className="cvt-tool-title">Connect an agent</div>
              <div className="cvt-tool-desc">
                Let Claude Code, Cursor or another MCP client work with your PDFs through a server that runs on
                your own machine.
              </div>
              <div className="cvt-privacy-badge">
                <LinearIcon name="lock" size={10} />
                Local process · your files never reach our servers
              </div>
            </div>
          </div>

          <div className="cvt-stage">
            <div className="agent-privacy">
              <strong>Your file never leaves this device.</strong>
              <p>
                The agent talks to <code>localpdf-mcp</code>, a process that starts on your computer and reads
                files from your disk. Nothing is uploaded to LocalPDF, there is no account and no API key:
                the same editing engine runs inside the agent, not in our cloud.
              </p>
              <p>
                You can check it yourself — open your browser's Network tab while the agent works. There is no
                request carrying your document, because the server has no network step at all.
              </p>
            </div>

            <div className="agent-step">
              <div className="agent-step-head">
                <span className="agent-step-num">1</span>
                <span className="agent-step-title">Register the server</span>
              </div>
              <p className="agent-step-note">One command in Claude Code. Node 22 or newer.</p>
              <div className="agent-code">
                <pre><code>{AGENT_INSTALL_COMMAND}</code></pre>
                <AgentCopyButton
                  text={AGENT_INSTALL_COMMAND}
                  label="Copy"
                  action="copy_command"
                  command="claude_mcp_add"
                  onCopied={(action) => { track(action, 'claude_mcp_add'); }}
                />
              </div>
              <details className="agent-details">
                <summary>Using Cursor or Claude Desktop?</summary>
                <p className="agent-step-note">Add this to the client's MCP config file:</p>
                <div className="agent-code">
                  <pre><code>{AGENT_JSON_CONFIG}</code></pre>
                  <AgentCopyButton
                    text={AGENT_JSON_CONFIG}
                    label="Copy"
                    action="copy_command"
                    command="npx"
                    onCopied={(action) => { track(action, 'npx'); }}
                  />
                </div>
              </details>
            </div>

            <div className="agent-step">
              <div className="agent-step-head">
                <span className="agent-step-num">2</span>
                <span className="agent-step-title">Paste a starting prompt</span>
              </div>
              <p className="agent-step-note">
                It names one real job and forbids edits. Replace the path with the file you actually want
                checked.
              </p>
              <div className="agent-code agent-code--prompt">
                <pre><code>{AGENT_PROMPT}</code></pre>
                <AgentCopyButton
                  text={AGENT_PROMPT}
                  label="Copy prompt"
                  action="copy_prompt"
                  onCopied={(action) => { track(action); }}
                />
              </div>
            </div>

            <div className="agent-step">
              <div className="agent-step-head">
                <span className="agent-step-num">3</span>
                <span className="agent-step-title">What the agent can do</span>
              </div>
              <ul className="agent-tools">
                {AGENT_TOOLS.map(([name, description]) => (
                  <li key={name}>
                    <code>{name}</code>
                    <span>{description}</span>
                  </li>
                ))}
              </ul>
              <p className="agent-step-note">
                The server never overwrites your source file: results are written next to it, and the
                original keeps its bytes.
              </p>
            </div>

            <div className="agent-actions">
              <button
                type="button"
                className="cvt-btn-primary"
                onClick={() => {
                  track('open_docs');
                  window.open('https://localpdf.online/pdf-mcp-server', '_blank', 'noopener');
                }}
              >
                Read the setup guide
              </button>
              <button type="button" className="cvt-btn-ghost" onClick={onClose}>
                Back to canvas
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
