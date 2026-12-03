import type { AuthAction } from './registration.service';

// The widget is hosted on the API's HTTP(S) domain, including in packaged desktop builds.
export function turnstilePage(siteKey: string, nonce: string, action: AuthAction) {
  const safeKey = JSON.stringify(siteKey).replace(/</g, '\\u003c');
  const safeAction = JSON.stringify(action).replace(/</g, '\\u003c');
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>人机验证</title><style nonce="${nonce}">body{margin:0;background:transparent}#challenge{min-height:65px}</style>
</head><body><div id="challenge"></div><script nonce="${nonce}">
const params = new URLSearchParams(location.hash.slice(1));
const origin = params.get('parentOrigin');
const channel = params.get('channel');
function report(token, error) {
  if (origin && channel && parent !== window)
    parent.postMessage({type:'efgh-turnstile',channel,token,error}, origin === 'null' ? '*' : origin);
}
window.onTurnstileLoad = function() {
  turnstile.render('#challenge', {
    sitekey:${safeKey}, action:${safeAction}, theme:'auto', size:'flexible', 'response-field':false,
    callback:token => report(token, false),
    'expired-callback':() => report('', false),
    'timeout-callback':() => report('', true),
    'error-callback':() => { report('', true); return true; }
  });
};
const script = document.createElement('script');
script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onTurnstileLoad&render=explicit';
script.onerror = () => report('', true);
document.head.appendChild(script);
</script></body></html>`;
}
