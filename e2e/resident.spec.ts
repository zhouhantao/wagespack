import { expect, test, type Page } from '@playwright/test';

async function panel(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('wagespark.welcomed', 'true');
    const calls: string[] = [];
    const listeners: Record<string, (event: { payload: boolean }) => void> = {};
    Object.assign(window, {
      calls, listeners,
      __TAURI__: {
        core: { invoke: async (cmd: string, args: unknown) => { calls.push(JSON.stringify([cmd, args])); } },
        event: { listen: async (name: string, cb: typeof listeners[string]) => {
          listeners[name] = cb;
          return () => { delete listeners[name]; };
        } }
      }
    });
  });
  await page.goto('/?surface=panel');
  await page.waitForFunction(() => (window as any).calls.some((c: string) => c.includes('"desktop_ready"')));
  await page.evaluate(() => (window as any).listeners['panel-visible']({ payload: true }));
}

test('native settings on first open, saved flags contain no salary or schedule', async ({ page }) => {
  await panel(page);
  await page.evaluate(() => (window as any).listeners['show-settings']({ payload: true }));
  await page.getByLabel('薪资金额').fill('654321.11');
  await expect(page.getByText('轻量模式', { exact: true })).toBeVisible();
  await page.getByLabel('空闲时显示收入').check();
  await expect(page.getByText('实时模式', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '保存', exact: true }).click();
  const calls = await page.evaluate(() => (window as any).calls as string[]);
  expect(calls.join()).not.toContain('654321');
  expect(calls.join()).not.toContain('breakStart');
  expect(calls.some(c => c.includes('sync_pet') && c.includes('"live":true'))).toBe(true);
  expect(calls.some(c => c.includes('editor_open') && c.includes('"editing":false'))).toBe(true);
});

test('tap the forest portrait through all 10 moves and stop after the final one', async ({ page }) => {
  await panel(page);
  const play = page.getByRole('button', { name: '来个动作' });
  const seen = new Set<string>();
  for (let i=0; i<10; i++) {
    await play.click();
    seen.add((await play.getAttribute('data-action')) ?? '');
  }
  expect(seen.size).toBe(10);
  expect(seen.has('茶歇')).toBeTruthy();
  await expect(play).toHaveAttribute('data-action', '');
});

test('reducing motion is applied in a running window', async ({ page }) => {
  await panel(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('main')).toHaveClass(/reduce-motion/);
  await page.getByRole('button', { name: '来个动作' }).click();
  await expect(page.locator('.motion-badge')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('main')).not.toHaveClass(/reduce-motion/);
});

test('retains an unfinished settings form across a native hide and reveal', async ({ page }) => {
  await panel(page);
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const field = page.getByLabel('薪资金额');
  await field.fill('23000');
  await page.getByRole('button', { name: '收起面板' }).click();
  await page.evaluate(() => {
    const fire = (window as any).listeners['panel-visible'];
    fire({payload: false}); fire({payload: true});
  });
  await expect(field).toHaveValue('23000');
  expect(await page.evaluate(() => localStorage.getItem('wagespark.versions'))).toBeNull();
});

test('quick hide masks the dashboard immediately, survives reload and preserves other options', async ({ page }) => {
  await panel(page);
  await page.evaluate(() => localStorage.setItem('wagespark.prefs', JSON.stringify({ topmost: false })));
  await page.getByRole('button', { name: '隐藏金额' }).click({ timeout: 3000 });
  await expect(page.locator('.earnings h1')).toContainText('••••');
  await expect(page.locator('.rate-details')).not.toContainText('￥');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('wagespark.prefs')!));
  expect(saved).toMatchObject({ topmost: false, private: true });
  await page.reload();
  await expect(page.locator('.earnings h1')).toContainText('••••');
  await page.getByRole('button', { name: '显示金额' }).click();
  await expect(page.locator('.earnings h1')).toContainText('￥0.00');
});

test('a failed quick-hide write keeps amounts masked locally and reports the error', async ({ page }) => {
  await panel(page);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
  });
  await page.getByRole('button', { name: '隐藏金额' }).click({ timeout: 3000 });
  await expect(page.locator('.earnings h1')).toContainText('••••');
  await expect(page.getByRole('alert')).toBeVisible();
});
