import type { capsuleSummary } from '../server/capsule.js';

export type Summary = ReturnType<typeof capsuleSummary>;
type Call = NonNullable<Summary['local']>['calls'][number];
const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 3 });
const tokens = (value: number) => compact.format(value);
export const percent = (value: number | null) => value == null ? '—' : value + '%';
const time = (iso: string | number, long = false) =>
  new Date(iso).toLocaleString('zh-CN', { ...(long ? { month: '2-digit', day: '2-digit' } : {}),
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

export function countdown(iso: string | null, now = Date.now()) {
  if (!iso) return '暂无重置时间';
  const n = Math.ceil((Date.parse(iso) - now) / 60000);
  if (!Number.isFinite(n) || n <= 0) return '等待更新';
  const hours = Math.floor(n / 60);
  const duration = hours >= 24 ? Math.floor(hours / 24) + '天 ' + hours % 24 + '小时'
    : (hours ? hours + '小时 ' : '') + (n % 60) + '分';
  return duration + '后重置';
}

const paths = {
  layers: 'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5',
  refresh: 'M21 4v6h-6 M20 10a8.5 8.5 0 1 0 0 6',
  down: 'M6 9l6 6 6-6',
  check: 'M5 12l4 4 10-10',
  spark: 'M12 1Q13.5 10.5 23 12Q13.5 13.5 12 23Q10.5 13.5 1 12Q10.5 10.5 12 1Z',
  rays: 'M12 2v20M2 12h20M5 5l14 14M5 19L19 5M3 8l18 8M8 3l8 18M3 16l18-8M8 21l8-18',
  moon: 'M21 14A9.3 9.3 0 0 1 10 3a9.3 9.3 0 1 0 11 11Z',
  sun: 'M16 12a4 4 0 1 1-8 0a4 4 0 1 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
};
function icon(name: keyof typeof paths) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  const p = document.createElementNS(svg.namespaceURI,'path');
  p.setAttribute('d', paths[name]);
  svg.append(p);
  return svg;
}

// No HTML interpolation: model labels originate from the local CLI and logs.
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, ...parts: (Node|string)[]) {
  const n = document.createElement(tag);
  n.className = cls;
  n.append(...parts);
  return n;
}
const box = (cls: string,...parts: (Node|string)[]) => el('div',cls,...parts);
const text = (s: string,cls='') => el('span',cls,s);
function action(label: string, fn: () => void, cls = '', ...parts: (Node|string)[]) {
  const button = el('button',cls,...(parts.length ? parts : [label]));
  button.type = 'button';
  button.setAttribute('aria-label',label);
  button.onclick = fn;
  return button;
}

