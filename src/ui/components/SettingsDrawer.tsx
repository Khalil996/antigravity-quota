import React, { useEffect, useState } from 'react';
import type { QuotaConfig } from '../../shared/types.js';

interface SettingsDrawerProps {
  config: QuotaConfig;
  capsuleSupported: boolean;
  saving: boolean;
  totalHistoryCount: number;
  onSave: (patch: Partial<QuotaConfig>) => Promise<void>;
  onClearHistory: () => Promise<void>;
  onClose: () => void;
}

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  config,
  capsuleSupported,
  saving,
  totalHistoryCount,
  onSave,
  onClearHistory,
  onClose,
}) => {
  const [autoEmbed, setAutoEmbed] = useState(config.autoEmbedOnLaunch);
  const [showCapsule, setShowCapsule] = useState(config.showCapsule);
  const [warning, setWarning] = useState(config.warningThresholdPercent);
  const [critical, setCritical] = useState(config.criticalThresholdPercent);
  const [autoRefresh, setAutoRefresh] = useState(config.autoRefreshSeconds);
  const [fiveHourBudgetM, setFiveHourBudgetM] = useState(
    config.fiveHourTokenBudget > 0
      ? String(Math.round((config.fiveHourTokenBudget / 1_000_000) * 100) / 100)
      : '',
  );
  const [dailyBudgetM, setDailyBudgetM] = useState(
    config.dailyTokenBudget > 0
      ? String(Math.round((config.dailyTokenBudget / 1_000_000) * 100) / 100)
      : '',
  );
  const [brainDir, setBrainDir] = useState(config.brainDir);
  const [agyBinPath, setAgyBinPath] = useState(config.agyBinPath);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    setShowCapsule(config.showCapsule);
    setAutoEmbed(config.autoEmbedOnLaunch);
    setWarning(config.warningThresholdPercent);
    setCritical(config.criticalThresholdPercent);
    setAutoRefresh(config.autoRefreshSeconds);
    setFiveHourBudgetM(
      config.fiveHourTokenBudget > 0
        ? String(
            Math.round((config.fiveHourTokenBudget / 1_000_000) * 100) / 100,
          )
        : '',
    );
    setDailyBudgetM(
      config.dailyTokenBudget > 0
        ? String(Math.round((config.dailyTokenBudget / 1_000_000) * 100) / 100)
        : '',
    );
    setBrainDir(config.brainDir);
    setAgyBinPath(config.agyBinPath);
  }, [config]);

  const handleWarningChange = (val: number) => {
    setWarning(val);
    if (critical >= val) {
      setCritical(Math.max(1, val - 5));
    }
  };

  const handleCriticalChange = (val: number) => {
    const safeVal = Math.min(val, Math.max(1, warning - 1));
    setCritical(safeVal);
  };

  const parseMillions = (str: string): number => {
    const trimmed = str.trim();
    if (!trimmed) return 0;
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num <= 0) return 0;
    return Math.round(num * 1_000_000);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave({
      ...(capsuleSupported && { showCapsule, autoEmbedOnLaunch: autoEmbed }),
      warningThresholdPercent: warning,
      criticalThresholdPercent: critical,
      autoRefreshSeconds: autoRefresh,
      fiveHourTokenBudget: parseMillions(fiveHourBudgetM),
      dailyTokenBudget: parseMillions(dailyBudgetM),
      brainDir: brainDir.trim(),
      agyBinPath: agyBinPath.trim(),
    });
  };

  return (
    <form className="section-card" onSubmit={handleSubmit}>
      <div className="section-header">
        <div>
          <h2 className="section-title">预算、预警阈值与数据源配置</h2>
          <div className="section-meta">
            配置会实时持久化到插件本地数据目录，免 CLI 预算预警与官方配额预警共用阈值
          </div>
        </div>
        <button type="button" className="btn btn-sm" onClick={onClose}>
          收起
        </button>
      </div>

      <div className="settings-grid">
        {capsuleSupported && (
          <div className="field">
            <label htmlFor="show-capsule">
              在 Antigravity 右上角显示用量胶囊
              <input
                id="show-capsule"
                type="checkbox"
                checked={showCapsule}
                onChange={(e) => setShowCapsule(e.target.checked)}
              />
            </label>
            <label htmlFor="auto-embed">
              启动原版时自动重开一次，嵌入标题栏
              <input
                id="auto-embed"
                type="checkbox"
                checked={autoEmbed}
                disabled={!showCapsule}
                onChange={(e) => setAutoEmbed(e.target.checked)}
              />
            </label>
            <span className="field-hint">
              下次启动或更新后生效。重开可能中断任务，遇到未保存提示会等待。关闭此项时，可通过 Antigravity 胶囊.app 或 npm run titlebar 手动启动。
            </span>
          </div>
        )}
        <div className="field">
          <label htmlFor="warn-threshold">
            <span>低额度警告阈值（剩余 &lt;=）</span>
            <strong style={{ color: 'var(--warn)' }}>{warning}%</strong>
          </label>
          <input
            id="warn-threshold"
            className="range"
            type="range"
            min={5}
            max={90}
            step={1}
            value={warning}
            onChange={(e) => handleWarningChange(Number(e.target.value))}
          />
          <span className="field-hint">
            剩余额度或预算低于等于 {warning}% 时触发橙色警告
          </span>
        </div>

        <div className="field">
          <label htmlFor="crit-threshold">
            <span>紧急预警阈值（剩余 &lt;=）</span>
            <strong style={{ color: 'var(--danger)' }}>{critical}%</strong>
          </label>
          <input
            id="crit-threshold"
            className="range"
            type="range"
            min={1}
            max={Math.max(1, warning - 1)}
            step={1}
            value={critical}
            onChange={(e) => handleCriticalChange(Number(e.target.value))}
          />
          <span className="field-hint">
            剩余额度或预算低于等于 {critical}% 时触发红色紧急警示
          </span>
        </div>

        <div className="field">
          <label htmlFor="budget-5h">
            <span>5 小时 Token 预算上限（百万 / M，可选）</span>
          </label>
          <input
            id="budget-5h"
            className="input"
            type="number"
            min={0}
            step={0.5}
            placeholder="留空或 0 表示不限制，例如 5（即 5M）"
            value={fiveHourBudgetM}
            onChange={(e) => setFiveHourBudgetM(e.target.value)}
          />
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {['', '2', '5', '10'].map((preset) => (
              <button
                key={preset || 'off'}
                type="button"
                className="btn btn-sm"
                onClick={() => setFiveHourBudgetM(preset)}
              >
                {preset ? `${preset}M` : '不限'}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label htmlFor="budget-24h">
            <span>24 小时 Token 预算上限（百万 / M，可选）</span>
          </label>
          <input
            id="budget-24h"
            className="input"
            type="number"
            min={0}
            step={1}
            placeholder="留空或 0 表示不限制，例如 20（即 20M）"
            value={dailyBudgetM}
            onChange={(e) => setDailyBudgetM(e.target.value)}
          />
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {['', '10', '20', '50'].map((preset) => (
              <button
                key={preset || 'off'}
                type="button"
                className="btn btn-sm"
                onClick={() => setDailyBudgetM(preset)}
              >
                {preset ? `${preset}M` : '不限'}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label htmlFor="auto-refresh">自动刷新间隔</label>
          <select
            id="auto-refresh"
            className="select"
            value={autoRefresh}
            onChange={(e) => setAutoRefresh(Number(e.target.value))}
          >
            <option value={0}>关闭自动刷新</option>
            <option value={15}>每 15 秒</option>
            <option value={30}>每 30 秒（推荐）</option>
            <option value={60}>每 1 分钟</option>
            <option value={300}>每 5 分钟</option>
          </select>
          <span className="field-hint">
            免 CLI 本地扫描内置文件缓存，高频刷新几乎零开销
          </span>
        </div>

        <div className="field">
          <label htmlFor="brain-dir">Antigravity 日志目录（可选）</label>
          <input
            id="brain-dir"
            className="input"
            type="text"
            placeholder="留空自动使用 ~/.gemini/antigravity/brain"
            value={brainDir}
            onChange={(e) => setBrainDir(e.target.value)}
          />
          <span className="field-hint">
            免 CLI 模式读取各会话的 transcript.jsonl 消耗数据
          </span>
        </div>

        <div className="field">
          <label htmlFor="agy-bin-path">可选 agy CLI 路径</label>
          <input
            id="agy-bin-path"
            className="input"
            type="text"
            placeholder="留空自动探测（未安装也不影响免 CLI 模式）"
            value={agyBinPath}
            onChange={(e) => setAgyBinPath(e.target.value)}
          />
          <span className="field-hint">
            仅在需要查看官方剩余百分比和重置倒计时时使用
          </span>
        </div>
      </div>

      <div className="settings-footer">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {!confirmClear ? (
            <button
              type="button"
              className="btn btn-sm btn-danger"
              disabled={saving || totalHistoryCount === 0}
              onClick={() => setConfirmClear(true)}
            >
              清空配额快照 ({totalHistoryCount})
            </button>
          ) : (
            <>
              <span className="field-hint">确认清空全部本地配额历史快照？</span>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                disabled={saving}
                onClick={async () => {
                  await onClearHistory();
                  setConfirmClear(false);
                }}
              >
                确认清空
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setConfirmClear(false)}
              >
                取消
              </button>
            </>
          )}
        </div>

        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? '保存中...' : '保存配置'}
        </button>
      </div>
    </form>
  );
};
