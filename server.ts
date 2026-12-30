import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import { createServer as createViteServer } from 'vite';
import { getGeminiClient } from './server/geminiClient.ts';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteSessionToken,
  getRedirectUri,
  getSessionToken,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveSessionToken,
} from './server/oauthHelpers.ts';

const GITHUB_AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
const GITHUB_TOKEN_URL = 'https://github.com/login/oauth/access_token';
const GITHUB_API_BASE = 'https://api.github.com';
const GITHUB_SCOPE = 'repo read:user';

const app = express();
// Nginx terminates TLS and forwards X-Forwarded-Proto: https.
app.set('trust proxy', 1);
app.use(express.json({ limit: '4mb' }));
app.use(cookieParser());

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

function isSafeRepoPath(filePath: string): boolean {
  if (!filePath || typeof filePath !== 'string') return false;
  if (filePath.startsWith('/') || filePath.includes('\\') || filePath.includes('\0')) return false;
  const segments = filePath.split('/');
  if (segments.some((s) => !s || s === '.' || s === '..' || s === '.git')) return false;
  return filePath.length <= 240;
}

function isSafeGitSegment(value: string): boolean {
  return /^[A-Za-z0-9._-]+$/.test(value) && value !== '.' && value !== '..' && !value.includes('..');
}

// ---------- GitHub OAuth Routes ----------

app.get('/api/auth/url', (_req, res) => {
  const clientId = process.env['GITHUB_CLIENT_ID'];
  if (!clientId) {
    res.status(400).json({
      error: '尚未配置 GITHUB_CLIENT_ID，请在 Settings > Secrets 中添加 GitHub OAuth App 凭据。',
    });
    return;
  }

  const { state, nonce } = createOAuthState();
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri('/auth/callback'),
    response_type: 'code',
    scope: GITHUB_SCOPE,
    state,
  });
  res.json({ url: `${GITHUB_AUTHORIZE_URL}?${params.toString()}` });
});

app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  if (error || !code || !consumeOAuthState(state, stateNonce)) {
    res.status(400).type('html').send(renderOAuthCallbackHtml(false, error || 'Invalid OAuth state'));
    return;
  }

  try {
    const tokenResp = await fetch(GITHUB_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: process.env['GITHUB_CLIENT_ID'] || '',
        client_secret: process.env['GITHUB_CLIENT_SECRET'] || '',
        code,
        redirect_uri: getRedirectUri('/auth/callback'),
      }),
    });

    const tokenData = (await tokenResp.json()) as { access_token?: string; error?: string; error_description?: string };
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
    }

    const sessionId = crypto.randomBytes(32).toString('hex');
    saveSessionToken(sessionId, tokenData.access_token);
    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error('GitHub OAuth callback error:', err);
    res.status(500).type('html').send(renderOAuthCallbackHtml(false, 'GitHub token exchange failed'));
  }
});

app.get('/api/auth/status', async (req, res) => {
  const configured = Boolean(process.env['GITHUB_CLIENT_ID'] && process.env['GITHUB_CLIENT_SECRET']);
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = getSessionToken(sid);
  if (!token) {
    res.json({ connected: false, configured });
    return;
  }

  try {
    const userResp = await fetch(`${GITHUB_API_BASE}/user`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'TreeForge-Studio',
      },
    });
    if (!userResp.ok) {
      deleteSessionToken(sid);
      res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
      res.json({ connected: false, configured });
      return;
    }
    const user = (await userResp.json()) as {
      login: string;
      name: string | null;
      avatar_url: string;
      html_url: string;
    };
    res.json({
      connected: true,
      configured,
      user: {
        login: user.login,
        name: user.name,
        avatar_url: user.avatar_url,
        html_url: user.html_url,
      },
    });
  } catch {
    res.json({ connected: false, configured });
  }
});

app.post('/api/auth/logout', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  deleteSessionToken(sid);
  res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.json({ ok: true });
});

// ---------- GitHub Repository List & Atomic Multi-File Sync ----------