export const panelCSS = `
.monitor{color-scheme:light;--bg:#fff;--fg:#1a2434;--mut:#647185;--soft:#f3f5f8;--pick:#fff;
 --line:#e8ebf0;--track:#e9eef5;--blue:#386fe8;--mint:#14a38e;--ok:#0a996c;--warn:#b66b08;--red:#d03e55;
 --hover:#ebf1ff;--orange:#d3744c;--shadow:0 1px 4px #18223820,0 0 0 1px #17233708;
 position:relative;box-sizing:border-box;display:flex;flex-direction:column;width:100%;height:100%;
 font:12px/1.4 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;font-variant-numeric:tabular-nums;
 color:var(--fg);text-align:left;white-space:normal;background:var(--bg);letter-spacing:normal}
.monitor[data-theme=dark]{color-scheme:dark;--bg:#191c23;--fg:#eef2f9;--mut:#a1aec2;--soft:#242933;--pick:#373e4c;
 --line:#303642;--track:#323a48;--blue:#7aa7ff;--mint:#43cfb4;--ok:#48d8a2;--warn:#ffb95d;--red:#ff8495;
 --hover:#293853;--orange:#ffa580;--shadow:0 1px 4px #0003,0 0 0 1px #ffffff08}
.monitor *{box-sizing:border-box;-webkit-app-region:no-drag}
.monitor [hidden]{display:none!important}
.monitor svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.85;stroke-linecap:round;stroke-linejoin:round;flex:none}
.monitor button{appearance:none;display:inline-flex;align-items:center;justify-content:center;gap:7px;font:inherit;color:inherit;
 background:transparent;cursor:pointer;border:0;min-width:0;padding:0;border-radius:7px}
.monitor button:hover,.monitor summary:hover{background:var(--soft)}
.monitor button:focus-visible,.monitor summary:focus-visible{outline:2px solid var(--blue);outline-offset:-1px}
.monitor .line{display:flex;align-items:center;gap:7px;min-width:0}
.monitor .grow{flex:1;min-width:0}
.monitor .fit{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.monitor .dim{color:var(--mut);font-size:11px}
.monitor .head{flex:none;padding:10px 13px 8px;gap:3px}
.monitor .head button{height:30px}
.monitor .head .tool{width:30px;color:var(--mut)}
.monitor .head .tool:hover{color:var(--fg)}
.monitor button:disabled{opacity:.5;cursor:wait}
.monitor .picker{min-width:0;flex:1}
.monitor .head .trigger{max-width:100%;padding:0 6px;font-weight:650;font-size:14px}
.monitor .trigger>svg:last-child{width:14px;color:var(--mut)}
.monitor .trigger[aria-expanded=true]>svg:last-child{transform:rotate(180deg)}
.monitor .menu{position:absolute;z-index:2;top:44px;left:12px;width:min(276px,calc(100% - 24px));
 max-height:min(284px,100% - 54px);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;
 border-radius:12px;padding:5px;background:var(--bg);border:1px solid var(--line);box-shadow:0 9px 28px #0d172c29,0 1px 4px #0d172c0c}
.monitor .menu button{height:30px;display:flex;width:100%;text-align:left;padding:0 9px;gap:9px}
.monitor .menu [aria-checked=true]{color:var(--blue);background:var(--hover);font-weight:600}
.monitor .mark{display:inline-flex;color:var(--blue)}
.monitor .spark svg{fill:currentColor;stroke-width:.7}
.monitor .rays{color:var(--orange)}
.monitor .tabs,.monitor .themes{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));padding:3px;background:var(--soft);border-radius:10px;color:var(--mut)}
.monitor .tabs{margin:0 14px;flex:none}
.monitor .tabs button,.monitor .themes button{font-weight:500;height:26px;white-space:nowrap}
.monitor .active,.monitor .active:hover{color:var(--fg);background:var(--pick);box-shadow:var(--shadow);font-weight:600}
.monitor .section{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:0 18px}
.monitor .group{padding:11px 0 10px;--fill:var(--blue)}
.monitor .group+.group{border-top:1px solid var(--line)}
.monitor .group.alt{--fill:var(--mint)}
.monitor .heading{font-weight:650;font-size:13px}
.monitor .columns{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:22px;margin-top:5px}
.monitor .quota{font-size:11px;color:var(--mut)}
.monitor .quota strong{font-size:17px;letter-spacing:-.35px;color:var(--fg);line-height:21px}
.monitor .bar{height:5px;border-radius:5px;background:var(--track);overflow:hidden;margin:5px 0}
.monitor .bar i{height:100%;border-radius:5px;display:block;background:var(--fill,var(--blue))}
.monitor .low{--fill:var(--warn)}.monitor .empty{--fill:var(--red)}
.monitor :is(.low,.empty) strong{color:var(--fill)}
.monitor .stats{display:grid;grid-template-columns:repeat(3,1fr);border-radius:11px;background:var(--soft);padding:9px 0;margin:3px 0 10px;text-align:center}
.monitor .stats div+div{border-left:1px solid var(--line)}
.monitor .stats b{display:block;font-size:15px;margin-top:1px}
.monitor .footer{border-top:1px solid var(--line);padding:8px 18px;flex:none}
.monitor .dot{width:6px;height:6px;border-radius:50%;background:var(--ok)}
.monitor .dot.warn{background:var(--warn)}
.monitor .note{color:var(--mut);line-height:1.6;margin:10px 0;font-size:11px;overflow-wrap:anywhere}
.monitor .row{display:grid;grid-template-columns:1.3fr 1fr 1fr;text-align:right;padding:6px 0}
.monitor .row span:first-child{text-align:left;color:var(--mut)}
.monitor .row+.row,.monitor details+details{border-top:1px solid var(--line)}
.monitor .spaced{margin-top:13px}
.monitor .caption{margin:13px 0 8px}
.monitor summary{padding:9px 5px;cursor:pointer;list-style:none;border-radius:7px}
.monitor summary::-webkit-details-marker{display:none}
.monitor details[open] summary svg{transform:rotate(180deg)}
.monitor .parts{display:grid;grid-template-columns:1fr 1fr;background:var(--soft);border-radius:9px;padding:9px 10px;gap:6px 18px;margin:0 0 8px}
.monitor .themes{grid-template-columns:repeat(3,minmax(0,1fr));margin-bottom:8px}
.monitor label{display:flex;align-items:center;justify-content:space-between;padding:7px 0;cursor:pointer}
.monitor input{accent-color:var(--blue);margin:0;width:15px;height:15px}
.monitor .link{color:var(--blue);padding:4px 0}
@media(max-width:330px){.monitor .columns{gap:10px}.monitor .section{padding-inline:10px}.monitor .tabs{margin:0 8px;font-size:11px}}
`;

