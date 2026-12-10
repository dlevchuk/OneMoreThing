import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

export async function waitForPagesArtifact({ env = process.env, fetcher = fetch, wait = delay, log = console.log } = {}) {
  const { GH_TOKEN, GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID,
    PAGES_ARTIFACT_ID: id, PAGES_ARTIFACT_NAME: name } = env;
  if (!GH_TOKEN || !GITHUB_API_URL || !/^[\w.-]+\/[\w.-]+$/.test(GITHUB_REPOSITORY ?? '') ||
      !/^\d+$/.test(GITHUB_RUN_ID ?? '') || !/^\d+$/.test(id ?? '') || !/^github-pages-\d+$/.test(name ?? '')) {
    throw new Error('Pages artifact wait requires a workflow and a valid uploaded artifact');
  }
  const url = new URL(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}/artifacts`);
  url.searchParams.set('name', name);
  for (const backoff of [0, 2000, 4000, 8000, 12000, 15000, 15000, 15000]) {
    if (backoff) await wait(backoff);
    let response;
    try {
      response = await fetcher(url, {
        headers: { Authorization: `Bearer ${GH_TOKEN}`, Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(5000)
      });
    } catch {
      continue;
    }
    if (response.ok) {
      const { artifacts } = await response.json();
      if (artifacts.some(artifact => String(artifact.id) === id && artifact.name === name && !artifact.expired)) {
        log(`Pages artifact ${name} is available`);
        return;
      }
    } else if (response.status < 500) {
      throw new Error(`Pages artifact listing failed (HTTP ${response.status}); deployment stopped`);
    }
  }
  throw new Error(`Pages artifact ${name} did not become visible; deployment stopped`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await waitForPagesArtifact();
}
