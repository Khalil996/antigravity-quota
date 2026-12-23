import React, { useState } from 'react';
import type { FetchDiagnostics } from '../../shared/types.js';

interface SetupBannerProps {
  diagnostics: FetchDiagnostics;
  onRetry: () => void;
  onOpenSettings: () => void;
  refreshing: boolean;
}

const INSTALL_CMD = 'curl -fsSL https://antigravity.google/cli/install.sh | bash';

export const SetupBanner: React.FC<SetupBannerProps> = ({
  diagnostics,
  onRetry,
  onOpenSettings,
  refreshing,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be restricted in sandboxed iframe
    }
  };

  const title =
    diagnostics.status === 'cli_missing'
      ? '尚未检测到 Antigravity CLI (agy)'
      : diagnostics.status === 'auth_required'
        ? '需要登录 Antigravity CLI'
        : diagnostics.status === 'unsupported_plan'
          ? '当前认证模式不支持 agy usage'
          : '获取实时额度失败';

  return (
    <div className="setup-card">
      <div className="setup-header">
        <div>
          <h3 className="setup-title">{title}</h3>
          <p className="setup-desc">{diagnostics.message}</p>
        </div>
        <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
          <button type="button" className="btn btn-sm" onClick={onOpenSettings}>
            配置路径
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={refreshing}
            onClick={onRetry}
          >
            {refreshing ? '检测中...' : '重新检测'}
          </button>
        </div>
      </div>

      {diagnostics.status === 'cli_missing' && (
        <>
          <div className="code-block">
            <code>{INSTALL_CMD}</code>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => handleCopy(INSTALL_CMD)}
            >
              {copied ? '已复制' : '复制'}
            </button>
          </div>
          <div className="field-hint">
            1. 安装完成后在终端执行 <code>agy</code> 完成账号登录，随后点击右上角「重新检测」。
            <br />
            2. 也可以在 Antigravity App 中打开 <strong>Settings &gt; Models &amp; Usage</strong> 直接查看内置用量页。
          </div>
        </>
      )}

      {diagnostics.status === 'auth_required' && (
        <div className="code-block">
          <code>agy</code>
          <span className="field-hint">在终端运行并按提示完成 Google 账号登录</span>
        </div>
      )}

      {diagnostics.rawError && (
        <div className="raw-error">{diagnostics.rawError}</div>
      )}
    </div>
  );
};
