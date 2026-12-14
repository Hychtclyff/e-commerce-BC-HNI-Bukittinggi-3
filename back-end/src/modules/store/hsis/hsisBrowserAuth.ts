import { spawn, execSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { AppError } from '@/utils/AppError';

const BROWSER_CANDIDATES = [
  process.env.BROWSER_EXECUTABLE_PATH || '',
  path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'BraveSoftware\\Brave-Browser\\Application\\brave.exe'),
  path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'BraveSoftware\\Brave-Browser\\Application\\brave.exe'),
  path.join(process.env.LOCALAPPDATA || '', 'BraveSoftware\\Brave-Browser\\Application\\brave.exe'),
  path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Google\\Chrome\\Application\\chrome.exe'),
  path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Google\\Chrome\\Application\\chrome.exe'),
  path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
  path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Microsoft\\Edge\\Application\\msedge.exe'),
  path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Microsoft\\Edge\\Application\\msedge.exe'),
  '/usr/bin/brave-browser',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium-browser',
  '/usr/bin/chromium',
];

const HSIS_LOGIN_URL = 'https://hsis.hni.net/login/';
const CDP_PORT = 9223;

function findBrowserExecutable(): string | null {
  for (const candidate of BROWSER_CANDIDATES) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }

  // Fallback on Windows: query PATH via where.exe and App Paths Registry
  if (process.platform === 'win32') {
    for (const exe of ['brave.exe', 'chrome.exe', 'msedge.exe']) {
      try {
        const out = execSync(`where.exe ${exe}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
        const firstLine = out.split(/\r?\n/)[0]?.trim();
        if (firstLine && fs.existsSync(firstLine)) return firstLine;
      } catch {
        // not in PATH
      }
      for (const hive of ['HKLM', 'HKCU']) {
        try {
          const regOut = execSync(
            `reg query "${hive}\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${exe}" /ve`,
            { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
          );
          const match = regOut.match(/REG_SZ\s+(.+)/i);
          const regPath = match?.[1]?.trim().replace(/^"|"$/g, '');
          if (regPath && fs.existsSync(regPath)) return regPath;
        } catch {
          // not in registry
        }
      }
    }
  }

  return null;
}

async function fetchCdpTargets(port: number): Promise<any[]> {
  for (let i = 0; i < 30; i++) {
    for (const endpoint of [`http://127.0.0.1:${port}/json/list`, `http://127.0.0.1:${port}/json`]) {
      try {
        const resp = await fetch(endpoint);
        if (resp.ok) {
          const data = (await resp.json()) as any[];
          const pages = data.filter((t) => t.type === 'page' && t.webSocketDebuggerUrl);
          if (pages.length > 0) return pages;
        }
      } catch {
        // Browser still starting
      }
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return [];
}

/**
 * Launches a small interactive Chrome/Edge app window to https://hsis.hni.net/login/
 * so the store admin can log in (including typing the Security Code CAPTCHA),
 * and captures the real Authorization Bearer token and session cookies via CDP.
 */
export async function captureHsisTokenInteractive(timeoutMs = 180000): Promise<{
  token: string;
  cookie?: string;
}> {
  const browserPath = findBrowserExecutable();
  if (!browserPath) {
    throw new AppError(
      'Browser Chromium (Brave / Chrome / Edge) tidak ditemukan di mesin server ini. Jika mengakses server cloud (Render), gunakan tab "Tempel Token Manual".',
      400
    );
  }

  const cdpPort = CDP_PORT + Math.floor(Math.random() * 50);
  const userDataDir = path.join(os.tmpdir(), `tijarah_hsis_cdp_${Date.now()}`);
  const proc = spawn(
    browserPath,
    [
      `--remote-debugging-port=${cdpPort}`,
      '--remote-allow-origins=*',
      `--user-data-dir=${userDataDir}`,
      `--app=${HSIS_LOGIN_URL}`,
      '--window-size=480,680',
      '--no-first-run',
      '--no-default-browser-check',
    ],
    { detached: false, stdio: 'ignore' }
  );

  let ws: WebSocket | null = null;
  let capturedToken: string | null = null;
  let capturedCookie: string | undefined;
  let cmdId = 1;

  const sendCdp = (method: string, params: Record<string, any> = {}) => {
    return new Promise<any>((resolve) => {
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        resolve(null);
        return;
      }
      const id = cmdId++;
      const handler = (event: MessageEvent) => {
        try {
          const msg = JSON.parse(String(event.data));
          if (msg.id === id) {
            ws?.removeEventListener('message', handler);
            resolve(msg.result || null);
          }
        } catch {
          // ignore parse error
        }
      };
      ws.addEventListener('message', handler);
      ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        ws?.removeEventListener('message', handler);
        resolve(null);
      }, 2500);
    });
  };

  try {
    const pages = await fetchCdpTargets(cdpPort);
    if (pages.length === 0) {
      throw new AppError('Gagal membuka koneksi Chrome DevTools untuk login HSIS.', 500);
    }

    const wsUrl = pages[0].webSocketDebuggerUrl as string;
    ws = new WebSocket(wsUrl);

    await new Promise<void>((resolve, reject) => {
      if (!ws) return reject(new Error('No WebSocket'));
      ws.addEventListener('open', () => resolve());
      ws.addEventListener('error', (err) => reject(err));
    });

    await sendCdp('Network.enable');

    ws.addEventListener('message', (event) => {
      try {
        const msg = JSON.parse(String(event.data));
        if (msg.method === 'Network.requestWillBeSent') {
          const reqUrl = String(msg.params?.request?.url || '');
          const headers = msg.params?.request?.headers || {};
          const authHeader = headers.Authorization || headers.authorization;
          if (
            authHeader &&
            typeof authHeader === 'string' &&
            authHeader.toLowerCase().startsWith('bearer ') &&
            reqUrl.includes('hni.net')
          ) {
            capturedToken = authHeader.replace(/^Bearer\s+/i, '').trim();
          }
        }
      } catch {
        // ignore
      }
    });

    const deadline = Date.now() + timeoutMs;
    let processExited = false;
    proc.on('exit', () => {
      processExited = true;
    });

    while (!capturedToken && !processExited && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1500));

      // Check localStorage / sessionStorage on authenticated non-login pages
      const evalRes = await sendCdp('Runtime.evaluate', {
        expression: `(() => {
          const href = window.location.href || '';
          if (href.includes('/login')) return null;
          const keys = ['token', 'access_token', 'auth_token', 'jwt', 'hsis_token'];
          for (const k of keys) {
            const v = localStorage.getItem(k) || sessionStorage.getItem(k);
            if (v && v.length > 12) return v;
          }
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            const v = k ? localStorage.getItem(k) : null;
            if (v && v.startsWith('eyJ') && v.length > 30) return v;
          }
          return null;
        })()`,
        returnByValue: true,
      });

      const storageToken = evalRes?.result?.value;
      if (typeof storageToken === 'string' && storageToken.trim().length > 12) {
        capturedToken = storageToken.replace(/^Bearer\s+/i, '').trim();
      }

      // Grab cookies if we navigated away from /login
      if (capturedToken || !evalRes?.result?.value) {
        const cookieRes = await sendCdp('Network.getCookies', { urls: ['https://hsis.hni.net'] });
        const cookies = Array.isArray(cookieRes?.cookies) ? cookieRes.cookies : [];
        if (cookies.length > 0) {
          capturedCookie = cookies.map((c: any) => `${c.name}=${c.value}`).join('; ');
        }
      }
    }

    if (!capturedToken) {
      throw new AppError(
        'Login HSIS dibatalkan atau waktu tunggu habis sebelum token Bearer tertangkap. Jika HSIS hanya menggunakan sesi cookie atau token dari Postman, silakan gunakan tab "Tempel Token Manual".',
        400
      );
    }

    return { token: capturedToken, cookie: capturedCookie };
  } finally {
    try {
      ws?.close();
    } catch {
      // ignore
    }
    try {
      proc.kill();
    } catch {
      // ignore
    }
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

interface HeadlessSession {
  id: string;
  proc: ReturnType<typeof spawn>;
  ws: WebSocket;
  userDataDir: string;
  getCapturedToken: () => string | null;
  getCapturedCookie: () => string | undefined;
  sendCdp: (method: string, params?: Record<string, any>) => Promise<any>;
  timer: ReturnType<typeof setTimeout>;
}

const headlessSessions = new Map<string, HeadlessSession>();

function cleanupHeadlessSession(sessionId: string) {
  const s = headlessSessions.get(sessionId);
  if (!s) return;
  headlessSessions.delete(sessionId);
  clearTimeout(s.timer);
  try {
    s.ws.close();
  } catch {
    // ignore
  }
  try {
    s.proc.kill();
  } catch {
    // ignore
  }
  try {
    fs.rmSync(s.userDataDir, { recursive: true, force: true });
  } catch {
    // ignore
  }
}

async function captureCaptchaDataUrl(
  sendCdp: (method: string, params?: Record<string, any>) => Promise<any>
): Promise<string | null> {
  // Di HSIS (ExtJS), gambar CAPTCHA berada di sebelah <form> (bukan di dalam <form>).
  // Cari gambar CAPTCHA berukuran kecil di area dialog login atau crop seluruh dialog login (.x-window / top-left).
  const boxRes = await sendCdp('Runtime.evaluate', {
    expression: `(() => {
      const isLogo = (el) => {
        const meta = ((el.getAttribute('src') || '') + ' ' + (el.getAttribute('alt') || '') + ' ' + (el.className || '') + ' ' + (el.id || '')).toLowerCase();
        return meta.includes('logo') || meta.includes('bg') || meta.includes('award');
      };
      // 1. Cari selector CAPTCHA eksplisit
      const explicit = [
        'img[src*="captcha" i]',
        'img[src*="secur" i]',
        'img[src*="code" i]',
        'img[alt*="captcha" i]',
        'img[id*="captcha" i]',
        '.captcha img',
        'canvas[id*="captcha" i]',
      ];
      for (const sel of explicit) {
        const el = document.querySelector(sel);
        if (el) {
          const r = el.getBoundingClientRect();
          if (r.width >= 40 && r.height >= 20) {
            return { x: Math.max(0, r.left - 4), y: Math.max(0, r.top - 4), width: r.width + 8, height: r.height + 8 };
          }
        }
      }
      // 2. Cari gambar kecil di area dialog login kiri atas (bukan background/piala)
      const smallImgs = Array.from(document.images).filter((img) => {
        if (!img.complete || img.naturalWidth === 0 || isLogo(img)) return false;
        const r = img.getBoundingClientRect();
        return r.left < 600 && r.top < 350 && r.width >= 50 && r.width <= 260 && r.height >= 25 && r.height <= 120;
      });
      if (smallImgs.length > 0) {
        const r = smallImgs[0].getBoundingClientRect();
        return { x: Math.max(0, r.left - 4), y: Math.max(0, r.top - 4), width: r.width + 8, height: r.height + 8 };
      }
      // 3. Fallback ke seluruh kotak dialog login ExtJS (.x-window) atau area kiri atas (460x250)
      const win = document.querySelector('.x-window');
      if (win) {
        const r = win.getBoundingClientRect();
        if (r.width > 100 && r.height > 80) {
          return { x: Math.max(0, r.left), y: Math.max(0, r.top), width: r.width, height: r.height };
        }
      }
      return { x: 0, y: 0, width: 460, height: 250 };
    })()`,
    returnByValue: true,
  });

  const clip = boxRes?.result?.value;
  const shot = await sendCdp(
    'Page.captureScreenshot',
    clip
      ? { format: 'png', clip: { ...clip, scale: 1 } }
      : { format: 'png' }
  );
  if (shot?.data) {
    return `data:image/png;base64,${shot.data}`;
  }
  return null;
}

/**
 * Starts a headless Chromium session at https://hsis.hni.net/login/ and returns
 * a CAPTCHA screenshot so the admin can type the Security Code in the Tijarah UI.
 */
export async function startHsisHeadlessLoginSession(timeoutMs = 180000): Promise<{
  sessionId: string;
  captchaImageDataUrl: string;
  expiresInSeconds: number;
}> {
  const browserPath = findBrowserExecutable();
  if (!browserPath) {
    throw new AppError(
      'Browser Chromium tidak ditemukan di server. Pastikan Chromium terpasang atau gunakan tab "Tempel Token Manual".',
      400
    );
  }

  // Bersihkan sesi lama agar tidak menumpuk di memori
  for (const oldId of Array.from(headlessSessions.keys())) {
    cleanupHeadlessSession(oldId);
  }

  const cdpPort = 9230 + Math.floor(Math.random() * 50);
  const userDataDir = path.join(os.tmpdir(), `tijarah_hsis_hl_${Date.now()}`);
  const proc = spawn(
    browserPath,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--remote-allow-origins=*',
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${userDataDir}`,
      '--window-size=1024,768',
      HSIS_LOGIN_URL,
    ],
    { detached: false, stdio: 'ignore' }
  );

  const sessionId = `hsis_hl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  let ws: WebSocket | null = null;
  let capturedToken: string | null = null;
  let capturedCookie: string | undefined;
  let cmdId = 1;

  const sendCdp = (method: string, params: Record<string, any> = {}) => {
    return new Promise<any>((resolve) => {
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        resolve(null);
        return;
      }
      const id = cmdId++;
      const handler = (event: MessageEvent) => {
        try {
          const msg = JSON.parse(String(event.data));
          if (msg.id === id) {
            ws?.removeEventListener('message', handler);
            resolve(msg.result || null);
          }
        } catch {
          // ignore
        }
      };
      ws.addEventListener('message', handler);
      ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        ws?.removeEventListener('message', handler);
        resolve(null);
      }, 4000);
    });
  };

  try {
    const pages = await fetchCdpTargets(cdpPort);
    if (pages.length === 0) {
      throw new AppError('Gagal membuka headless Chromium untuk login HSIS.', 500);
    }

    ws = new WebSocket(pages[0].webSocketDebuggerUrl as string);
    await new Promise<void>((resolve, reject) => {
      if (!ws) return reject(new Error('No WebSocket'));
      ws.addEventListener('open', () => resolve());
      ws.addEventListener('error', (err) => reject(err));
    });

    await sendCdp('Page.enable');
    await sendCdp('Network.enable');

    ws.addEventListener('message', (event) => {
      try {
        const msg = JSON.parse(String(event.data));
        if (msg.method === 'Network.requestWillBeSent') {
          const reqUrl = String(msg.params?.request?.url || '');
          const headers = msg.params?.request?.headers || {};
          const authHeader = headers.Authorization || headers.authorization;
          if (
            authHeader &&
            typeof authHeader === 'string' &&
            authHeader.toLowerCase().startsWith('bearer ') &&
            reqUrl.includes('hni.net')
          ) {
            capturedToken = authHeader.replace(/^Bearer\s+/i, '').trim();
          }
        }
      } catch {
        // ignore
      }
    });

    // Tunggu form login & gambar kecil CAPTCHA (bukan background) benar-benar ter-render
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 500));
      const readyRes = await sendCdp('Runtime.evaluate', {
        expression: `(() => {
          const hasPass = Boolean(document.querySelector('input[type="password"]'));
          const hasSmallCaptcha = Array.from(document.images).some((img) => {
            if (!img.complete || img.naturalWidth === 0) return false;
            const r = img.getBoundingClientRect();
            return r.left < 600 && r.top < 350 && r.width >= 50 && r.width <= 260 && r.height >= 25 && r.height <= 120;
          }) || Boolean(document.querySelector('canvas'));
          return document.readyState === 'complete' && hasPass && hasSmallCaptcha;
        })()`,
        returnByValue: true,
      });
      if (readyRes?.result?.value) break;
    }

    const captchaImageDataUrl = await captureCaptchaDataUrl(sendCdp);
    if (!captchaImageDataUrl) {
      throw new AppError('Gagal mengambil gambar CAPTCHA dari halaman login HSIS.', 500);
    }

    const timer = setTimeout(() => cleanupHeadlessSession(sessionId), timeoutMs);
    headlessSessions.set(sessionId, {
      id: sessionId,
      proc,
      ws,
      userDataDir,
      getCapturedToken: () => capturedToken,
      getCapturedCookie: () => capturedCookie,
      sendCdp,
      timer,
    });

    return {
      sessionId,
      captchaImageDataUrl,
      expiresInSeconds: Math.round(timeoutMs / 1000),
    };
  } catch (err) {
    try { ws?.close(); } catch { /* ignore */ }
    try { proc.kill(); } catch { /* ignore */ }
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch { /* ignore */ }
    throw err;
  }
}