app.get('/api/github/repos', async (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = getSessionToken(sid);
  if (!token) {
    res.status(401).json({ error: '请先连接 GitHub 账号。' });
    return;
  }

  try {
    const reposResp = await fetch(`${GITHUB_API_BASE}/user/repos?sort=updated&per_page=50`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'TreeForge-Studio',
      },
    });
    if (!reposResp.ok) {
      const errText = await reposResp.text();
      res.status(reposResp.status).json({ error: `读取仓库列表失败: ${errText.slice(0, 200)}` });
      return;
    }
    const repos = (await reposResp.json()) as Array<{
      id: number;
      name: string;
      full_name: string;
      private: boolean;
      default_branch: string;
      html_url: string;
    }>;
    res.json({
      repos: repos.map((r) => ({
        id: r.id,
        name: r.name,
        full_name: r.full_name,
        private: r.private,
        default_branch: r.default_branch,
        html_url: r.html_url,
      })),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'GitHub 请求失败' });
  }
});

interface SyncFileInput {
  path: string;
  content: string;
}

app.post('/api/github/sync', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = getSessionToken(sid);
  if (!token) {
    res.status(401).json({ error: '请先连接 GitHub 账号后再同步。' });
    return;
  }

  const body = req.body as {
    mode?: 'create' | 'existing';
    repoName?: string;
    existingFullName?: string;
    branch?: string;
    isPrivate?: boolean;
    commitMessage?: string;
    description?: string;
    files?: SyncFileInput[];
  };

  const files = Array.isArray(body.files) ? body.files : [];
  if (files.length === 0 || files.length > 80) {
    res.status(400).json({ error: '文件数量必须在 1 到 80 之间。' });
    return;
  }
  for (const f of files) {
    if (!isSafeRepoPath(f.path) || typeof f.content !== 'string' || f.content.length > 500_000) {
      res.status(400).json({ error: `包含非法或过大的文件路径: ${String(f.path)}` });
      return;
    }
  }

  const branch = (body.branch || 'main').trim();
  if (!isSafeGitSegment(branch)) {
    res.status(400).json({ error: '分支名称包含不支持的字符。' });
    return;
  }
  const commitMessage = (body.commitMessage || 'chore: generate device tree and vendor scaffolding').trim().slice(0, 200);

  const ghHeaders = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'User-Agent': 'TreeForge-Studio',
  };

  try {
    let owner = '';
    let repo = '';
    let repoHtmlUrl = '';

    if (body.mode === 'create') {
      const repoName = (body.repoName || '').trim();
      if (!isSafeGitSegment(repoName)) {
        res.status(400).json({ error: '仓库名称仅支持字母、数字、点、短横线和下划线。' });
        return;
      }
      const createResp = await fetch(`${GITHUB_API_BASE}/user/repos`, {
        method: 'POST',
        headers: ghHeaders,
        body: JSON.stringify({
          name: repoName,
          description: (body.description || 'Android device tree and vendor configuration').slice(0, 240),
          private: Boolean(body.isPrivate),
          auto_init: true,
        }),
      });
      const createData = (await createResp.json()) as {
        name?: string;
        owner?: { login: string };
        html_url?: string;
        default_branch?: string;
        message?: string;
      };
      if (!createResp.ok || !createData.name || !createData.owner?.login) {
        res.status(createResp.status).json({ error: createData.message || '创建 GitHub 仓库失败。' });
        return;
      }
      owner = createData.owner.login;
      repo = createData.name;
      repoHtmlUrl = createData.html_url || `https://github.com/${owner}/${repo}`;
      // Wait briefly for GitHub auto_init commit propagation
      await new Promise((r) => setTimeout(r, 1200));
    } else {
      const fullName = (body.existingFullName || '').trim();
      const parts = fullName.split('/');
      if (parts.length !== 2 || !isSafeGitSegment(parts[0]) || !isSafeGitSegment(parts[1])) {
        res.status(400).json({ error: '请选择有效的 GitHub 仓库。' });
        return;
      }
      owner = parts[0];
      repo = parts[1];
      repoHtmlUrl = `https://github.com/${owner}/${repo}`;
    }

    // Resolve base ref (branch or repo default_branch)
    const repoMetaResp = await fetch(`${GITHUB_API_BASE}/repos/${owner}/${repo}`, { headers: ghHeaders });
    if (!repoMetaResp.ok) {
      res.status(repoMetaResp.status).json({ error: '无法读取目标仓库信息。' });
      return;
    }
    const repoMeta = (await repoMetaResp.json()) as { default_branch: string; html_url: string };
    repoHtmlUrl = repoMeta.html_url || repoHtmlUrl;

    let branchExists = false;
    let baseCommitSha = '';
    const refResp = await fetch(`${GITHUB_API_BASE}/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(branch)}`, {
      headers: ghHeaders,
    });
    if (refResp.ok) {
      const refData = (await refResp.json()) as { object?: { sha: string } };
      baseCommitSha = refData.object?.sha || '';
      branchExists = Boolean(baseCommitSha);
    } else {
      const defaultRefResp = await fetch(
        `${GITHUB_API_BASE}/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(repoMeta.default_branch)}`,
        { headers: ghHeaders },
      );
      if (defaultRefResp.ok) {
        const defaultRefData = (await defaultRefResp.json()) as { object?: { sha: string } };
        baseCommitSha = defaultRefData.object?.sha || '';
      }
    }

    if (!baseCommitSha) {
      // Empty repo fallback: initialize README via Contents API
      const initResp = await fetch(`${GITHUB_API_BASE}/repos/${owner}/${repo}/contents/README.md`, {
        method: 'PUT',
        headers: ghHeaders,
        body: JSON.stringify({
          message: 'chore: initialize repository',
          content: Buffer.from(`# ${repo}\n\nAndroid device tree & vendor workspace.\n`, 'utf8').toString('base64'),
          branch: repoMeta.default_branch || 'main',
        }),
      });
      if (!initResp.ok) {
        res.status(500).json({ error: '初始化空仓库失败，请手动创建一个初始提交后重试。' });
        return;
      }
      const initData = (await initResp.json()) as { commit?: { sha: string } };
      baseCommitSha = initData.commit?.sha || '';
    }

    const baseCommitResp = await fetch(`${GITHUB_API_BASE}/repos/${owner}/${repo}/git/commits/${baseCommitSha}`, {
      headers: ghHeaders,
    });
    if (!baseCommitResp.ok) {
      res.status(500).json({ error: '读取基线 Commit 失败。' });
      return;
    }
    const baseCommit = (await baseCommitResp.json()) as { tree?: { sha: string } };

    // Create blobs and assemble tree
    const treeEntries: Array<{ path: string; mode: string; type: string; sha: string }> = [];
    for (const file of files) {
      const blobResp = await fetch(`${GITHUB_API_BASE}/repos/${owner}/${repo}/git/blobs`, {
        method: 'POST',
        headers: ghHeaders,
        body: JSON.stringify({
          content: file.content,
          encoding: 'utf-8',
        }),
      });
      if (!blobResp.ok) {
        const errBody = await blobResp.text();
        res.status(500).json({ error: `创建文件对象失败 (${file.path}): ${errBody.slice(0, 160)}` });
        return;
      }
      const blobData = (await blobResp.json()) as { sha: string };
      treeEntries.push({
        path: file.path,
        mode: file.path.endsWith('.sh') ? '100755' : '100644',
        type: 'blob',
        sha: blobData.sha,
      });
    }

    const treeResp = await fetch(`${GITHUB_API_BASE}/repos/${owner}/${repo}/git/trees`, {
      method: 'POST',
      headers: ghHeaders,
      body: JSON.stringify({
        base_tree: baseCommit.tree?.sha,
        tree: treeEntries,
      }),
    });
    if (!treeResp.ok) {
      const errBody = await treeResp.text();
      res.status(500).json({ error: `创建 Git Tree 失败: ${errBody.slice(0, 200)}` });
      return;
    }
    const treeData = (await treeResp.json()) as { sha: string };

    const commitResp = await fetch(`${GITHUB_API_BASE}/repos/${owner}/${repo}/git/commits`, {
      method: 'POST',
      headers: ghHeaders,
      body: JSON.stringify({
        message: commitMessage,
        tree: treeData.sha,
        parents: [baseCommitSha],
      }),
    });
    if (!commitResp.ok) {
      const errBody = await commitResp.text();
      res.status(500).json({ error: `创建 Commit 失败: ${errBody.slice(0, 200)}` });
      return;
    }
    const commitData = (await commitResp.json()) as { sha: string; html_url?: string };

    if (branchExists) {
      const updateRefResp = await fetch(
        `${GITHUB_API_BASE}/repos/${owner}/${repo}/git/refs/heads/${encodeURIComponent(branch)}`,
        {
          method: 'PATCH',
          headers: ghHeaders,
          body: JSON.stringify({ sha: commitData.sha, force: false }),
        },
      );
      if (!updateRefResp.ok) {
        const errBody = await updateRefResp.text();
        res.status(500).json({ error: `更新分支引用失败: ${errBody.slice(0, 200)}` });
        return;
      }
    } else {
      const createRefResp = await fetch(`${GITHUB_API_BASE}/repos/${owner}/${repo}/git/refs`, {
        method: 'POST',
        headers: ghHeaders,
        body: JSON.stringify({
          ref: `refs/heads/${branch}`,
          sha: commitData.sha,
        }),
      });
      if (!createRefResp.ok) {
        const errBody = await createRefResp.text();
        res.status(500).json({ error: `创建分支失败: ${errBody.slice(0, 200)}` });
        return;
      }
    }

    res.json({
      ok: true,
      repoUrl: repoHtmlUrl,
      commitUrl: commitData.html_url || `${repoHtmlUrl}/commit/${commitData.sha}`,
      commitSha: commitData.sha,
      branch,
      filesPushed: treeEntries.length,
    });
  } catch (err) {
    console.error('GitHub sync error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : '同步至 GitHub 失败' });
  }
});

