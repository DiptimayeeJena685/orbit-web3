'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity, Bell, Check, CheckCircle2, ChevronDown, Code2, Coins, Copy,
  Download, ExternalLink, Eye, EyeOff, FileCode2, FlaskConical, Globe2,
  HelpCircle, Layers3, LayoutDashboard, Menu, Plus, QrCode, RefreshCw,
  Search, Send, Settings2, ShieldCheck, Sparkles, Wallet, X,
} from 'lucide-react';
import { isAddress, parseEther } from 'viem';
import QRCode from 'qrcode';
import { useWallet } from '@/hooks/use-wallet';
import { DEFAULT_TOKEN_DRAFT, generateTokenSource, validateTokenDraft } from '@/lib/token-studio';
import type { TokenDraft } from '@/lib/token-studio';
import OrbitScene from '@/components/orbit-scene';

type Page = 'overview' | 'assets' | 'activity' | 'studio';
type Dialog = 'connect' | 'send' | 'receive' | 'import' | 'help' | 'settings' | 'notifications' | null;
type Token = { address: string; name: string; symbol: string; decimals: number; balance: string; rawBalance: string; chainId: number };
type Transfer = { hash: string; amount: string; recipient: string; time: string; account: string; chainId: number };
type Toast = { text: string; kind?: 'success' | 'error' };
const SEPOLIA = 11155111;
const sceneThemes = [
  { name: 'Lunar lavender', color: '#bba2ff' },
  { name: 'Arctic blue', color: '#80cfff' },
  { name: 'Solar gold', color: '#f0c689' },
];
const navigation = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'assets', label: 'My assets', icon: Layers3 },
  { id: 'activity', label: 'Activity', icon: Activity },
  { id: 'studio', label: 'Token Studio', icon: Sparkles },
] as const;
const demoAssets = [
  { name: 'Ethereum', symbol: 'ETH', balance: '4.2500', price: 3214.58, change: 2.84, total: 13661.97, network: 'Ethereum', hue: 'eth' },
  { name: 'USD Coin', symbol: 'USDC', balance: '7,850.00', price: 1, change: 0.01, total: 7850, network: 'Ethereum', hue: 'usdc' },
  { name: 'Chainlink', symbol: 'LINK', balance: '240.00', price: 13.2012, change: -0.62, total: 3168.28, network: 'Ethereum', hue: 'link' },
];
const usd = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(n);
const short = (s: string) => s.length > 18 ? s.slice(0, 6) + '…' + s.slice(-4) : s;
const chainName = (id: number | null) => id === 1 ? 'Ethereum Mainnet' : id === SEPOLIA ? 'Ethereum Sepolia' : id ? 'Network ' + id : 'Ethereum Sepolia';
const nativeSymbol = (id: number | null) => [1, SEPOLIA, 10, 42161, 8453].includes(id || 0) ? 'ETH' : id === 137 ? 'POL' : id === 56 ? 'BNB' : 'Native';
const compactBalance = (value: string | null) => {
  if (value === null) return '—';
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  if (num > 0 && num < 0.00001) return '< 0.00001';
  return num.toLocaleString('en-US', { maximumFractionDigits: 5 });
};

function OrbitLogo({ small = false }: { small?: boolean }) {
  return <div className={'orbit-logo' + (small ? ' small' : '')}>
    <svg viewBox="0 0 44 44" fill="none" aria-hidden="true"><circle cx="22" cy="22" r="10" stroke="currentColor" strokeWidth="3.3" /><ellipse cx="22" cy="22" rx="20" ry="7" transform="rotate(-38 22 22)" stroke="currentColor" strokeWidth="2.8" /><circle cx="35" cy="10" r="3" fill="currentColor" /></svg>
    {!small && <span>orbit<span className="brand-period">.</span></span>}
  </div>;
}

function TokenIcon({ symbol, size = '' }: { symbol: string; size?: string }) {
  return <span className={'token-icon ' + symbol.toLowerCase() + ' ' + size} aria-hidden="true">
    {symbol === 'ETH' ? <svg viewBox="0 0 28 36" fill="none"><path d="M14 1 2 19 14 25 26 19 14 1Z" fill="#c9c7ec" /><path d="M14 1v24l12-6L14 1Z" fill="#8b88b9" /><path d="m2 22 12 13 12-13-12 7L2 22Z" fill="#b2afd7" /><path d="M14 29v6l12-13-12 7Z" fill="#8b88b9" /></svg>
      : symbol === 'USDC' ? <span className="usdc-symbol">$</span>
      : symbol === 'LINK' ? <svg viewBox="0 0 32 32" fill="none"><path d="m16 4 10.5 6v12L16 28 5.5 22V10L16 4Z" stroke="white" strokeWidth="4" /></svg>
      : <Coins size={21} />}
  </span>;
}

