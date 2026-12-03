import { useState } from 'react';
import { api, useResource } from './api';
import { Badge, Button, Loading, Title } from './components';

type RegistrationSettings = {
  registrationEnabled: boolean;
  turnstileEnabled: boolean;
  loginTurnstileEnabled: boolean;
  resetTurnstileEnabled: boolean;
  turnstileConfigured: boolean;
};

export function RegistrationPage({ revision, refresh }: { revision: number; refresh: () => void }) {
  const { data, loading, error } = useResource<RegistrationSettings>(
    'settings/registration',
    revision,
  );
  return (
    <>
      <Title
        title="认证设置"
        description="控制新用户注册，以及注册、登录和找回密码的人机验证。保存后立即生效。"
      />
      {loading || !data ? (
        <Loading error={error} retry={refresh} />
      ) : (
        <RegistrationForm initial={data} />
      )}
    </>
  );
}

function RegistrationForm({ initial }: { initial: RegistrationSettings }) {
  const [settings, setSettings] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const dirty =
    settings.registrationEnabled !== saved.registrationEnabled ||
    settings.turnstileEnabled !== saved.turnstileEnabled ||
    settings.loginTurnstileEnabled !== saved.loginTurnstileEnabled ||
    settings.resetTurnstileEnabled !== saved.resetTurnstileEnabled;
  async function save() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await api<RegistrationSettings>('settings/registration', {
        method: 'PUT',
        body: {
          registrationEnabled: settings.registrationEnabled,
          turnstileEnabled: settings.turnstileEnabled,
          loginTurnstileEnabled: settings.loginTurnstileEnabled,
          resetTurnstileEnabled: settings.resetTurnstileEnabled,
        },
      });
      setSettings(result);
      setSaved(result);
      setMessage('认证设置已保存并生效');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '保存失败，请重试');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="panel max-w-3xl"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="divide-y divide-neutral-100">
        {(
          [
            {
              key: 'registrationEnabled',
              label: '允许新用户注册',
              description: '关闭后停止发送注册验证码并拒绝创建新账号。已有用户仍可登录和找回密码。',
            },
            {
              key: 'turnstileEnabled',
              label: 'CF 注册人机验证',
              description:
                '发送注册验证码和提交注册前，均需通过 Cloudflare Turnstile 验证；原有邮箱验证和请求限流继续生效。',
            },
            {
              key: 'loginTurnstileEnabled',
              label: 'CF 登录人机验证',
              description:
                '每次登录前完成人机验证，降低撞库和密码暴力尝试风险。密码错误后需要重新验证；已有登录会话不受影响。',
            },
            {
              key: 'resetTurnstileEnabled',
              label: 'CF 找回密码人机验证',
              description:
                '发送找回密码邮件和提交新密码前，均需通过人机验证。邮箱验证码和请求限流仍然生效。',
            },
          ] as const
        ).map(({ key, label, description }) => (
          <label key={key} className="flex items-start gap-5 p-6">
            <span className="flex-1">
              <span className="block text-sm font-semibold">{label}</span>
              <span className="mt-2 block text-sm leading-6 text-neutral-500">{description}</span>
            </span>
            <input
              type="checkbox"
              role="switch"
              aria-label={label}
              className="mt-1 size-5 accent-neutral-900"
              checked={settings[key]}
              disabled={
                busy ||
                (key !== 'registrationEnabled' && !settings.turnstileConfigured && !settings[key])
              }
              onChange={(event) => {
                setSettings({ ...settings, [key]: event.target.checked });
                setMessage('');
              }}
            />
          </label>
        ))}
      </div>
      <div className="mx-6 mb-6 rounded-md bg-neutral-50 p-4 text-sm leading-6 text-neutral-500">
        <Badge warning={!settings.turnstileConfigured}>
          {settings.turnstileConfigured ? 'CF 配置已就绪' : 'CF 尚未配置'}
        </Badge>
        <p className="mt-3">
          首次使用时，在服务端 .env 填写 TURNSTILE_SITE_KEY、TURNSTILE_SECRET_KEY 和
          TURNSTILE_HOSTNAMES，然后重启服务。之后可直接在此开关，无需重启。
        </p>
        <p className="mt-2">
          允许域名填写服务端公开域名。Secret Key 不会通过管理接口或桌面端返回。
        </p>
        <p className="mt-2">
          三个验证开关互相独立，共用同一组 CF 配置。开启后，对应操作需要支持人机验证的新版客户端。
          登录和提交新密码每个 IP 每分钟最多 5 次；发送验证码最多 3 次。
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-4 border-t border-neutral-100 p-6">
        <Button type="submit" busy={busy} disabled={!dirty}>
          保存设置
        </Button>
        {error ? (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        ) : message ? (
          <p role="status" className="text-sm text-green-700">
            {message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