// ---------- AI Hardware Probe Parser ----------

app.post('/api/probe/analyze', async (req, res) => {
  const { rawText } = req.body as { rawText?: string };
  if (!rawText || typeof rawText !== 'string' || rawText.trim().length < 10) {
    res.status(400).json({ error: '请粘贴至少 10 个字符的 adb shell / getprop / build.prop 硬件探测输出。' });
    return;
  }

  const trimmed = rawText.slice(0, 35_000);
  try {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      system_instruction:
        'You are an Android platform bring-up engineer. Extract accurate hardware and software specifications from raw adb shell, getprop, build.prop, /proc/cpuinfo, /proc/meminfo, uname, wm size, or partition outputs. Never fabricate exact unknown values—use concise technical unknowns like "待确认" or sensible platform standards flagged in notes. Respond strictly in JSON matching the requested schema. Keep notes and descriptions in Simplified Chinese.',
      input: `Parse the following raw Android device probe output into structured hardware/software fields:\n\n${trimmed}`,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            brand: { type: 'string' },
            manufacturer: { type: 'string' },
            model: { type: 'string' },
            codename: { type: 'string' },
            soc: { type: 'string' },
            platform: { type: 'string' },
            board: { type: 'string' },
            architecture: { type: 'string', enum: ['arm64', 'arm', 'x86_64'] },
            cpuTopology: { type: 'string' },
            gpu: { type: 'string' },
            ramGb: { type: 'string' },
            storageType: { type: 'string' },
            displaySize: { type: 'string' },
            resolution: { type: 'string' },
            densityDpi: { type: 'integer' },
            batteryMah: { type: 'integer' },
            launchAndroid: { type: 'string' },
            launchApi: { type: 'integer' },
            currentAndroid: { type: 'string' },
            kernelVersion: { type: 'string' },
            partitionScheme: {
              type: 'string',
              enum: ['non-ab-legacy', 'a-only-system-as-root', 'ab-legacy', 'ab-dynamic'],
            },
            vndkVersion: { type: 'string' },
            hasNotch: { type: 'boolean' },
            fingerprintType: { type: 'string' },
            cameraHint: { type: 'string' },
            encryptionType: { type: 'string', enum: ['fbe', 'fde', 'fbe-v2'] },
            avbSupport: { type: 'string', enum: ['none', 'avb-stock-only', 'avb-custom-key'] },
            notes: { type: 'string' },
          },
          required: [
            'brand',
            'manufacturer',
            'model',
            'codename',
            'soc',
            'platform',
            'board',
            'architecture',
            'resolution',
            'densityDpi',
            'launchAndroid',
            'launchApi',
            'currentAndroid',
            'kernelVersion',
            'partitionScheme',
            'vndkVersion',
            'encryptionType',
            'avbSupport',
            'notes',
          ],
        },
      },
    });

    const jsonText = interaction.output_text?.trim();
    if (!jsonText) {
      res.status(502).json({ error: '分析服务未返回有效结果，请稍后重试。' });
      return;
    }
    const parsed = JSON.parse(jsonText);
    res.json({ profile: parsed });
  } catch (err) {
    console.error('Probe analyze error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : '解析设备配置时出错，请检查 API 配置后重试。',
    });
  }
});