function PortfolioChart({ period, hidden }: { period: string; hidden: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  const base = [33, 36, 35, 43, 39, 40, 46, 43, 48, 46, 48, 44, 49, 51, 48, 53, 50, 58, 55, 57, 55, 62, 61, 58, 63, 67, 62, 65, 62, 69, 71, 66, 71, 68, 72, 75, 70, 74, 79, 76, 81, 77, 81, 82, 78, 85, 81, 87, 84, 88];
  const values = base.map((v, i) => period === '1D' ? v - Math.sin(i * 0.7) * 8 : period === '1W' ? v + Math.cos(i * 0.9) * 4 : period === '1Y' ? v * 0.85 + Math.sin(i * 0.45) * 10 : v);
  const points = values.map((v, i) => [i * (690 / (values.length - 1)) + 10, 184 - v * 1.45]);
  const path = 'M' + points.map(p => p.join(',')).join(' L');
  return <div className="chart-wrap" onMouseLeave={() => setHover(null)}>
    <div className="chart-labels"><span>$25,000</span><span>$23,500</span><span>$22,000</span></div>
    <svg className="portfolio-chart" viewBox="0 0 760 205" preserveAspectRatio="none" role="img" aria-label="Illustrative portfolio history, sample data">
      <defs><linearGradient id="chart-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#ad90ff" stopOpacity=".21" /><stop offset="95%" stopColor="#ad90ff" stopOpacity="0" /></linearGradient><linearGradient id="chart-stroke"><stop stopColor="#8f75d0" /><stop offset="100%" stopColor="#cbb5ff" /></linearGradient></defs>
      {[47, 108, 170].map(y => <line key={y} x1="8" x2="708" y1={y} y2={y} stroke="#ffffff" strokeOpacity=".045" strokeDasharray="3 5" />)}
      <path d={path + ' L700,195 L10,195 Z'} fill="url(#chart-fill)" />
      <path d={path} fill="none" stroke="url(#chart-stroke)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={points[49][0]} cy={points[49][1]} r="4" fill="#d8c8ff" stroke="#574373" strokeWidth="5" />
      {hover !== null && <><line x1={points[hover][0]} x2={points[hover][0]} y1="20" y2="190" stroke="#aa92df" strokeDasharray="3 4" /><circle cx={points[hover][0]} cy={points[hover][1]} r="4" fill="#f4efff" /></>}
      <rect x="0" y="0" width="710" height="200" fill="transparent" onMouseMove={e => { const rect = e.currentTarget.getBoundingClientRect(); setHover(Math.max(0, Math.min(49, Math.round((e.clientX - rect.left) / rect.width * 49)))); }} />
    </svg>
    {hover !== null && <div className="chart-tooltip" style={{ left: Math.min(75, 7 + hover / 49 * 80) + '%' }}>{hidden ? '•••••' : usd(22000 + values[hover] * 30.4574)}<small>Sample portfolio</small></div>}
    <div className="chart-dates"><span>{period === '1D' ? '00:00' : period === '1Y' ? 'Jan' : 'Nov 15'}</span><span>{period === '1D' ? '06:00' : period === '1Y' ? 'Apr' : 'Nov 22'}</span><span>{period === '1D' ? '12:00' : period === '1Y' ? 'Jul' : 'Nov 29'}</span><span>{period === '1D' ? '18:00' : period === '1Y' ? 'Oct' : 'Dec 06'}</span><span>{period === '1D' ? '23:59' : period === '1Y' ? 'Dec' : 'Dec 14'}</span></div>
  </div>;
}

function Modal({ title, subtitle, children, onClose, wide = false }: { title: string; subtitle?: string; children: React.ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusable = () => ref.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input, select, textarea, [tabindex="0"]');
    focusable()?.[0]?.focus();
    const handle = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'Tab') {
        const els = focusable(); if (!els?.length) return;
        const first = els[0], last = els[els.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', handle);
    return () => { document.body.style.overflow = before; document.removeEventListener('keydown', handle); previous?.focus(); };
  }, [onClose]);
  return <div className="modal-backdrop" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className={'modal' + (wide ? ' modal-wide' : '')} role="dialog" aria-modal="true" aria-labelledby="modal-title" ref={ref}>
      <button className="icon-btn modal-close" onClick={onClose} aria-label="Close dialog"><X size={20} /></button>
      <div className="modal-heading"><h2 id="modal-title">{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
      {children}
    </div>
  </div>;
}

export default function OrbitApp() {
  const wallet = useWallet();
  const connected = wallet.status === 'connected' && !!wallet.address;
  const [page, setPage] = useState<Page>('overview');
  const [sceneTheme, setSceneTheme] = useState(0);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [period, setPeriod] = useState('1M');
  const [hidden, setHidden] = useState(false);
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<Toast | null>(null);
  const [tokens, setTokens] = useState<Token[]>([]);
  const [tokenAddress, setTokenAddress] = useState('');
  const [tokenLoading, setTokenLoading] = useState(false);
  const [tokenError, setTokenError] = useState('');
  const [recipient, setRecipient] = useState('');
  const [sendAmount, setSendAmount] = useState('');
  const [sendStage, setSendStage] = useState<'edit' | 'review' | 'pending' | 'sent'>('edit');
  const [sendError, setSendError] = useState('');
  const [sentHash, setSentHash] = useState('');
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [qr, setQr] = useState('');
  const [activityFilter, setActivityFilter] = useState('All activity');
  const [draft, setDraft] = useState<TokenDraft>({ ...DEFAULT_TOKEN_DRAFT });
  const [studioTab, setStudioTab] = useState<'configure' | 'code'>('configure');
  const [copyState, setCopyState] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [showDetails, setShowDetails] = useState<string | null>(null);
  const sendGuard = useRef(false);
  const tokenLookupRef = useRef(0);
  const contextRef = useRef('');
  const dialogRef = useRef<Dialog>(null);
  dialogRef.current = dialog;
  contextRef.current = (wallet.address || '') + ':' + wallet.chainId;

  const go = (next: Page) => { setPage(next); setMobileNav(false); window.history.replaceState(null, '', '#' + next); };
  const closeModal = useCallback(() => { if (!sendGuard.current) { tokenLookupRef.current += 1; setTokenLoading(false); setDialog(null); } }, []);
  const notify = useCallback((text: string, kind: 'success' | 'error' = 'success') => setToast({ text, kind }), []);

  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (navigation.some(n => n.id === hash)) setPage(hash as Page);
    try {
      setHidden(localStorage.getItem('orbit-hide-balances') === 'true');
      const stored = JSON.parse(localStorage.getItem('orbit-local-transfers') || '[]');
      if (Array.isArray(stored)) setTransfers(stored.filter(t => typeof t.hash === 'string' && /^0x[0-9a-f]{64}$/i.test(t.hash) && typeof t.amount === 'string' && typeof t.account === 'string' && t.chainId === SEPOLIA && typeof t.time === 'string' && typeof t.recipient === 'string').slice(0, 100));
    } catch { /* Empty history remains usable when storage is unavailable. */ }
  }, []);
  useEffect(() => { if (toast) { const id = window.setTimeout(() => setToast(null), 4200); return () => window.clearTimeout(id); } }, [toast]);
  useEffect(() => {
    let current = true;
    tokenLookupRef.current += 1;
    setTokenLoading(false);
    setTokens([]); setTokenError(''); setShowDetails(null); setQr('');
    setSendStage('edit'); setSendError('');
    if (wallet.address) QRCode.toDataURL(wallet.address, { margin: 2, width: 240, color: { dark: '#15131e', light: '#ffffff' } }).then(value => { if (current) setQr(value); }).catch(() => {});
    return () => { current = false; };
  }, [wallet.address, wallet.chainId]);
  useEffect(() => { if (connected && dialog === 'connect') { setDialog(null); notify('Wallet connected. Your balances are ready.'); } }, [connected, dialog, notify]);

  const copy = async (value: string, key = 'copied') => {
    try { await navigator.clipboard.writeText(value); setCopyState(key); notify('Copied to clipboard'); setTimeout(() => setCopyState(''), 2000); }
    catch { notify('Clipboard unavailable. You can select and copy the text.', 'error'); }
  };
  const download = (content: string, name: string, mime = 'text/plain') => {
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const showConnect = () => { setDialog('connect'); setMobileNav(false); };
  const requireWallet = (next: Dialog) => {
    if (!connected) { showConnect(); return; }
    setSendStage('edit'); setSendError(''); setTokenError(''); setDialog(next);
  };
  const refresh = async () => {
    if (!connected) { notify('Sample data is fixed. Connect your wallet to load live balances.'); return; }
    const context = contextRef.current;
    setRefreshing(true);
    try {
      await wallet.refresh();
      const results = await Promise.allSettled(tokens.map(token => wallet.lookupToken(token.address)));
      if (context !== contextRef.current) return;
      const updated = new Map(tokens.map((token, i) => {
        const result = results[i];
        return [token.address.toLowerCase(), result.status === 'fulfilled' ? result.value : { ...token, balance: '—', rawBalance: '' }];
      }));
      setTokens(previous => previous.map(token => updated.get(token.address.toLowerCase()) || token));
      if (results.some(result => result.status === 'rejected')) notify('Some token balances could not be refreshed.', 'error');
    } finally { setRefreshing(false); }
  };
  const importToken = async (e: React.FormEvent) => {
    e.preventDefault(); setTokenError('');
    if (!isAddress(tokenAddress.trim())) { setTokenError('Enter a valid 42-character token contract address.'); return; }
    const context = contextRef.current;
    const operation = ++tokenLookupRef.current;
    setTokenLoading(true);
    try {
      const token = await wallet.lookupToken(tokenAddress.trim());
      if (operation !== tokenLookupRef.current) return;
      if (contextRef.current !== context) throw new Error('Your wallet or network changed. Please try again.');
      setTokens(old => [...old.filter(t => t.address.toLowerCase() !== token.address.toLowerCase()), token]);
      if (dialogRef.current === 'import') { setDialog(null); setTokenAddress(''); go('assets'); }
      notify(token.symbol.slice(0, 15) + ' added to your asset list.');
    } catch (e) { if (operation === tokenLookupRef.current) setTokenError(e instanceof Error ? e.message : 'Unable to read this token.'); }
    finally { if (operation === tokenLookupRef.current) setTokenLoading(false); }
  };
  const reviewSend = (e: React.FormEvent) => {
    e.preventDefault(); setSendError('');
    if (!isAddress(recipient.trim())) { setSendError('Enter a valid Ethereum recipient address.'); return; }
    try {
      if (!/^(?:0|[1-9]\d*)(?:\.\d{1,18})?$/.test(sendAmount)) throw new Error();
      const amount = parseEther(sendAmount);
      if (amount <= 0n) throw new Error();
      if (wallet.balance !== null && amount >= parseEther(wallet.balance)) { setSendError('Leave some Sepolia ETH in your wallet for the network fee.'); return; }
    } catch { setSendError('Enter a positive ETH amount with up to 18 decimal places.'); return; }
    if (wallet.chainId !== SEPOLIA) { setSendError('Switch to Ethereum Sepolia before sending.'); return; }
    setSendStage('review');
  };
  const confirmSend = async () => {
    if (sendGuard.current) return;
    sendGuard.current = true; setSendError(''); setSendStage('pending');
    const account = wallet.address || '';
    const requestContext = contextRef.current;
    try {
      const hash = await wallet.sendSepolia(recipient.trim(), sendAmount);
      const entry = { hash, amount: sendAmount, recipient: recipient.trim(), account, time: new Date().toISOString(), chainId: SEPOLIA };
      const next = [entry, ...transfers].slice(0, 100);
      setTransfers(next);
      if (requestContext === contextRef.current) { setSentHash(hash); setSendStage('sent'); }
      else notify('Transaction submitted for ' + short(account) + '. Check that account’s activity.');
      try { localStorage.setItem('orbit-local-transfers', JSON.stringify(next)); } catch { notify('Submitted. Local history could not be saved.', 'error'); }
    } catch (e) {
      if (requestContext === contextRef.current) { setSendError(e instanceof Error ? e.message : 'Transaction was not submitted.'); setSendStage('review'); }
    }
    finally { sendGuard.current = false; }
  };
  const draftErrors = validateTokenDraft(draft);
  const validDraft = Object.keys(draftErrors).length === 0;
  const source = validDraft ? generateTokenSource(draft) : '// Complete the token details to preview your contract.';
  const localActivity = transfers.filter(t => t.account.toLowerCase() === wallet.address?.toLowerCase() && t.chainId === wallet.chainId);
  const visibleDemoAssets = demoAssets.filter(a => (a.name + a.symbol).toLowerCase().includes(search.toLowerCase()));
  const liveAssets = [{ name: nativeSymbol(wallet.chainId) === 'ETH' ? 'Ethereum' : 'Native currency', symbol: nativeSymbol(wallet.chainId), balance: wallet.balance, address: null as string | null }, ...tokens.map(t => ({ name: t.name, symbol: t.symbol, balance: t.balance, address: t.address }))].filter(a => (a.name + a.symbol).toLowerCase().includes(search.toLowerCase()));

  function assetTable(expanded = false) {
    return <section className={'panel assets-panel' + (expanded ? ' expanded' : '')}>
      <div className="panel-head"><div><h2>{expanded ? 'Your assets' : 'My assets'} <span className="count-pill">{connected ? 1 + tokens.length : 3}</span></h2>{expanded && <p>{connected ? 'Balances read from your connected wallet.' : 'Explore a sample portfolio, then connect your wallet.'}</p>}</div>
        <button className="text-button" onClick={() => expanded ? requireWallet('import') : go('assets')}>{expanded ? <><Plus size={15} /> Add token</> : 'View all assets'}</button>
      </div>
      {expanded && <div className="asset-toolbar"><div className="search-field"><Search size={17} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search your assets" aria-label="Search your assets" />{search && <button className="icon-btn" onClick={() => setSearch('')} aria-label="Clear search"><X size={14} /></button>}</div><button className="secondary-button small-button" onClick={() => {
        const rows = connected ? liveAssets.map(a => [a.name, a.symbol, a.balance || 'Unavailable', chainName(wallet.chainId)]) : visibleDemoAssets.map(a => [a.name, a.symbol, a.balance, 'Demo data']);
        const safe = (value: string) => '"' + (/^[=+\-@]/.test(value) ? "'" : '') + value.replaceAll('"', '""') + '"';
        download(['Asset,Symbol,Balance,Network', ...rows.map(r => r.map(safe).join(','))].join('\n'), connected ? 'orbit-assets.csv' : 'orbit-demo-assets.csv', 'text/csv'); notify('Asset list exported.');
      }}><Download size={15} /> Export</button></div>}
      <div className="table-scroll"><table className="asset-table"><thead><tr><th>Asset</th>{!connected && <th className="price-column">Price <span className="table-demo">DEMO</span></th>}<th>Balance</th><th>{connected ? 'Network' : 'Value'}</th><th className="table-action"><span className="sr-only">Details</span></th></tr></thead>
      <tbody>{!connected ? visibleDemoAssets.map(a => <tr key={a.symbol}><td><div className="asset-name"><TokenIcon symbol={a.symbol} /><div><strong>{a.name}</strong><span>{a.symbol}</span></div></div></td><td className="price-column"><strong>{hidden ? '••••' : usd(a.price)}</strong><span className={a.change >= 0 ? 'positive' : 'negative'}>{a.change >= 0 ? '+' : ''}{a.change.toFixed(2)}%</span></td><td><strong>{hidden ? '••••' : a.balance}</strong><span>{a.symbol}</span></td><td><strong>{hidden ? '••••' : usd(a.total)}</strong><span className="allocation-bar"><i style={{ width: Math.round(a.total / 24680.25 * 100) + '%' }} /></span></td><td><button className="icon-btn subtle-icon" aria-label={'About ' + a.name} onClick={() => { setShowDetails(showDetails === a.symbol ? null : a.symbol); }}>{showDetails === a.symbol ? <X size={15} /> : <Plus size={15} />}</button></td></tr>)
      : liveAssets.map(a => <tr key={a.address || 'native'}><td><div className="asset-name"><TokenIcon symbol={a.symbol} /><div><strong title={a.name}>{a.name.slice(0, 30)}</strong><span title={a.symbol}>{a.symbol.slice(0, 12)}</span></div></div></td><td><strong>{hidden ? '••••' : compactBalance(a.balance)}</strong><span>{a.symbol.slice(0, 12)}</span></td><td><span className="network-mini">{chainName(wallet.chainId)}</span></td><td><button className="icon-btn" aria-label={'Copy ' + (a.address ? 'contract address' : 'wallet address')} onClick={() => copy(a.address || wallet.address || '')}><Copy size={15} /></button></td></tr>)}</tbody></table></div>
      {showDetails && !connected && <div className="asset-detail"><TokenIcon symbol={showDetails} /><div><strong>{demoAssets.find(a => a.symbol === showDetails)?.name}</strong><p>This is a sample holding. Connect MetaMask to view the balances you own.</p></div><button className="text-button" onClick={showConnect}>Connect wallet</button></div>}
      {((!connected && visibleDemoAssets.length === 0) || (connected && liveAssets.length === 0)) && <div className="inline-empty"><Search size={22} /><p>No assets match “{search}”.</p><button className="text-button" onClick={() => setSearch('')}>Clear search</button></div>}
      <div className="table-foot"><ShieldCheck size={14} /><span>{connected ? 'Wallet balances · Refresh to update' : 'Illustrative assets and prices. Your wallet is not connected.'}</span></div>
    </section>;
  }

  return <div className="app-shell">
    <a className="skip-link" href="#main">Skip to content</a>
    {mobileNav && <div className="nav-overlay" onClick={() => setMobileNav(false)} />}
    <aside className={'sidebar' + (mobileNav ? ' is-open' : '')}>
      <a href="#overview" className="brand-link" onClick={e => { e.preventDefault(); go('overview'); }} aria-label="Orbit overview"><OrbitLogo /></a>
      <div className="workspace-select"><span className="workspace-symbol"><Globe2 size={17} /></span><div><strong>My workspace</strong><span>Make it yours</span></div><Settings2 size={14} className="workspace-settings" onClick={() => setDialog('settings')} role="button" tabIndex={0} aria-label="Workspace settings" onKeyDown={e => { if (e.key === 'Enter') setDialog('settings'); }} /></div>
      <span className="nav-label">WORKSPACE</span>
      <nav aria-label="Main navigation">{navigation.map(n => <button key={n.id} className={'nav-item' + (page === n.id ? ' active' : '')} onClick={() => go(n.id)} aria-current={page === n.id ? 'page' : undefined}><n.icon size={19} strokeWidth={1.7} /><span>{n.label}</span>{n.id === 'studio' && <span className="new-tag">NEW</span>}</button>)}</nav>
      <div className="sidebar-bottom">
        <div className="studio-promo"><div className="promo-orbits"><span /><span /><span /><Sparkles size={18} /></div><strong>A little idea.<br />An onchain beginning.</strong><p>Create your own ERC-20 token.</p><button onClick={() => go('studio')}>Open Token Studio <Plus size={15} /></button></div>
        <button className="nav-item support-item" onClick={() => setDialog('help')}><HelpCircle size={18} /><span>Help & resources</span></button>
        <button className="profile-button" onClick={() => setDialog('settings')}><span className="profile-avatar">O</span><span><strong>Your workspace</strong><small>Personal account</small></span><Settings2 size={17} /></button>
      </div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <div className="breadcrumb"><button className="icon-btn mobile-menu" onClick={() => setMobileNav(true)} aria-label="Open navigation"><Menu size={22} /></button><span className="breadcrumb-root">Workspace</span><span className="breadcrumb-slash">/</span><strong>{navigation.find(n => n.id === page)?.label}</strong></div>
        <div className="topbar-actions"><div className="top-search"><Search size={16} /><input aria-label="Search assets" placeholder="Search assets" value={search} onChange={e => { setSearch(e.target.value); setPage('assets'); }} /><span>⌕</span></div><button className="icon-btn notification-button" onClick={() => setDialog('notifications')} aria-label="Notifications"><Bell size={19} /><i /></button><span className="topbar-divider" /><button className="top-avatar" aria-label="Workspace preferences" onClick={() => setDialog('settings')}>O</button></div>
      </header>
      <main id="main" className="main-content">
        <div className="page-heading">
          <div><div className="eyebrow">{page === 'studio' ? 'FROM IDEA TO ONCHAIN' : 'YOUR WALLET. A NEW DIMENSION.'}</div><h1>{page === 'overview' ? 'Your Web3, in a new dimension.' : page === 'assets' ? 'A home for every asset.' : page === 'activity' ? 'Every move, in view.' : 'Make something yours.'}</h1><p>{page === 'overview' ? 'Your assets, your possibilities. Always in your orbit.' : page === 'assets' ? 'See what you hold. Keep what matters close.' : page === 'activity' ? 'A clear view of the transactions you make here.' : 'Turn your idea into a fixed-supply ERC-20 token contract.'}</p></div>
          <div className="heading-actions"><button className="network-button" onClick={() => { if (connected && wallet.chainId !== SEPOLIA) wallet.switchToSepolia(); else setDialog('settings'); }}><span className="network-dot" />{connected ? chainName(wallet.chainId).replace('Ethereum ', '') : 'Sepolia testnet'}<ChevronDown size={13} /></button><button className={'primary-button connect-button' + (connected ? ' connected-button' : '')} onClick={() => connected ? setDialog('settings') : showConnect()}><Wallet size={17} />{connected ? short(wallet.address || '') : 'Connect wallet'}</button></div>
        </div>
        {!connected && <div className="demo-banner"><span className="demo-badge"><FlaskConical size={13} /> Demo workspace</span><p>You’re looking at a sample wallet. Connect yours to make it personal.</p><button onClick={showConnect}>Connect MetaMask <Wallet size={14} /></button></div>}
        {connected && wallet.error && <div className="error-banner" role="alert">{wallet.error}<button className="text-button" onClick={refresh}>Try again</button></div>}

        {page === 'overview' && <>
          <div className="dashboard-grid">
            <section className="panel portfolio-panel">
              <div className="portfolio-top"><div className="section-label">Total {connected ? 'wallet balance' : 'portfolio value'}<button className="icon-btn visibility-btn" aria-label={hidden ? 'Show balances' : 'Hide balances'} onClick={() => { setHidden(!hidden); try { localStorage.setItem('orbit-hide-balances', String(!hidden)); } catch {} }}>{hidden ? <EyeOff size={15} /> : <Eye size={15} />}</button></div><span className={'quiet-badge' + (connected ? ' live-badge' : '')}>{connected ? 'Wallet data' : 'Sample portfolio'}</span></div>
              <div className="balance-row"><div><div className="main-balance">{hidden ? '••••••' : connected ? compactBalance(wallet.balance) : '$24,680'}{!connected && !hidden && <span>.25</span>}{connected && <span className="balance-symbol"> {nativeSymbol(wallet.chainId)}</span>}</div><div className="balance-caption">{connected ? <><ShieldCheck size={14} /><span>{chainName(wallet.chainId)}</span></> : <><span className="gain-pill">+8.24%</span><span>+$1,878.43 this month <span className="caption-demo">· demo</span></span></>}</div></div><div className="mini-orbit-symbol"><TokenIcon symbol="ETH" /></div></div>
              {!connected ? <><div className="chart-controls"><span>Portfolio performance</span><div className="period-control" role="group" aria-label="Chart period">{['1D', '1W', '1M', '1Y'].map(p => <button key={p} className={period === p ? 'selected' : ''} onClick={() => setPeriod(p)} aria-pressed={period === p}>{p}</button>)}</div></div><PortfolioChart period={period} hidden={hidden} /></> : <div className="connected-balance-content"><div className="wallet-address-line"><span>Your wallet address</span><button onClick={() => copy(wallet.address || '')}>{short(wallet.address || '')}<Copy size={14} /></button></div><div className="live-balance-note"><Activity size={19} /><div><strong>Your wallet, directly connected.</strong><p>Your balance is read from MetaMask. Historical price data is not connected.</p></div></div><button className="secondary-button small-button" onClick={refresh} disabled={refreshing}><RefreshCw size={15} className={refreshing ? 'spin' : ''} />{refreshing ? 'Refreshing…' : 'Refresh balance'}</button></div>}
              <div className="portfolio-actions"><button onClick={() => requireWallet('send')}><Send size={16} /><span>Send</span></button><button onClick={() => requireWallet('receive')}><QrCode size={17} /><span>Receive</span></button><button onClick={() => requireWallet('import')}><Plus size={17} /><span>Add token</span></button><button onClick={refresh} aria-label="Refresh wallet balances"><RefreshCw size={16} className={refreshing ? 'spin' : ''} /><span>Refresh</span></button></div>
            </section>
            <section className="spatial-welcome">
              <div className="spatial-heading"><span><Sparkles size={15} /> YOUR 3D WALLET</span><div className="scene-themes" role="group" aria-label="3D scene color">{sceneThemes.map((theme, index) => <button key={theme.name} className={sceneTheme === index ? 'selected' : ''} onClick={() => setSceneTheme(index)} aria-label={theme.name} title={theme.name} aria-pressed={sceneTheme === index} style={{ '--swatch': theme.color } as React.CSSProperties}><span /></button>)}</div></div>
              <OrbitScene className="dashboard-scene" symbol="ETH" accent={sceneThemes[sceneTheme].color} />
              <div className="spatial-copy"><div><h2>A world of possibility.<br /><span>Right in your orbit.</span></h2><p>Explore your assets. Make your next move.</p></div><button className="primary-button spatial-connect" onClick={connected ? () => go('studio') : showConnect}><Wallet size={17} />{connected ? 'Token Studio' : 'Connect MetaMask'}</button></div>
              <div className="spatial-footer"><span><ShieldCheck size={13} />Your keys stay in MetaMask.</span><span>Drag to explore</span></div>
            </section>
          </div>
          <div className="stats-row"><div className="stat-card"><span className="stat-icon lavender"><Layers3 size={19} /></span><div><span>Assets in your orbit</span><strong>{connected ? 1 + tokens.length : '3'}<small>{connected ? ' tracked assets' : ' sample assets'}</small></strong></div><span className="stat-decoration">✦</span></div><div className="stat-card"><span className="stat-icon teal"><Globe2 size={19} /></span><div><span>Your network</span><strong>{connected ? chainName(wallet.chainId).replace('Ethereum ', '') : 'Sepolia'}<small>{!connected || wallet.chainId === SEPOLIA ? ' testnet' : ''}</small></strong></div><span className="tiny-network-pill">EVM</span></div><div className="stat-card"><span className="stat-icon peach"><ShieldCheck size={20} /></span><div><span>Wallet connection</span><strong>{connected ? 'Connected' : 'Self-custody'}<small>{connected ? ' MetaMask' : ' by design'}</small></strong></div><Wallet size={18} className="stat-end-icon" /></div></div>
          <div className="lower-grid">{assetTable()}<section className="panel allocation-panel"><div className="panel-head"><h2>{connected ? 'Your next move' : 'Asset allocation'}</h2><span className="quiet-badge">{connected ? 'SEPOLIA' : 'DEMO'}</span></div>{!connected ? <><div className="donut-chart"><svg viewBox="0 0 180 180" role="img" aria-label="Demo allocation: Ethereum 55%, USD Coin 32%, Chainlink 13%"><circle cx="90" cy="90" r="65" fill="none" stroke="#292531" strokeWidth="17" /><g transform="rotate(-90 90 90)"><circle cx="90" cy="90" r="65" fill="none" stroke="#b59be8" strokeWidth="17" strokeDasharray="218 409" strokeLinecap="round" /><circle cx="90" cy="90" r="65" fill="none" stroke="#7298a1" strokeWidth="17" strokeDasharray="121 409" strokeDashoffset="-231" strokeLinecap="round" /><circle cx="90" cy="90" r="65" fill="none" stroke="#7466a1" strokeWidth="17" strokeDasharray="39 409" strokeDashoffset="-365" strokeLinecap="round" /></g></svg><div><span>3</span><small>assets</small></div></div><div className="allocation-legend">{[['Ethereum', '55.4%', 'lavender'], ['USD Coin', '31.8%', 'teal'], ['Chainlink', '12.8%', 'purple']].map(a => <div key={a[0]}><span><i className={a[2]} />{a[0]}</span><strong>{a[1]}</strong></div>)}</div></> : <div className="next-moves"><button onClick={() => requireWallet('receive')}><QrCode size={20} /><span><strong>Receive crypto</strong><small>Share your wallet address</small></span></button><button onClick={() => requireWallet('import')}><Plus size={20} /><span><strong>Find a token</strong><small>Look up an ERC-20 contract</small></span></button><button onClick={() => go('studio')}><Code2 size={20} /><span><strong>Create a token</strong><small>Start with your own contract</small></span></button></div>}</section></div>
          <div className="bottom-note"><span><span className="status-dot" />{connected ? 'Connected to MetaMask' : 'Ready when you are'}</span><span>Made for the open internet.</span><button onClick={() => setDialog('help')}>A little help? <HelpCircle size={13} /></button></div>
        </>}
        {page === 'assets' && <><div className="summary-strip"><div><span>{connected ? 'Native balance' : 'Sample portfolio value'}</span><strong>{hidden ? '••••••' : connected ? compactBalance(wallet.balance) + ' ' + nativeSymbol(wallet.chainId) : '$24,680.25'}</strong></div><div><span>Tracked assets</span><strong>{connected ? 1 + tokens.length : 3}</strong></div><div><span>Connection</span><strong className="smaller-value">{connected ? 'MetaMask' : 'Demo workspace'}</strong></div></div>{assetTable(true)}<div className="info-inline"><ShieldCheck size={17} /><p>Adding a token reads its contract and balance. It does not give the token access to your wallet.</p></div></>}
        {page === 'activity' && <section className="panel activity-panel"><div className="panel-head"><div><h2>Transaction activity</h2><p>{connected ? 'Transactions submitted from this browser and account.' : 'Sample activity to help you explore the workspace.'}</p></div><button className="secondary-button small-button" onClick={refresh}><RefreshCw size={15} />Refresh</button></div><div className="activity-filters">{['All activity', 'Sent', 'Received'].map(f => <button key={f} className={activityFilter === f ? 'active' : ''} onClick={() => setActivityFilter(f)}>{f}</button>)}</div>
          {!connected ? <div className="activity-list">{[{ type: 'Received', asset: 'ETH', value: '+0.5000', date: 'Dec 14, 10:42 AM', from: 'Sample transfer' }, { type: 'Sent', asset: 'USDC', value: '−125.00', date: 'Dec 13, 4:18 PM', from: 'Sample transfer' }, { type: 'Received', asset: 'LINK', value: '+40.00', date: 'Dec 12, 9:06 AM', from: 'Sample transfer' }].filter(t => activityFilter === 'All activity' || t.type === activityFilter).map((t, i) => <div className="activity-row" key={i}><span className={'activity-direction ' + (t.type === 'Received' ? 'incoming' : '')}>{t.type === 'Received' ? <Download size={19} /> : <Send size={18} />}</span><div className="activity-description"><strong>{t.type} {t.asset}</strong><span>{t.from}</span></div><div className="activity-date">{t.date}</div><span className="quiet-badge">DEMO</span><strong className={t.type === 'Received' ? 'positive' : ''}>{hidden ? '••••' : t.value} <small>{t.asset}</small></strong></div>)}</div>
          : localActivity.length && activityFilter !== 'Received' ? <div className="activity-list">{localActivity.map(t => <div className="activity-row" key={t.hash}><span className="activity-direction"><Send size={18} /></span><div className="activity-description"><strong>Sent Sepolia ETH</strong><span>To {short(t.recipient)}</span></div><div className="activity-date">{new Date(t.time).toLocaleString()}</div><span className="quiet-badge">Submitted</span><strong>{hidden ? '••••' : t.amount} <small>ETH</small></strong><a className="icon-btn" href={'https://sepolia.etherscan.io/tx/' + t.hash} target="_blank" rel="noreferrer" aria-label="View transaction on Etherscan"><ExternalLink size={15} /></a></div>)}</div>
          : <div className="empty-state"><span className="empty-icon"><Activity size={30} /></span><h3>{activityFilter === 'Received' ? 'Incoming history lives on the explorer.' : 'A fresh start.'}</h3><p>{activityFilter === 'Received' ? 'Open your account on Etherscan to see incoming transfers.' : 'Transactions you submit here will appear in this view. Ready to try a Sepolia transfer?'}</p>{activityFilter === 'Received' && wallet.chainId === SEPOLIA ? <a className="secondary-button" href={'https://sepolia.etherscan.io/address/' + wallet.address} target="_blank" rel="noreferrer">Open Etherscan <ExternalLink size={15} /></a> : <button className="secondary-button" onClick={() => requireWallet('send')}><Send size={16} />Send test ETH</button>}</div>}
          <div className="table-foot"><FlaskConical size={14} /><span>{connected ? 'Submitted does not mean confirmed. Check the explorer for the onchain result.' : 'These are illustrative transactions, not wallet activity.'}</span></div></section>}
        {page === 'studio' && <div className="studio-layout"><section className="panel token-builder"><div className="panel-head"><div><span className="eyebrow">TOKEN STUDIO</span><h2>Your idea. Your token.</h2><p>Start with a simple, fixed-supply ERC-20.</p></div><span className="studio-icon"><Sparkles size={23} /></span></div><div className="studio-mobile-tabs"><button className={studioTab === 'configure' ? 'active' : ''} onClick={() => setStudioTab('configure')}>Configure</button><button className={studioTab === 'code' ? 'active' : ''} onClick={() => setStudioTab('code')}>Contract</button></div><div className={'studio-form' + (studioTab === 'code' ? ' hide-mobile' : '')}><label>Token name<input value={draft.name} maxLength={40} onChange={e => setDraft({ ...draft, name: e.target.value })} placeholder="Orbit Token" aria-invalid={!!draftErrors.name} />{draftErrors.name && <span className="field-error">{draftErrors.name}</span>}<small>A name people can remember.</small></label><label>Token symbol<input value={draft.symbol} maxLength={8} onChange={e => setDraft({ ...draft, symbol: e.target.value.toUpperCase() })} placeholder="ORB" aria-invalid={!!draftErrors.symbol} />{draftErrors.symbol && <span className="field-error">{draftErrors.symbol}</span>}<small>2–8 uppercase letters.</small></label><label>Total supply<input value={draft.supply} inputMode="numeric" onChange={e => setDraft({ ...draft, supply: e.target.value })} placeholder="1000000" aria-invalid={!!draftErrors.supply} />{draftErrors.supply && <span className="field-error">{draftErrors.supply}</span>}<small>Whole tokens. Fixed supply, with 18 decimals.</small></label><div className="contract-properties"><span><CheckCircle2 size={15} /> ERC-20 standard</span><span><CheckCircle2 size={15} /> Fixed supply</span><span><CheckCircle2 size={15} /> OpenZeppelin base</span><span><CheckCircle2 size={15} /> No public mint</span></div><button className="primary-button full-button" disabled={!validDraft} onClick={() => { download(source, 'OrbitToken.sol'); notify('Your Solidity contract is ready.'); }}><Download size={17} />Download contract</button><p className="studio-disclaimer">This exports source code. Your token is not deployed and has no market value.</p></div></section><div className="studio-right"><div className="token-preview-card"><div className="preview-head"><span>TOKEN PREVIEW</span><span className="quiet-badge">DRAFT</span></div><OrbitScene className="token-studio-scene" symbol={draft.symbol || 'ORB'} accent={sceneThemes[sceneTheme].color} /><div className="token-preview-body spatial-token-name"><div><h2>{draft.name || 'Your token'}</h2><span>{draft.symbol || 'SYMBOL'} · ERC-20</span></div></div><div className="token-preview-footer"><span>Total supply<strong>{/^\d+$/.test(draft.supply) ? Number(draft.supply).toLocaleString() : '—'}</strong></span><span>Decimals<strong>18</strong></span><span>Status<strong>Undeployed</strong></span></div></div><section className={'panel code-panel' + (studioTab === 'configure' ? ' hide-mobile' : '')}><div className="code-header"><span><FileCode2 size={16} />OrbitToken.sol</span><button className="icon-btn" aria-label="Copy Solidity source" disabled={!validDraft} onClick={() => copy(source, 'source')}>{copyState === 'source' ? <Check size={16} /> : <Copy size={16} />}</button></div><pre><code>{source.split('\n').map((line, i) => <span className={'code-line ' + (line.trim().startsWith('//') ? 'code-comment' : /import|pragma|contract|constructor/.test(line) ? 'code-keyword' : '')} key={i}><span className="line-number">{i + 1}</span>{line || ' '}</span>)}</code></pre></section><div className="studio-next"><Code2 size={20} /><div><strong>Your next step: a test deployment.</strong><p>The contract uses OpenZeppelin ERC-20. Compile and review it before deploying to Sepolia.</p><a href="https://docs.openzeppelin.com/contracts/5.x/erc20" target="_blank" rel="noreferrer">Read the ERC-20 guide <ExternalLink size={13} /></a></div></div></div></div>}
      </main>
    </div>
    {toast && <div className={'toast ' + (toast.kind || '')} role="status">{toast.kind === 'error' ? <HelpCircle size={17} /> : <CheckCircle2 size={17} />}<span>{toast.text}</span><button onClick={() => setToast(null)} aria-label="Dismiss message"><X size={15} /></button></div>}

    {dialog && <Modal title={dialog === 'connect' ? 'A wallet. A world of possibility.' : dialog === 'send' ? 'Send Sepolia ETH' : dialog === 'receive' ? 'Receive in your orbit.' : dialog === 'import' ? 'Find your token.' : dialog === 'settings' ? 'Your workspace.' : dialog === 'notifications' ? 'You’re all caught up.' : 'A little guidance.'} subtitle={dialog === 'connect' ? 'Connect your MetaMask wallet to see your own balances.' : dialog === 'send' ? 'A testnet transfer, reviewed by you and approved in MetaMask.' : dialog === 'receive' ? 'Share your address to receive on the selected network.' : dialog === 'import' ? 'Read an ERC-20 balance on your wallet’s current network.' : undefined} onClose={closeModal}>
      {dialog === 'connect' && <><div className="metamask-option"><span className="metamask-mark"><svg viewBox="0 0 50 45" aria-hidden="true"><path d="m4 3 18 12h6L46 3l-5 27-16 12L9 30Z" fill="#e88224" /><path d="m4 3 11 22 7-10Zm42 0L35 25l-7-10Z" fill="#e2761b" /><path d="m9 30 6-5 9 4-5 8Zm32 0-6-5-9 4 5 8Z" fill="#f6b77e" /><path d="m15 25 9 4-7-1Zm20 0-9 4 7-1Z" fill="#1c1721" /><path d="m21 33 4-2 4 2-4 4Z" fill="#2d2021" /></svg></span><div><strong>MetaMask</strong><span>{wallet.providerAvailable ? 'Wallet detected in this browser' : 'Browser extension or MetaMask browser'}</span></div><span className="quiet-badge">EVM</span></div>
      <p className="connection-note">Connecting shares your public address. Every transaction needs a separate approval in your wallet.</p>
      {wallet.error && <p className="form-error" role="alert">{wallet.error}</p>}
      <button className="primary-button full-button" disabled={wallet.status === 'connecting'} onClick={() => wallet.connect()}><Wallet size={18} />{wallet.status === 'connecting' ? 'Check MetaMask…' : 'Continue with MetaMask'}</button>
      {!wallet.providerAvailable && <a className="secondary-button full-button" href="https://metamask.io/download/" target="_blank" rel="noreferrer">Get MetaMask <ExternalLink size={14} /></a>}<div className="modal-bottom-note"><ShieldCheck size={15} /> Your secret recovery phrase is never requested.</div></>}

      {dialog === 'receive' && <><div className="receive-network"><span className="network-dot" />{chainName(wallet.chainId)}</div>{qr && <div className="qr-container"><img src={qr} alt={'QR code for wallet address ' + wallet.address} width="200" height="200" /></div>}<div className="address-box">{wallet.address}</div><button className="primary-button full-button" onClick={() => copy(wallet.address || '')}><Copy size={16} />Copy wallet address</button><p className="modal-bottom-note">Use this address on {chainName(wallet.chainId)}. The QR contains your public address only.</p></>}

      {dialog === 'send' && <>{wallet.chainId !== SEPOLIA ? <div className="switch-network-panel"><FlaskConical size={32} /><h3>Let’s use Sepolia.</h3><p>Transfers in Orbit use Sepolia test ETH. Switch your wallet to continue.</p><button className="primary-button full-button" onClick={() => wallet.switchToSepolia()}>Switch to Sepolia</button>{wallet.error && <p className="form-error">{wallet.error}</p>}</div> : sendStage === 'sent' ? <div className="submitted-panel"><span className="success-orb"><Check size={30} /></span><h3>Transaction submitted.</h3><p>Your wallet sent the transaction to Sepolia. The explorer shows its confirmation status.</p><a className="primary-button full-button" href={'https://sepolia.etherscan.io/tx/' + sentHash} target="_blank" rel="noreferrer">View on Etherscan <ExternalLink size={15} /></a><button className="secondary-button full-button" onClick={() => { setDialog(null); go('activity'); }}>View activity</button></div> : sendStage === 'edit' ? <form className="form-stack" onSubmit={reviewSend}><label>Recipient address<input placeholder="0x…" value={recipient} onChange={e => setRecipient(e.target.value)} autoComplete="off" spellCheck={false} required /></label><label>Amount<div className="amount-input"><input placeholder="0.00" inputMode="decimal" value={sendAmount} onChange={e => setSendAmount(e.target.value)} required /><span>ETH</span></div><small>Available: {compactBalance(wallet.balance)} Sepolia ETH</small></label>{sendError && <p className="form-error" role="alert">{sendError}</p>}<div className="info-note"><FlaskConical size={17} /><span>Sepolia ETH is test currency. MetaMask will show the network fee before you approve.</span></div><button className="primary-button full-button" type="submit">Review transfer</button></form> : <div className="review-transfer"><div className="review-amount"><TokenIcon symbol="ETH" /><strong>{sendAmount} <span>ETH</span></strong><small>Ethereum Sepolia</small></div><dl><dt>From</dt><dd>{short(wallet.address || '')}</dd><dt>To</dt><dd className="full-address">{recipient}</dd><dt>Network fee</dt><dd>Calculated in MetaMask</dd></dl>{sendError && <p className="form-error" role="alert">{sendError}</p>}<button className="primary-button full-button" disabled={sendStage === 'pending'} onClick={confirmSend}><Wallet size={16} />{sendStage === 'pending' ? 'Approve in MetaMask…' : 'Confirm in MetaMask'}</button><button className="secondary-button full-button" disabled={sendStage === 'pending'} onClick={() => setSendStage('edit')}>Edit transfer</button></div>}</>}

      {dialog === 'import' && <form className="form-stack" onSubmit={importToken}><div className="receive-network"><span className="network-dot" />{chainName(wallet.chainId)}</div><label>Token contract address<input placeholder="0x…" value={tokenAddress} onChange={e => setTokenAddress(e.target.value)} required autoComplete="off" spellCheck={false} /><small>Use the token contract, not a wallet address.</small></label>{tokenError && <p className="form-error" role="alert">{tokenError}</p>}<button className="primary-button full-button" disabled={tokenLoading} type="submit">{tokenLoading ? <RefreshCw size={16} className="spin" /> : <Search size={16} />}{tokenLoading ? 'Reading contract…' : 'Look up token'}</button><p className="modal-bottom-note">Reads name, symbol, decimals, and your balance. No token approval or signature required.</p></form>}

      {dialog === 'settings' && <div className="settings-content"><div className="settings-row"><div><strong>Balance privacy</strong><p>Hide amounts throughout the workspace.</p></div><button role="switch" aria-checked={hidden} aria-label="Hide balances" className={'toggle ' + (hidden ? 'on' : '')} onClick={() => { setHidden(!hidden); try { localStorage.setItem('orbit-hide-balances', String(!hidden)); } catch {} }}><span /></button></div><div className="settings-network"><span>Current network</span><strong>{connected ? chainName(wallet.chainId) : 'Sepolia testnet'}</strong></div><div className="settings-network"><span>Wallet</span><strong>{connected ? short(wallet.address || '') : 'Not connected'}</strong></div>{connected && wallet.chainId !== SEPOLIA && <button className="secondary-button full-button" onClick={() => wallet.switchToSepolia()}><Globe2 size={16} />Switch to Sepolia</button>}{connected ? <button className="secondary-button full-button" onClick={() => { wallet.disconnect(); setDialog(null); notify('Disconnected from this workspace.'); }}>Disconnect wallet</button> : <button className="primary-button full-button" onClick={showConnect}><Wallet size={16} />Connect MetaMask</button>}<p className="modal-bottom-note">Your keys are managed by MetaMask. Disconnecting here ends this app’s connection; you can revoke site permissions in MetaMask.</p></div>}

      {dialog === 'notifications' && <div className="notifications-list"><div><span className="stat-icon lavender"><Sparkles size={19} /></span><div><strong>Your workspace is ready.</strong><p>Connect a wallet, explore your assets, or start with your own token.</p></div></div><div><span className="stat-icon teal"><FlaskConical size={19} /></span><div><strong>A place to try things.</strong><p>Transfers use the Sepolia test network. Demo prices are illustrative.</p></div></div><button className="secondary-button full-button" onClick={() => { setDialog(null); go('studio'); }}>Explore Token Studio</button></div>}

      {dialog === 'help' && <div className="help-content"><div><h3>Connect your wallet</h3><p>Open this app in a browser with MetaMask installed, or in the MetaMask mobile browser. Choose Connect wallet and approve the connection.</p></div><div><h3>Explore with test currency</h3><p>The dashboard reads your selected wallet network. Sending is available on Ethereum Sepolia. Test ETH has no monetary value.</p></div><div><h3>Create your token contract</h3><p>Token Studio generates Solidity source for a fixed-supply ERC-20. Download, compile, and review it before a test deployment.</p></div><a href="https://ethereum.org/en/developers/docs/networks/#sepolia" target="_blank" rel="noreferrer">Ethereum Sepolia documentation <ExternalLink size={14} /></a><a href="https://support.metamask.io/" target="_blank" rel="noreferrer">MetaMask help centre <ExternalLink size={14} /></a><a href="https://docs.openzeppelin.com/contracts/5.x/erc20" target="_blank" rel="noreferrer">OpenZeppelin ERC-20 guide <ExternalLink size={14} /></a></div>}
    </Modal>}
  </div>;
}
