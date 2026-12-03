import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AuthAction } from '@efgachahelper/shared';

export function RegistrationChallenge({
  apiUrl,
  action,
  onToken,
}: {
  apiUrl: string;
  action: AuthAction;
  onToken: (token: string) => void;
}) {
  const { t } = useTranslation();
  const frame = useRef<HTMLIFrameElement>(null);
  const [channel] = useState(() => crypto.randomUUID());
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const url = new URL(`${apiUrl.replace(/\/$/, '')}/auth/turnstile`);
  url.searchParams.set('action', action);
  url.hash = new URLSearchParams({ parentOrigin: window.location.origin, channel }).toString();
  const origin = url.origin;
  useEffect(() => {
    let timer = setTimeout(() => setFailed(true), 30_000);
    const receive = (event: MessageEvent<unknown>) => {
      if (event.origin !== origin || event.source !== frame.current?.contentWindow) return;
      const data = event.data;
      if (
        !data ||
        typeof data !== 'object' ||
        !('type' in data) ||
        data.type !== 'efgh-turnstile' ||
        !('channel' in data) ||
        data.channel !== channel ||
        !('token' in data) ||
        typeof data.token !== 'string' ||
        data.token.length > 2048
      )
        return;
      clearTimeout(timer);
      const error = 'error' in data && data.error === true;
      setFailed(error);
      onToken(error ? '' : data.token);
      if (data.token && !error) {
        // Expire locally as well, even if a WebView drops the widget's expiry callback.
        timer = setTimeout(() => {
          onToken('');
          setFailed(true);
        }, 290_000);
      }
    };
    window.addEventListener('message', receive);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('message', receive);
    };
  }, [origin, channel, revision, onToken]);
  return (
    <div className="space-y-2">
      <iframe
        key={revision}
        ref={frame}
        src={url.href}
        title={t('syncAuth.turnstileTitle', '人机验证')}
        className="h-[78px] w-full border-0"
        sandbox="allow-scripts allow-same-origin"
        referrerPolicy="no-referrer"
        onError={() => {
          onToken('');
          setFailed(true);
        }}
      />
      {failed && (
        <p role="alert" className="text-sm text-red-500">
          {t('syncAuth.turnstileFailed', '验证未完成或已过期，请重试。')}
          <button
            type="button"
            className="ml-2 underline"
            onClick={() => {
              onToken('');
              setFailed(false);
              setRevision((value) => value + 1);
            }}
          >
            {t('common.retry', '重试')}
          </button>
        </p>
      )}
    </div>
  );
}
