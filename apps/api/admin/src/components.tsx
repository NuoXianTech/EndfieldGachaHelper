import { useEffect, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Search, X, LoaderCircle, AlertCircle } from 'lucide-react';
import { api } from './api';
import type { Action } from './types';

export function Button({
  children,
  className = '',
  type = 'button',
  busy,
  danger,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean; danger?: boolean }) {
  return (
    <button
      {...props}
      type={type}
      disabled={props.disabled || busy}
      aria-busy={busy || undefined}
      className={`${danger ? 'button-danger' : 'button'} ${className}`}
    >
      {busy && <LoaderCircle size={15} className="animate-spin" />}
      {children}
    </button>
  );
}
export function Badge({ children, warning = false }: { children: ReactNode; warning?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-sm px-2 py-1 text-xs font-medium ${warning ? 'bg-red-50 text-red-700' : 'bg-neutral-100 text-neutral-600'}`}
    >
      <span className={`size-1.5 rounded-full ${warning ? 'bg-red-500' : 'bg-neutral-400'}`} />
      {children}
    </span>
  );
}
export function Title({
  title,
  description,
  actions,
}: {
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-neutral-900">{title}</h1>
        <p className="mt-2 text-sm text-neutral-500">{description}</p>
      </div>
      {actions}
    </div>
  );
}
export function Loading({ error, retry }: { error?: string | null; retry?: () => void }) {
  return (
    <div
      role={error ? 'alert' : 'status'}
      className="panel flex min-h-48 flex-col items-center justify-center gap-3 p-8 text-sm text-neutral-500"
    >
      {error ? (
        <AlertCircle size={22} className="text-red-600" />
      ) : (
        <LoaderCircle size={22} className="animate-spin" />
      )}
      {error ?? '正在加载…'}
      {error && retry && <Button onClick={retry}>重试</Button>}
    </div>
  );
}
export function Empty({ children = '暂无数据' }: { children?: ReactNode }) {
  return <div className="px-6 py-14 text-center text-sm text-neutral-400">{children}</div>;
}
export function SearchBar({
  placeholder,
  onSearch,
  children,
}: {
  placeholder: string;
  onSearch: (value: string) => void;
  children?: ReactNode;
}) {
  const [value, setValue] = useState('');
  return (
    <form
      className="flex flex-wrap items-center gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(value.trim());
      }}
    >
      <label className="relative min-w-0 flex-1 sm:max-w-md">
        <Search size={16} className="absolute left-3 top-3 text-neutral-400" />
        <span className="sr-only">{placeholder}</span>
        <input
          className="field pl-9"
          placeholder={placeholder}
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
      </label>
      <Button type="submit">搜索</Button>
      {children}
    </form>
  );
}
export function Pagination({
  total,
  page,
  pageSize,
  onChange,
}: {
  total: number;
  page: number;
  pageSize: number;
  onChange: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  useEffect(() => {
    if (page > pages) onChange(pages);
  }, [page, pages, onChange]);
  return (
    <div className="flex items-center justify-between gap-3 border-t border-neutral-200 px-5 py-4 text-xs text-neutral-500">
      <span>共 {total.toLocaleString()} 条</span>
      <div className="flex items-center gap-3">
        <Button aria-label="上一页" disabled={page <= 1} onClick={() => onChange(page - 1)}>
          <ChevronLeft size={14} />
        </Button>
        <span>
          {page} / {pages}
        </span>
        <Button aria-label="下一页" disabled={page >= pages} onClick={() => onChange(page + 1)}>
          <ChevronRight size={14} />
        </Button>
      </div>
    </div>
  );
}
export function ConfirmAction({
  action,
  onClose,
  onDone,
}: {
  action: Action;
  onClose: () => void;
  onDone: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  async function submit() {
    if (busy || (action.confirmation !== undefined && action.confirmation !== confirmation)) return;
    setBusy(true);
    setError('');
    try {
      await api(action.endpoint, {
        method: action.method,
        body: action.confirmation !== undefined ? { confirmation } : action.body,
      });
      onDone();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '操作失败');
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-neutral-200 bg-white p-0 text-neutral-900 shadow-2xl backdrop:bg-black/40"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="flex items-center justify-between border-b border-neutral-200 p-5">
          <h2 className="font-semibold">{action.title}</h2>
          <Button aria-label="关闭" disabled={busy} onClick={onClose}>
            <X size={16} />
          </Button>
        </div>
        <div className="space-y-4 p-5">
          <p className="text-sm leading-6 text-neutral-600">{action.description}</p>
          {action.confirmation !== undefined && (
            <label className="block text-sm">
              <span className="mb-2 block break-all">
                输入 <strong>{action.confirmation}</strong> 确认
              </span>
              <input
                autoFocus
                className="field"
                autoComplete="off"
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
              />
            </label>
          )}
          {error && (
            <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-3 border-t border-neutral-200 p-5">
          <Button disabled={busy} onClick={onClose}>
            取消
          </Button>
          <Button
            type="submit"
            danger={action.danger}
            busy={busy}
            disabled={action.confirmation !== undefined && action.confirmation !== confirmation}
          >
            {action.title}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
