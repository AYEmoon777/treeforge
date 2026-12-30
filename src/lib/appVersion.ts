export const APP_VERSION: string =
  (import.meta.env.VITE_APP_VERSION as string | undefined)?.trim() || 'v1.0.0';

export const UPDATE_SETTINGS_KEY = 'treeforge_update_settings_v1';

export interface UpdateSettings {
  repo: string; // e.g. "username/treeforge"
  autoCheck: boolean;
  lastCheckedAt: string | null;
}

export interface ReleaseInfo {
  tagName: string;
  name: string;
  body: string;
  publishedAt: string;
  htmlUrl: string;
  apkAsset: {
    name: string;
    size: number;
    downloadUrl: string;
  } | null;
  changelogAssetUrl: string | null;
}

export function loadUpdateSettings(): UpdateSettings {
  try {
    const raw = localStorage.getItem(UPDATE_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UpdateSettings>;
      return {
        repo: typeof parsed.repo === 'string' ? parsed.repo : '',
        autoCheck: typeof parsed.autoCheck === 'boolean' ? parsed.autoCheck : true,
        lastCheckedAt: typeof parsed.lastCheckedAt === 'string' ? parsed.lastCheckedAt : null,
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return {
    repo: '',
    autoCheck: true,
    lastCheckedAt: null,
  };
}

export function saveUpdateSettings(next: UpdateSettings): void {
  try {
    localStorage.setItem(UPDATE_SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage write errors
  }
}

export function isValidRepoFullName(value: string): boolean {
  const trimmed = value.trim();
  const parts = trimmed.split('/');
  if (parts.length !== 2) return false;
  return /^[A-Za-z0-9._-]+$/.test(parts[0]) && /^[A-Za-z0-9._-]+$/.test(parts[1]);
}

function parseVersionParts(version: string): number[] {
  const cleaned = version.trim().replace(/^v/i, '').split('-')[0];
  return cleaned
    .split('.')
    .map((p) => Number.parseInt(p, 10))
    .map((n) => (Number.isFinite(n) ? n : 0));
}

/**
 * Returns > 0 if `latest` is newer than `current`, 0 if equal, < 0 if older.
 */
export function compareVersions(current: string, latest: string): number {
  const a = parseVersionParts(current);
  const b = parseVersionParts(latest);
  const maxLen = Math.max(a.length, b.length, 3);
  for (let i = 0; i < maxLen; i += 1) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (bv !== av) return bv > av ? 1 : -1;
  }
  return 0;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function fetchLatestRelease(repoFullName: string): Promise<ReleaseInfo> {
  const repo = repoFullName.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, '');
  if (!isValidRepoFullName(repo)) {
    throw new Error('仓库格式无效，请输入 owner/repo（例如：yourname/treeforge）。');
  }

  const resp = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: {
      Accept: 'application/vnd.github+json',
    },
  });

  if (resp.status === 404) {
    throw new Error('未找到已发布的 Release（请确认仓库名称正确，且 GitHub Actions 已至少成功发布一次）。');
  }
  if (resp.status === 403) {
    throw new Error('GitHub API 请求达到匿名速率限制，请稍后再试。');
  }
  if (!resp.ok) {
    throw new Error(`检查更新失败（HTTP ${resp.status}）。`);
  }

  const data = (await resp.json()) as {
    tag_name?: string;
    name?: string;
    body?: string;
    published_at?: string;
    html_url?: string;
    assets?: Array<{
      name: string;
      size: number;
      browser_download_url: string;
    }>;
  };

  const assets = Array.isArray(data.assets) ? data.assets : [];
  const apk = assets.find((a) => a.name.toLowerCase().endsWith('.apk')) ?? null;
  const changelog = assets.find((a) => a.name.toLowerCase() === 'changelog.md') ?? null;

  return {
    tagName: data.tag_name || 'v0.0.0',
    name: data.name || data.tag_name || '最新版本',
    body: data.body || '暂无发布说明。',
    publishedAt: data.published_at || '',
    htmlUrl: data.html_url || `https://github.com/${repo}/releases`,
    apkAsset: apk
      ? {
          name: apk.name,
          size: apk.size,
          downloadUrl: apk.browser_download_url,
        }
      : null,
    changelogAssetUrl: changelog ? changelog.browser_download_url : null,
  };
}
