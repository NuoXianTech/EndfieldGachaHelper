import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity,
  Users,
  Database,
  Trophy,
  ScrollText,
  LogOut,
  ArrowRight,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  X,
  Menu,
  LockKeyhole,
  ShieldCheck,
} from 'lucide-react';
import { api, ApiError, setCsrf } from './api';
import { Button, ConfirmAction, Loading } from './components';
import {
  AccountsPage,
  LogsPage,
  OverviewPage,
  RankingPage,
  RecordsPage,
  UserPage,
  UsersPage,
} from './pages';
import type { Account, Action, Session } from './types';
import './style.css';
import { RegistrationPage } from './RegistrationPage';

const navigation = [
  { id: 'overview', label: '运行总览', Icon: Activity },
  { id: 'users', label: '用户管理', Icon: Users },
  { id: 'accounts', label: '云端档案', Icon: Database },
  { id: 'rankings', label: '排行榜', Icon: Trophy },
  { id: 'registration', label: '认证设置', Icon: ShieldCheck },
  { id: 'logs', label: '操作日志', Icon: ScrollText },
] as const;
type Section = (typeof navigation)[number]['id'];

function Login({ onLogin, message }: { onLogin: (session: Session) => void; message: string }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit() {
    setBusy(true);
    setError('');
    try {
      onLogin(await api<Session>('auth/login', { method: 'POST', body: { username, password } }));
      setPassword('');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '登录失败');
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden bg-neutral-900 p-12 text-white lg:flex lg:flex-col">
        <div className="flex items-center gap-3">
          <img src="./logo.svg" alt="项目标志" className="size-10" />
          <span className="text-sm font-semibold">终末地抽卡助手</span>
        </div>
        <div className="my-auto max-w-md">
          <div className="mb-8 h-1 w-12 bg-brand" />
          <p className="text-5xl font-semibold leading-tight tracking-tight">
            档案有序。
            <br />
            <span className="text-neutral-500">管理有据。</span>
          </p>
          <p className="mt-8 max-w-sm text-sm leading-7 text-neutral-400">
            统一管理同步账号、寻访档案与排行榜。
            <br />
            每一次关键操作，都有记录可循。
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-neutral-500">
          <LockKeyhole size={14} />
          仅限管理员访问
        </div>
        <div
          aria-hidden
          className="pointer-events-none absolute -right-36 bottom-20 size-96 rotate-45 border-40 border-neutral-800"
        />
      </section>
      <section className="flex items-center justify-center px-6 py-16">
        <form
          className="w-full max-w-sm"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <img src="./logo.svg" className="mb-8 size-11 lg:hidden" alt="项目标志" />
          <span className="text-sm text-neutral-500">终末地抽卡助手</span>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">登录管理控制台</h1>
          <p className="mb-9 mt-3 text-sm text-neutral-500">使用服务端配置的管理员账号登录。</p>
          {(message || error) && (
            <p
              role="alert"
              className="mb-5 rounded-md bg-amber-50 p-3 text-sm leading-6 text-amber-800"
            >
              {error || message}
            </p>
          )}
          <label className="mb-5 block text-sm font-medium">
            管理员账号
            <input
              autoFocus
              autoComplete="username"
              required
              maxLength={100}
              className="field mt-2"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
            />
          </label>
          <label className="block text-sm font-medium">
            密码
            <span className="relative mt-2 block">
              <input
                type={visible ? 'text' : 'password'}
                autoComplete="current-password"
                required
                maxLength={256}
                className="field pr-11"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              <button
                type="button"
                className="absolute right-3 top-3 text-neutral-400 hover:text-neutral-900"
                aria-label={visible ? '隐藏密码' : '显示密码'}
                onClick={() => setVisible(!visible)}
              >
                {visible ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </span>
          </label>
          <Button
            type="submit"
            busy={busy}
            className="mt-8 w-full border-brand! bg-brand! py-3! text-neutral-900! hover:bg-yellow-300!"
          >
            登录控制台
            <ArrowRight size={16} />
          </Button>
          <p className="mt-5 text-center text-xs text-neutral-400">会话有效期 8 小时</p>
        </form>
      </section>
    </main>
  );
}

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [message, setMessage] = useState('');
  const [section, setSection] = useState<Section>('overview');
  const [userId, setUserId] = useState<string | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [revision, setRevision] = useState(0);
  const [action, setAction] = useState<Action | null>(null);
  const [toast, setToast] = useState<{ message: string; error?: boolean } | null>(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void api<Session>('auth/session', { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) {
          setCsrf(value.csrfToken);
          setSession(value);
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 404) setUnavailable(true);
        else if (!(error instanceof ApiError && error.status === 401))
          setMessage(error instanceof Error ? error.message : '服务连接失败');
      })
      .finally(() => {
        if (!controller.signal.aborted) setInitializing(false);
      });
    const expire = () => {
      setCsrf('');
      setSession(null);
      setAction(null);
      setMessage('登录已过期，请重新登录');
    };
    window.addEventListener('admin-session-expired', expire);
    return () => {
      controller.abort();
      window.removeEventListener('admin-session-expired', expire);
    };
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);
  async function logout() {
    setLoggingOut(true);
    try {
      await api('auth/logout', { method: 'POST' });
      setCsrf('');
      setSession(null);
      setMessage('');
    } catch (error) {
      setToast({ message: error instanceof Error ? error.message : '退出失败', error: true });
    } finally {
      setLoggingOut(false);
    }
  }
  const refresh = () => setRevision((value) => value + 1);
  const props = { revision, refresh, act: setAction };
  const openUser = (id: string) => {
    setUserId(id);
    setAccount(null);
    setSection('users');
  };
  const navigate = (id: Section) => {
    setSection(id);
    setUserId(null);
    setAccount(null);
    setMobileNav(false);
  };
  if (initializing)
    return (
      <div className="mx-auto max-w-lg px-6 pt-40">
        <Loading />
      </div>
    );
  if (unavailable)
    return (
      <div className="mx-auto max-w-lg px-6 pt-40">
        <Loading error="管理控制台未启用，请检查服务端配置。" retry={() => location.reload()} />
      </div>
    );
  if (!session)
    return (
      <Login
        message={message}
        onLogin={(value) => {
          setCsrf(value.csrfToken);
          setSession(value);
          setMessage('');
          navigate('overview');
        }}
      />
    );
  return (
    <div className="min-h-screen">
      <a
        className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-brand focus:p-3"
        href="#content"
      >
        跳转到内容
      </a>
      <aside
        className={`${mobileNav ? 'translate-x-0' : '-translate-x-full'} fixed inset-y-0 left-0 z-30 flex w-60 flex-col border-r border-neutral-800 bg-neutral-900 text-white transition-transform lg:translate-x-0`}
      >
        <div className="flex items-center gap-3 px-6 py-7">
          <img src="./logo.svg" className="size-9" alt="项目标志" />
          <div>
            <p className="text-sm font-semibold">终末地抽卡助手</p>
            <p className="mt-1 text-xs text-neutral-500">管理控制台</p>
          </div>
        </div>
        <div className="mx-6 mb-6 border-t border-neutral-800" />
        <nav className="space-y-1 px-3">
          {navigation.map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => navigate(id)}
              aria-current={section === id ? 'page' : undefined}
              className={`flex w-full items-center gap-3 rounded-md px-4 py-3 text-sm transition-colors ${section === id ? 'bg-brand text-neutral-950 font-semibold' : 'text-neutral-400 hover:bg-neutral-800 hover:text-white'}`}
            >
              <Icon size={17} />
              {label}
            </button>
          ))}
        </nav>
        <div className="mt-auto border-t border-neutral-800 p-6">
          <p className="text-xs text-neutral-500">当前管理员</p>
          <p className="mt-2 truncate text-sm">{session.username}</p>
          <button
            disabled={loggingOut}
            onClick={() => void logout()}
            className="mt-5 flex items-center gap-2 text-xs text-neutral-400 hover:text-white disabled:opacity-50"
          >
            <LogOut size={14} />
            {loggingOut ? '正在退出…' : '退出登录'}
          </button>
        </div>
      </aside>
      {mobileNav && (
        <button
          aria-label="关闭导航"
          className="fixed inset-0 z-20 bg-black/40 lg:hidden"
          onClick={() => setMobileNav(false)}
        />
      )}
      <div className="lg:pl-60">
        <header className="flex h-17 items-center gap-3 border-b border-neutral-200 bg-white px-5 sm:px-9">
          <button className="lg:hidden" aria-label="打开导航" onClick={() => setMobileNav(true)}>
            <Menu size={20} />
          </button>
          <span className="text-sm text-neutral-400">管理控制台</span>
          <span className="text-neutral-300">/</span>
          <span className="text-sm">{navigation.find((item) => item.id === section)?.label}</span>
          <span className="ml-auto text-xs text-neutral-400">Endfield Gacha Helper</span>
        </header>
        <main id="content" className="mx-auto max-w-360 px-5 py-8 sm:px-9 sm:py-10">
          {account ? (
            <RecordsPage
              key={account.id}
              {...props}
              account={account}
              back={() => setAccount(null)}
            />
          ) : userId ? (
            <UserPage
              key={userId}
              {...props}
              id={userId}
              back={() => setUserId(null)}
              openAccount={setAccount}
            />
          ) : section === 'overview' ? (
            <OverviewPage {...props} openUser={openUser} />
          ) : section === 'users' ? (
            <UsersPage {...props} openUser={openUser} />
          ) : section === 'accounts' ? (
            <AccountsPage {...props} openAccount={setAccount} />
          ) : section === 'rankings' ? (
            <RankingPage {...props} />
          ) : section === 'registration' ? (
            <RegistrationPage {...props} />
          ) : (
            <LogsPage {...props} />
          )}
        </main>
      </div>
      {toast && (
        <div
          role={toast.error ? 'alert' : 'status'}
          className="fixed bottom-6 right-6 z-50 flex max-w-sm items-center gap-3 rounded-md bg-neutral-900 px-5 py-4 text-sm text-white shadow-lg"
        >
          {toast.error ? (
            <AlertCircle size={17} className="shrink-0 text-red-400" />
          ) : (
            <CheckCircle2 size={17} className="shrink-0 text-brand" />
          )}
          <span>{toast.message}</span>
          <button aria-label="关闭通知" onClick={() => setToast(null)}>
            <X size={15} />
          </button>
        </div>
      )}
      {action && (
        <ConfirmAction
          action={action}
          onClose={() => setAction(null)}
          onDone={() => {
            if (action.endpoint === `users/${userId}` && action.method === 'DELETE')
              setUserId(null);
            setAction(null);
            refresh();
            setToast({ message: '操作已完成' });
          }}
        />
      )}
    </div>
  );
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