type Group = Summary['groups'][number];
type Theme = Summary['theme'];
const baseName = (name: string) => name.toLowerCase()
  .replace(/^gemini \d+(?:\.\d+)? /, 'gemini ')
  .replace(/ \((high|medium|low|extra)\)$/, '');
const groupName = (name: string) => name.replace(/ models$/i, '').replace(/ and /i, ' & ');

// CLI membership uses family names (Gemini Neon), while logs include versions
// and effort levels. Keep distinct local variants and omit their generic alias.
export function modelNames(s: Pick<Summary,'local'|'groups'>) {
  const names = new Set(s.local?.models.map(m => m.name));
  const known = new Set(Array.from(names, baseName));
  for (const group of s.groups) {
    for (const name of group.members) {
      if (!known.has(baseName(name))) names.add(name);
    }
  }
  return [...names];
}
export function groupsForModel(groups: Group[], choice: string) {
  if (!choice) return groups;
  const matches = groups.filter(g => g.members.some(name => baseName(name) === baseName(choice)));
  if (matches.length) return matches;
  const family = choice.match(/^(gemini|claude|gpt)\b/i)?.[0].toLowerCase();
  const candidates = family ? groups.filter(g => g.name.toLowerCase().split(/\W+/).includes(family)) : [];
  return candidates.length === 1 ? candidates : [];
}