// ---------- AI Deep Device Tree & Vendor Generator ----------

app.post('/api/generate/tree', async (req, res) => {
  const { device, rom, androidVersion, optimizations } = req.body as {
    device?: Record<string, unknown>;
    rom?: Record<string, unknown>;
    androidVersion?: Record<string, unknown>;
    optimizations?: Record<string, boolean>;
  };

  if (!device || !rom || !androidVersion) {
    res.status(400).json({ error: '缺少设备配置、Custom ROM 或 Android 版本参数。' });
    return;
  }

  try {
    const ai = getGeminiClient();
    const prompt = [
      'Generate a realistic, clean, well-commented Android Device Tree & Vendor makefile scaffold tailored to this exact target:',
      `Device Profile: ${JSON.stringify(device)}`,
      `Target Custom ROM: ${JSON.stringify(rom)}`,
      `Target Android Version: ${JSON.stringify(androidVersion)}`,
      `Optimization Toggles: ${JSON.stringify(optimizations || {})}`,
      '',
      'Generate these files with authentic paths using device.brand.toLowerCase() and device.codename.toLowerCase():',
      '1. device/<brand>/<codename>/AndroidProducts.mk',
      '2. device/<brand>/<codename>/<rom.makefilePrefix>_<codename>.mk',
      '3. device/<brand>/<codename>/BoardConfig.mk',
      '4. device/<brand>/<codename>/device.mk',
      '5. device/<brand>/<codename>/system.prop',
      '6. device/<brand>/<codename>/vendor.prop',
      '7. device/<brand>/<codename>/proprietary-files.txt (starter list for this SoC/device, clearly marked that proprietary binaries must be extracted from stock firmware or existing vendor tree)',
      '8. device/<brand>/<codename>/extract-files.sh',
      '9. vendor/<brand>/<codename>/<codename>-vendor.mk',
      '10. vendor/<brand>/<codename>/BoardConfigVendor.mk',
      '11. local_manifests/roomservice.xml',
      '12. build_<codename>.sh',
      '13. PORTING_AUDIT.md (honest risk checklist in Simplified Chinese covering launch-to-target Android gap, kernel/eBPF/AIDL HAL migration, AVB/bootloader caveats, thermal/battery/zRAM safe tuning)',
      '',
      'Be technically honest: do NOT claim proprietary blobs are included, do NOT invent 100x performance claims, and explicitly warn about any real compatibility gap (for example GrapheneOS on non-Pixel hardware, or Android 8.1 Oreo launch devices jumping to Android 14/15/16). Keep summary, warnings, optimizations, and file descriptions in Simplified Chinese.',
    ].join('\n');

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      system_instruction:
        'You are a senior Android ROM bring-up engineer who maintains device trees, vendor makefiles, and kernel tuning configs. Produce syntactically sound AOSP/LineageOS-compatible Makefiles, props, shell scripts, XML manifests, and candid engineering audits. Always output valid JSON matching the schema.',
      input: prompt,
      generation_config: { thinking_level: 'medium' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            warnings: { type: 'array', items: { type: 'string' } },
            optimizations: { type: 'array', items: { type: 'string' } },
            files: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  path: { type: 'string' },
                  content: { type: 'string' },
                  description: { type: 'string' },
                  group: { type: 'string', enum: ['device', 'vendor', 'manifest', 'scripts'] },
                },
                required: ['path', 'content', 'description', 'group'],
              },
            },
          },
          required: ['summary', 'warnings', 'optimizations', 'files'],
        },
      },
    });

    const jsonText = interaction.output_text?.trim();
    if (!jsonText) {
      res.status(502).json({ error: 'AI 生成服务未返回有效内容，请稍后重试。' });
      return;
    }
    const parsed = JSON.parse(jsonText);
    res.json({
      ...parsed,
      mode: 'ai',
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('AI tree generation error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'AI 生成设备树失败，请稍后重试或切换为标准模板生成。',
    });
  }
});

