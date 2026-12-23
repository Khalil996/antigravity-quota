import type { capsuleSummary } from '../server/capsule.js';
type Summary = ReturnType<typeof capsuleSummary>;
type Item = HTMLElement & {
  updateQuota?: (summary: Summary, scanned: number) => boolean;
};
const id = 'antigravity-quota-titlebar';
const formatter = new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 3 });
const tokens = (n: number) => formatter.format(n);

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
  :host([data-small]) .metric + .metric, :host([data-mini]) .metric, :host([data-mini]) .arrow { display:none }
  .panel { position:fixed; inset:auto; margin:0; width:min(302px,calc(100vw - 16px)); padding:15px 16px;
    border:1px solid light-dark(#0002,#fff2); border-radius:15px; font:inherit; line-height:1.5;
    color:light-dark(#202427,#f1f3f5); background:light-dark(#fff,#242628);
    box-shadow:0 10px 35px #0002,0 2px 5px #0001; text-align:left; overflow:auto; user-select:text }
  header,footer { display:flex; align-items:center; gap:8px }
  header { margin-bottom:10px } header b { font-size:14px }
  header button { margin-left:auto; border-radius:7px; font-size:18px; width:26px; height:26px; line-height:1 }
  header button:hover { background:color-mix(in srgb,currentColor 9%,transparent) }
  header button:disabled { opacity:.45; cursor:wait }
  .row { display:grid; grid-template-columns:1fr 1fr 1fr; text-align:right; padding:4px 0 }
  .row span:first-child { text-align:left; color:var(--muted) }
  .total { font-size:16px; font-weight:600; padding:0 0 9px; margin-bottom:6px; border-bottom:1px solid #8883 }
  .budget { color:var(--accent); font-weight:600 }
  footer { margin-top:8px; padding-top:10px; justify-content:space-between; border-top:1px solid #8883; font-size:11px }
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
  host.dataset.version = '2';
  const shadow = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(styles);
  shadow.adoptedStyleSheets = [sheet];
  const button = element('button', 'pill');
  button.type = 'button';
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', 'usage');
  button.setAttribute('aria-haspopup', 'dialog');
  button.title = '查看本地 Token 用量（含缓存）';
  const panel = element('section', 'panel');
  panel.id = 'usage';
  panel.popover = 'auto';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', '本地 Token 用量');
  const header = element('header');
  const refresh = element('button', '', '↻');
  refresh.type = 'button';
  refresh.title = '立即刷新';
  refresh.setAttribute('aria-label', refresh.title);
  const body = element('div');
  header.append(element('b','','本地 Token 用量'), element('span','muted','含缓存'), refresh);
  panel.append(header, body);
  shadow.append(button, panel);

  let requested = false;
  let lastScan = -1;
  const position = () => {
    const r = button.getBoundingClientRect();
    panel.style.top = (r.bottom + 7) + 'px';
    panel.style.right = Math.max(8, Math.min(innerWidth - 310, innerWidth - r.right)) + 'px';
    panel.style.maxHeight = Math.max(80, innerHeight - r.bottom - 16) + 'px';
  };
  const request = () => { refresh.disabled = requested = true; };
  refresh.onclick = request;
  // Native popover handling keeps Escape, light dismissal and focus restoration.
  button.popoverTargetElement = panel;
  panel.onbeforetoggle = (event) => {
    if (event.newState === 'open') {
      position();
      request();
    }
    button.setAttribute('aria-expanded', String(event.newState === 'open'));
  };
  const metric = (label: string, total: number) => {
    const span = element('span', 'metric');
    span.append(element('span', 'muted', label), element('b', '', tokens(total)));
    return span;
  };
  function row(label: string, a: string, b: string, cls = '') {
    const line = element('div','row ' + cls);
    line.append(element('span','',label),element('span','',a),element('span','',b));
    body.append(line);
  }
  host.updateQuota = (summary, scanned) => {
    const shouldRefresh = requested;
    requested = false;
    if (panel.matches(':popover-open')) position();
    if (lastScan === scanned) return shouldRefresh;
    lastScan = scanned;
    refresh.disabled = false;
    const {five:a, day:b} = summary;
    host.dataset.level = summary.status;
    const bars = element('span','bars');
    bars.append(element('i'), element('i'), element('i'));
    button.replaceChildren(bars);
    body.replaceChildren();
    if (!summary.available) {
      button.append(element('span','metric','用量暂不可用'));
      button.setAttribute('aria-label','用量暂不可用');
      body.textContent = '读取失败，请检查额度监控中的日志目录。';
      return shouldRefresh;
    }
    button.append(metric('5h',a.total),metric('24h',b.total),element('span','arrow'));
    button.setAttribute('aria-label', `本地 Token 用量，近 5 小时 ${a.total}，近 24 小时 ${b.total}`);
    row('', '近 5 小时', '近 24 小时', 'muted');
    row('总量',tokens(a.total),tokens(b.total),'total');
    row('新增输入',tokens(a.input),tokens(b.input));
    row('缓存读取',tokens(a.cache),tokens(b.cache));
    row('输出',tokens(a.output),tokens(b.output));
    const percent = (n?: number) => n === undefined ? '—' : n.toFixed(1) + '%';
    row('缓存命中率',percent(a.hitRate),percent(b.hitRate));
    row('模型调用',a.calls + ' 次',b.calls + ' 次');
    if (a.budget !== undefined || b.budget !== undefined) {
      row('预算已用',percent(a.budget),percent(b.budget),'budget');
    }
    const footer = element('footer','muted');
    const time = new Date(scanned).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});
    footer.append(element('span','','更新于 ' + time),element('span','',
      summary.refreshSeconds ? '每 ' + summary.refreshSeconds + ' 秒刷新' : '手动刷新'));
    body.append(footer);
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
  if (!host?.updateQuota || host.dataset.version !== '2') {
    host?.remove();
    host = mount();
  }
  if (host.nextElementSibling !== more) more.before(host);
  const size = capsuleSize(toolbar.parentElement!.clientWidth);
  host.toggleAttribute('data-small', size === 'small');
  host.toggleAttribute('data-mini', size === 'mini');
  host.style.colorScheme = document.documentElement.classList.contains('dark') ||
    getComputedStyle(toolbar).colorScheme === 'dark' ? 'dark' : 'light';
  if (host.updateQuota!(summary, scanned)) return 'refresh';
  return host.getBoundingClientRect().width > 0 ? 'mounted' : 'waiting';
}