function mark(name: string) {
  const glyph = /gemini|orchestrator/i.test(name) ? 'spark' : /claude/i.test(name) ? 'rays' : 'layers';
  return el('span','mark '+glyph,icon(glyph));
}
function progress(value: number) {
  const fill = el('i','');
  fill.style.width = Math.min(100,Math.max(0,value)) + '%';
  return box('bar',fill);
}
function quotas(s: Summary, choice: string, showTime: boolean) {
  const card = box('quotas');
  for (const group of groupsForModel(s.groups,choice)) {
    const name = groupName(group.name);
    const section = box('group' + (/claude|gpt/i.test(name) ? ' alt' : ''),
      box('line heading',mark(name),text(name,'grow fit'),text(choice ? '组内共享' : '','dim')));
    const columns = box('columns');
    for (const key of ['five','week'] as const) {
      const limit = group[key];
      const left = limit?.left ?? null;
      const level = left == null ? '' : left <= s.critical ? ' empty' : left <= s.warning ? ' low' : '';
      const column = box('quota'+level,
        box('line',text(key === 'five' ? '5h 剩余' : '7day 剩余','grow'),el('strong','',percent(left))),
        progress(left ?? 0));
      if (showTime) {
        const timer = box('dim fit',limit ? countdown(limit.reset) : '暂无额度数据');
        if (limit?.reset) {
          timer.dataset.reset = limit.reset;
          timer.title = time(limit.reset,true);
        }
        column.append(timer);
      }
      columns.append(column);
    }
    section.append(columns);
    card.append(section);
  }
  if (!card.childElementCount) {
    const reason = {
      cli_missing:'未检测到 agy，请在额度监控设置中指定 CLI 路径。',
      auth_required:'请运行 agy login，或双击插件目录中的 bin/login-quota.command 登录，再点击右上角刷新。',
      unsupported_plan:'当前登录方式不支持查询官方额度。',
      error:'额度查询失败，请稍后刷新。',
      ok: s.available ? '暂时无法确定这个模型所属的额度组。' : '官方没有返回可识别的 5 小时或 7 天额度。',
    }[s.reason];
    card.append(box('heading spaced','官方剩余额度暂不可用'),box('note',reason));
  }
  return card;
}

function callsCard(calls: Call[], expanded: Set<string>) {
  const card = box('',box('line caption',el('b','grow','调用明细 · '+calls.length),text('近 7 天 · 最多 60 条','dim')));
  if (!calls.length) card.append(box('note','近期没有匹配的本地调用记录'));
  for (const c of calls) {
    const key = JSON.stringify(c);
    const item = el('details','',el('summary','line',mark(c.model),
      box('grow fit',box('fit',c.model),box('dim',time(c.time,true))),
      el('b','',tokens(c.cache+c.input+c.output)),text('tokens','dim'),icon('down')));
    const parts = box('parts');
    for (const [label,value] of [['缓存读取',c.cache],['新增输入',c.input],['模型输出',c.output],['工具调用',c.tools]] as const) {
      parts.append(box('line',text(label,'grow dim'),el('b','',tokens(value))));
    }
    item.append(parts);
    item.open = expanded.has(key);
    item.ontoggle = () => {
      if (item.open) expanded.add(key);
      else expanded.delete(key);
    };
    card.append(item);
  }
  return card;
}

function usageCard(local: NonNullable<Summary['local']>,choice: string) {
  const values = choice ? local.models.find(m => m.name === choice) : local;
  const card = box('');
  if (!values) return box('note','近 7 天没有该模型的本地调用记录。');
  const row = (a:string,b:string,c:string) => box('row',text(a),el('b','',b),el('b','',c));
  card.append(row('本地用量','近 5 小时','近 7 天'));
  for (const [label,k] of [['Token 总量','total'],['新增输入','input'],['缓存读取','cache'],['输出','output'],['模型调用','calls'],['工具调用','tools']] as const) {
    card.append(row(label,tokens(values.five?.[k] ?? 0),tokens(values.week[k])));
  }
  card.append(row('缓存命中率',percent(values.five?.hitRate ?? null),percent(values.week.hitRate)));
  if (!choice && local.models.length) {
    card.append(box('heading spaced','近 7 天模型分布'));
    for (const m of local.models) {
      card.append(box('line spaced',mark(m.name),text(m.name,'fit grow'),text(m.week.calls+' 次','dim'),el('b','',tokens(m.week.total))),
        progress(m.week.total*100/Math.max(1,local.week.total)));
    }
  }
  return card;
}