// ---------- AI Kernel Upgrade & Backport Planner ----------

app.post('/api/kernel/generate', async (req, res) => {
  const { device, rom, androidVersion, strategy, features } = req.body as {
    device?: Record<string, unknown>;
    rom?: Record<string, unknown>;
    androidVersion?: Record<string, unknown>;
    strategy?: string;
    features?: Record<string, boolean>;
  };

  if (!device || !rom || !androidVersion || !strategy) {
    res.status(400).json({ error: '缺少设备参数、目标 ROM、Android 版本或升级路线。' });
    return;
  }

  const allowedStrategies = new Set(['backport-lts', 'caf-bump-414-419', 'mainline-research']);
  if (!allowedStrategies.has(strategy)) {
    res.status(400).json({ error: '不支持的内核升级路线。' });
    return;
  }

  try {
    const ai = getGeminiClient();
    const prompt = [
      'Produce an accurate, technically candid Android Linux kernel upgrade plan & starter file kit tailored to:',
      `Device: ${JSON.stringify(device)}`,
      `Target ROM: ${JSON.stringify(rom)}`,
      `Target Android Version: ${JSON.stringify(androidVersion)}`,
      `Chosen Upgrade Strategy: ${strategy}`,
      `Requested Kernel Features: ${JSON.stringify(features || {})}`,
      '',
      'Be honest about real-world Qualcomm/Android constraints: upgrading a 4.9 kernel to 4.14/4.19 or 5.x/6.x does NOT magically eliminate HAL work — proprietary camera/GPU/modem/Wi-Fi blobs depend on downstream ABIs and DTS bindings. Explain clearly what works vs breaks.',
      '',
      'Generate these files under kernel_upgrade/ with group "kernel":',
      '1. kernel_upgrade/KERNEL_MIGRATION_PLAN.md',
      '2. kernel_upgrade/defconfig_overlay.fragment (valid CONFIG_* lines for merge_config.sh)',
      '3. kernel_upgrade/check_kernel_compat.sh (executable bash checker)',
      '4. kernel_upgrade/build_kernel_clang.sh (Clang cross-compile script)',
      '5. kernel_upgrade/BoardConfig_kernel.mk.snippet',
      '6. kernel_upgrade/backport_checklist.sh',
      '',
      'Write all explanatory prose (feasibilityNote, halImpactNote, steps, warnings, file descriptions) in Simplified Chinese.',
    ].join('\n');

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      system_instruction:
        'You are a veteran Android Linux kernel maintainer specializing in Qualcomm Snapdragon platforms (SDM710, SDM845, etc.), eBPF/cgroup backports, LTS merges, and Treble/HAL compatibility. Output strictly valid JSON matching the schema.',
      input: prompt,
      generation_config: { thinking_level: 'medium' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            targetKernelHint: { type: 'string' },
            feasibilityNote: { type: 'string' },
            halImpactNote: { type: 'string' },
            steps: { type: 'array', items: { type: 'string' } },
            warnings: { type: 'array', items: { type: 'string' } },
            files: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  path: { type: 'string' },
                  content: { type: 'string' },
                  description: { type: 'string' },
                  group: { type: 'string', enum: ['kernel'] },
                },
                required: ['path', 'content', 'description', 'group'],
              },
            },
          },
          required: ['targetKernelHint', 'feasibilityNote', 'halImpactNote', 'steps', 'warnings', 'files'],
        },
      },
    });

    const jsonText = interaction.output_text?.trim();
    if (!jsonText) {
      res.status(502).json({ error: 'AI 内核规划服务未返回有效结果，请稍后重试。' });
      return;
    }
    const parsed = JSON.parse(jsonText);
    res.json({
      ...parsed,
      strategy,
      mode: 'ai',
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('AI kernel plan error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'AI 生成内核升级方案失败，请稍后重试或使用标准模板生成。',
    });
  }
});

// ---------- Dev / Prod Static Serving ----------

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`TreeForge server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
