import { test } from 'node:test';
import assert from 'node:assert/strict';
import { waitForPagesArtifact } from '../scripts/wait-for-pages-artifact.mjs';

const env = { GH_TOKEN: 'test-token', GITHUB_API_URL: 'https://api.github.test', GITHUB_REPOSITORY: 'owner/repo',
  GITHUB_RUN_ID: '123', PAGES_ARTIFACT_ID: '456', PAGES_ARTIFACT_NAME: 'github-pages-2' };
const artifact = { id: 456, name: 'github-pages-2', expired: false };
const result = (...artifacts) => Response.json({ artifacts });

test('Pages waits for the exact unexpired upload from the current attempt', async () => {
  const waits = [];
  const replies = [result(), result({ ...artifact, id: 455 }, { ...artifact, expired: true }), result(artifact)];
  await waitForPagesArtifact({ env, wait: async ms => waits.push(ms), log: () => {},
    fetcher: async (url, options) => {
      assert.equal(url.pathname, '/repos/owner/repo/actions/runs/123/artifacts');
      assert.equal(url.searchParams.get('name'), 'github-pages-2');
      assert.equal(options.headers.Authorization, 'Bearer test-token');
      return replies.shift();
    },
  });
  assert.deepEqual(waits, [2000, 4000]);
  assert.equal(replies.length, 0);
});

test('transient listing errors are bounded and a persistent absence fails closed', async () => {
  let calls = 0;
  await assert.rejects(waitForPagesArtifact({ env, wait: async () => {}, log: () => {},
    fetcher: async () => {
      if (++calls === 1) throw new Error('temporary network error');
      if (calls === 2) return new Response(null, { status: 503 });
      return result({ ...artifact, name: 'github-pages-1' });
    },
  }), /did not become visible/);
  assert.equal(calls, 8);
});

test('missing process inputs and auth failure never proceed or retry', async () => {
  let calls = 0;
  const fetcher = async () => { calls++; return new Response(null, { status: 403 }); };
  await assert.rejects(waitForPagesArtifact({ env: { ...env, PAGES_ARTIFACT_ID: '' }, fetcher }), /valid uploaded artifact/);
  await assert.rejects(waitForPagesArtifact({ env, fetcher }), /HTTP 403/);
  assert.equal(calls, 1);
});