/**
 * Submits the user-entered HSIS credentials & CAPTCHA code into the active
 * headless session and captures the resulting Bearer token & cookies.
 */
export async function submitHsisHeadlessLoginSession(
  sessionId: string,
  payload: { username: string; password: string; captchaCode: string }
): Promise<{ token: string; cookie?: string }> {
  const session = headlessSessions.get(sessionId);
  if (!session) {
    throw new AppError(
      'Sesi login HSIS sudah kedaluwarsa. Silakan klik "Muat CAPTCHA HSIS" ulang.',
      400
    );
  }

  try {
    const safeUser = JSON.stringify(payload.username);
    const safePass = JSON.stringify(payload.password);
    const safeCaptcha = JSON.stringify(payload.captchaCode);

    await session.sendCdp('Runtime.evaluate', {
      expression: `(() => {
        const setVal = (el, val) => {
          if (!el) return false;
          const proto = el.tagName === 'INPUT' ? HTMLInputElement.prototype : HTMLElement.prototype;
          const desc = Object.getOwnPropertyDescriptor(proto, 'value');
          if (desc && desc.set) desc.set.call(el, val);
          else el.value = val;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          return true;
        };
        const inputs = Array.from(document.querySelectorAll('input'));
        const userEl = inputs.find(i => /user|email|id|login/i.test((i.name || '') + (i.id || '') + (i.placeholder || '')) && i.type !== 'password')
          || inputs.find(i => i.type === 'text');
        const passEl = inputs.find(i => i.type === 'password');
        const capEl = inputs.find(i => /captcha|code|kode|security/i.test((i.name || '') + (i.id || '') + (i.placeholder || '')) && i !== userEl && i !== passEl)
          || inputs.find(i => i !== userEl && i !== passEl && i.type === 'text');

        setVal(userEl, ${safeUser});
        setVal(passEl, ${safePass});
        setVal(capEl, ${safeCaptcha});

        const btn = document.querySelector('button[type="submit"], input[type="submit"], button');
        if (btn) btn.click();
        else if (userEl && userEl.form) userEl.form.submit();
      })()`,
    });

    let token: string | null = null;
    let cookie: string | undefined = session.getCapturedCookie();

    for (let i = 0; i < 12; i++) {
      await new Promise((r) => setTimeout(r, 1200));

      token = session.getCapturedToken();
      if (!token) {
        const evalRes = await session.sendCdp('Runtime.evaluate', {
          expression: `(() => {
            const href = window.location.href || '';
            if (href.includes('/login')) return null;
            const keys = ['token', 'access_token', 'auth_token', 'jwt', 'hsis_token'];
            for (const k of keys) {
              const v = localStorage.getItem(k) || sessionStorage.getItem(k);
              if (v && v.length > 12) return v;
            }
            for (let j = 0; j < localStorage.length; j++) {
              const k = localStorage.key(j);
              const v = k ? localStorage.getItem(k) : null;
              if (v && v.startsWith('eyJ') && v.length > 30) return v;
            }
            return null;
          })()`,
          returnByValue: true,
        });
        const val = evalRes?.result?.value;
        if (typeof val === 'string' && val.trim().length > 12) {
          token = val.replace(/^Bearer\s+/i, '').trim();
        }
      }

      const cookieRes = await session.sendCdp('Network.getCookies', { urls: ['https://hsis.hni.net'] });
      const cookies = Array.isArray(cookieRes?.cookies) ? cookieRes.cookies : [];
      if (cookies.length > 0) {
        cookie = cookies.map((c: any) => `${c.name}=${c.value}`).join('; ');
      }

      if (token) break;
    }

    if (!token) {
      throw new AppError(
        'Login HSIS gagal atau CAPTCHA/Password tidak sesuai. Silakan muat ulang CAPTCHA dan coba lagi.',
        400
      );
    }

    return { token, cookie };
  } finally {
    cleanupHeadlessSession(sessionId);
  }
}