export function createPanel(refresh: () => void, embedded = false, switchMode?: () => void,
  saveTheme?: (theme: Theme) => void, resize?: (height: number) => void) {
  const root = box('monitor');
  const content = box('section');
  const nav = box('tabs');
  const footer = box('footer line dim');
  const menu = box('menu');
  const trigger = action('筛选模型', () => menu.hidden ? openMenu() : closeMenu(), 'trigger');
  const picker = box('picker',trigger,menu);
  const refreshBtn = action('刷新额度',()=>{
    refreshBtn.disabled = true;
    refresh();
  },'tool',icon('refresh'));
  refreshBtn.title = '刷新额度';
  const scheme = matchMedia('(prefers-color-scheme: dark)');
  const themeBtn = action('切换外观',()=>changeTheme(root.dataset.theme === 'dark' ? 'light' : 'dark'),'tool');
  const tabs = ['实时监控','用量统计','调用明细','控制中心'];
  const themeOptions = {system:'跟随系统',light:'浅色',dark:'深色'};
  const expanded = new Set<string>();
  let current: Summary;
  let scanned = -1;
  let tab = 0;
  let choice = '';
  let showTime = true;
  let showLocal = true;
  let theme: Theme = 'system';
  let pendingTheme: Theme | undefined;

  if (!embedded) root.append(el('style','',panelCSS));
  root.append(box('head line',picker,themeBtn,refreshBtn),nav,content,footer);
  tabs.forEach((label,i) => nav.append(action(label,()=>{
    tab = i;
    draw();
    content.scrollTop = 0;
  })));

  function applyTheme() {
    const dark = theme === 'system' ? scheme.matches : theme === 'dark';
    root.dataset.theme = dark ? 'dark' : 'light';
    themeBtn.replaceChildren(icon(dark ? 'sun' : 'moon'));
    themeBtn.title = dark ? '切换到浅色' : '切换到深色';
    themeBtn.setAttribute('aria-label',themeBtn.title);
  }
  function changeTheme(value: Theme) {
    theme = pendingTheme = value;
    applyTheme();
    saveTheme?.(value);
    if (tab === 3) draw();
  }
  applyTheme();
  // Checking on tick avoids retaining detached titlebar instances via window listeners.
  function tick() {
    if (theme === 'system' && scheme.matches !== (root.dataset.theme === 'dark')) applyTheme();
    root.querySelectorAll<HTMLElement>('[data-reset]').forEach(n=>n.textContent = countdown(n.dataset.reset!));
  }

  menu.setAttribute('role','menu');
  menu.setAttribute('aria-label','模型列表');
  trigger.setAttribute('aria-haspopup','menu');
  function closeMenu() {
    menu.hidden = true;
    trigger.setAttribute('aria-expanded','false');
  }
  closeMenu();
  function openMenu() {
    if (!current) return;
    const options = ['',...modelNames(current)].map(name=>{
      const label = name || '全部模型';
      const item = action(label,()=>{
        choice = name;
        closeMenu();
        draw();
        content.scrollTop = 0;
        trigger.focus();
      },'',mark(name),text(label,'grow fit'));
      item.setAttribute('role','menuitemradio');
      item.setAttribute('aria-checked',String(choice === name));
      item.title = label;
      if (choice === name) item.append(icon('check'));
      return item;
    });
    menu.replaceChildren(...options);
    menu.hidden = false;
    trigger.setAttribute('aria-expanded','true');
    menu.querySelector<HTMLElement>('[aria-checked=true]')?.focus();
  }
  root.addEventListener('pointerdown',e=>{
    if (!picker.contains(e.target as Node)) closeMenu();
  });
  picker.addEventListener('focusout',e=>{
    if (e.relatedTarget && !picker.contains(e.relatedTarget as Node)) closeMenu();
  });
  picker.onkeydown = e=>{
    if (!menu.hidden && e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeMenu();
      trigger.focus();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (menu.hidden) return openMenu();
      const items = Array.from(menu.querySelectorAll('button'));
      const index = items.indexOf(e.target as HTMLButtonElement);
      items[(index + items.length + (e.key === 'ArrowDown' ? 1 : -1))].focus();
    }
  };

  function settings(s: Summary) {
    const themes = box('themes');
    for (const value of ['system','light','dark'] as const) {
      const button = action(themeOptions[value],()=>changeTheme(value),theme === value ? 'active' : '');
      button.setAttribute('aria-pressed',String(theme === value));
      themes.append(button);
    }
    const card = box('',box('heading caption','面板外观'),themes);
    const toggle = (name:string,checked:boolean,set:(b:boolean)=>void) => {
      const input = el('input',''); input.type = 'checkbox'; input.checked = checked;
      input.onchange = () => set(input.checked);
      card.append(el('label','',name,input));
    };
    toggle('显示重置倒计时',showTime,v=>showTime=v);
    toggle('显示近 5 小时本地用量',showLocal,v=>showLocal=v);
    card.append(box('note','胶囊显示各组最低剩余额度。选择模型仅筛选面板，组内共享官方额度。本地用量来自对话日志。'),
      box('note',`低额度预警 ≤ ${s.warning}%　紧急预警 ≤ ${s.critical}%`));
    if (switchMode) card.append(action('切换到标题栏内嵌模式…',switchMode,'link'));
    return card;
  }

  function draw() {
    const s = current;
    const local = s.local;
    const scroll = content.scrollTop;
    const groupCount = tab === 0 ? groupsForModel(s.groups,choice).length : 0;
    const liveHeight = 380 - (groupCount < 2 ? 98 : 0) - (!showLocal || !local ? 58 : 0)
      - (!showTime ? 15*Math.min(2,groupCount) : 0);
    resize?.(tab === 0 ? Math.max(224,liveHeight) : 380);
    const label = choice || '全部模型';
    trigger.replaceChildren(mark(choice),text(label,'fit'),icon('down'));
    trigger.setAttribute('aria-label','筛选模型，当前为'+label);
    trigger.title = label;
    Array.from(nav.children).forEach((button,i)=>{
      button.classList.toggle('active',tab === i);
      button.setAttribute('aria-pressed',String(tab === i));
    });
    content.replaceChildren();
    if (tab === 0) {
      content.append(quotas(s,choice,showTime));
      if (showLocal && local) {
        const five = choice ? local.models.find(m=>m.name === choice)?.five : local.five;
        const stat = (name:string,value:string) => box('',text(name,'dim'),el('b','',value));
        content.append(box('stats',stat('5h 调用',tokens(five?.calls ?? 0)),
          stat('5h Tokens',tokens(five?.total ?? 0)),stat('缓存命中',percent(five?.calls ? five.hitRate : null))));
      }
    } else if (tab === 3) {
      content.append(settings(s));
    } else if (!local) {
      content.append(box('note','无法读取本地日志，请检查仪表盘的日志目录设置。'));
    } else if (tab === 1) {
      content.append(usageCard(local,choice));
    } else {
      content.append(callsCard(local.calls.filter(c=>!choice || c.model === choice),expanded));
    }
    content.scrollTop = scroll;
    const status = s.available ? '已同步' : s.reason === 'auth_required' ? '待登录' : '未同步';
    footer.replaceChildren(text('','dot'+(s.available ? '' : ' warn')),text(status+' · '+time(scanned),'grow fit'),
      text(s.plan || (s.refreshSeconds ? '每 '+s.refreshSeconds+' 秒刷新' : '手动刷新'),'fit'));
  }
  return { root, tick, closeMenu, update(summary: Summary, timestamp: number) {
    if (scanned === timestamp) { tick(); return; }
    scanned = timestamp;
    current = summary;
    if (pendingTheme === summary.theme) pendingTheme = undefined;
    theme = pendingTheme ?? summary.theme ?? 'system';
    applyTheme();
    refreshBtn.disabled = false;
    if (choice && !modelNames(summary).includes(choice) && (summary.available && summary.local)) choice = '';
    draw();
  } };
}
