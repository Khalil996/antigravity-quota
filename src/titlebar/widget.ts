import { createPanel, panelCSS, percent, type Summary } from './panel.js';
type Item = HTMLElement & {
  updateQuota?: (summary: Summary, scanned: number) => boolean | string;
};
const id = 'antigravity-quota-titlebar';
const styles = `
  :host { display:inline-flex; flex:none; margin-inline:3px; -webkit-app-region:no-drag;
    --accent:light-dark(#087e73,#65dbc8); --muted:color-mix(in srgb,currentColor 65%,transparent);
    font:12px -apple-system,BlinkMacSystemFont,sans-serif; font-variant-numeric:tabular-nums }
  :host([data-level=warning]) { --accent:light-dark(#b45309,#ffb550) }
  :host([data-level=critical]) { --accent:light-dark(#c42d41,#ff8592) }
  * { box-sizing:border-box; -webkit-app-region:no-drag }
  button { cursor:pointer; color:inherit; font:inherit; border:0; padding:0; background:transparent }
  button:focus-visible { outline:2px solid var(--accent); outline-offset:1px }
  .pill { height:25px; display:flex; align-items:center; gap:6px; border-radius:20px; padding:0 10px;
    font-size:11px; white-space:nowrap; border:1px solid color-mix(in srgb,var(--accent) 23%,transparent);
    background:color-mix(in srgb,var(--accent) 7%,transparent) }
  .pill:hover,.pill[aria-expanded=true] { background:color-mix(in srgb,var(--accent) 15%,transparent) }
  .bars { width:13px; height:11px; display:flex; align-items:end; gap:2px; color:var(--accent) }
  .bars i { background:currentColor; border-radius:1.5px; width:3px; height:5px }
  .bars i:nth-child(2) { height:8px } .bars i:last-child { height:11px }
  .metric { display:inline-flex; align-items:center; gap:4px }
  .metric + .metric { padding-left:7px; border-left:1px solid color-mix(in srgb,currentColor 16%,transparent) }
  .muted { color:var(--muted); font-weight:500 } b { font-weight:600 }
  .arrow { width:6px; height:6px; border:solid var(--muted); border-width:0 1.5px 1.5px 0;
    transform:translateY(-1px) rotate(45deg); margin-left:2px }
  [aria-expanded=true] .arrow { transform:translateY(1px) rotate(225deg) }
  :host([data-small]) .bars, :host([data-small]) .arrow,
  :host([data-mini]) .pill > .muted, :host([data-mini]) .metric, :host([data-mini]) .arrow { display:none }
  :host([data-small]) .pill { gap:4px; padding-inline:6px; font-size:10px }
  .panel { position:fixed; inset:auto; margin:0; width:min(376px,calc(100vw - 16px)); height:380px; padding:0;
    border:0; border-radius:15px;
    background:transparent; overscroll-behavior:contain;
    box-shadow:0 12px 38px #10182929,0 2px 6px #10182914,0 0 0 1px #7a849230; overflow:hidden; user-select:text }
`;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}

function mount(): Item {
  const host: Item = element('span');
  host.id = id;
  host.dataset.version = '6';
  const shadow = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(styles + panelCSS);
  shadow.adoptedStyleSheets = [sheet];
  const button = element('button', 'pill');
  button.type = 'button';
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', 'usage');
  button.setAttribute('aria-haspopup', 'dialog');
  button.title = '查看 5h 和 7day 官方剩余额度（各模型组最低值）';
  const panel = element('section', 'panel');
  panel.id = 'usage';
  panel.popover = 'auto';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', '额度监控');
  let requested = false;
  let lastScan = -1;
  let preference = '';
  let lastHeartbeat = Date.now();
  const watchdog = setInterval(() => {
    if (!host.isConnected) {
      clearInterval(watchdog);
      return;
    }
    if (Date.now() - lastHeartbeat > 12000) {
      clearInterval(watchdog);
      host.remove();
    }
  }, 3000);
  const monitor = createPanel(() => { requested = true; },
    theme => { preference = 'theme:' + theme; }, height => { panel.style.height = height + 'px'; });
  panel.append(monitor.root);
  shadow.append(button, panel);
  const position = () => {
    const r = button.getBoundingClientRect();
    panel.style.top = (r.bottom + 7) + 'px';
    panel.style.right = Math.max(8, Math.min(innerWidth - 384, innerWidth - r.right)) + 'px';
    panel.style.maxHeight = Math.max(80, innerHeight - r.bottom - 16) + 'px';
  };
  // Native popover handling keeps Escape, light dismissal and focus restoration.
  button.popoverTargetElement = panel;
  panel.onbeforetoggle = (event) => {
    if (event.newState === 'open') {
      position();
      requested = true;
    }
    if (event.newState === 'closed') monitor.closeMenu();
    button.setAttribute('aria-expanded', String(event.newState === 'open'));
  };
  const metric = (label: string, left: number | null) => {
    const span = element('span', 'metric');
    span.append(element('span', 'muted', label), element('b', '', percent(left)));
    return span;
  };
  host.updateQuota = (summary, scanned) => {
    lastHeartbeat = Date.now();
    if (preference) {
      const message = preference;
      preference = '';
      return message;
    }
    const shouldRefresh = requested;
    requested = false;
    if (panel.matches(':popover-open')) {
      position();
      monitor.tick();
    }
    if (lastScan === scanned) return shouldRefresh;
    lastScan = scanned;
    monitor.update(summary, scanned);
    host.dataset.level = summary.status;
    const bars = element('span','bars');
    bars.append(element('i'), element('i'), element('i'));
    button.replaceChildren(bars, element('span','muted','剩余'),
      metric('5h',summary.five), metric('7day',summary.week), element('span','arrow'));
    button.setAttribute('aria-label', `官方最低剩余额度，5 小时 ${percent(summary.five)}，7 天 ${percent(summary.week)}`);
    return shouldRefresh;
  };
  return host;
}

export function capsuleSize(width: number) {
  return width < 490 ? 'mini' : width < 710 ? 'small' : 'full';
}

export function render(summary: Summary | null, scanned: number) {
  let host = document.getElementById(id) as Item | null;
  const toolbar = document.querySelector<HTMLElement>('[data-testid="pane-titlebar-toolbar"]');
  const more = toolbar?.querySelector<HTMLElement>('[data-testid="titlebar-more-actions"]');
  if (!summary || !toolbar || !more) {
    host?.remove();
    return summary ? 'waiting' : 'hidden';
  }
  if (!host?.updateQuota || host.dataset.version !== '6') {
    host?.remove();
    host = mount();
  }
  if (host.nextElementSibling !== more) more.before(host);
  const size = capsuleSize(toolbar.parentElement!.clientWidth);
  host.toggleAttribute('data-small', size === 'small');
  host.toggleAttribute('data-mini', size === 'mini');
  host.style.colorScheme = document.documentElement.classList.contains('dark') ||
    getComputedStyle(toolbar).colorScheme === 'dark' ? 'dark' : 'light';
  const request = host.updateQuota!(summary, scanned);
  if (request) return request === true ? 'refresh' : request;
  return host.getBoundingClientRect().width > 0 ? 'mounted' : 'waiting';
}
