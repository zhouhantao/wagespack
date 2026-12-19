import { expect, test, type Page } from '@playwright/test';

const banner = (page: Page) => page.getByRole('status', { name: '下班提醒' });
const lastEnd = (page: Page) => page.evaluate(() => localStorage.getItem('wagespark.lastShiftEnd'));

async function startClock(page: Page, time: string) {
  const at = Date.parse(time);
  await page.clock.install({ time: new Date(at - 60_000) });
  await page.clock.pauseAt(new Date(at));
}

test('the reminder is opt-in and appears once even in private mini mode after a clock rollback', async ({ page }) => {
  const before = '2026-11-02T17:59:57+08:00';
  await startClock(page, before);
  await page.goto('/');
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
  await click('跳过');
  await click('桌宠信息');
  await click('设置');
  const enabled = page.getByRole('checkbox', { name: '下班提醒' });
  await expect(enabled).not.toBeChecked();
  await page.getByRole('combobox', { name: '时区' }).selectOption('Asia/Shanghai');
  await enabled.check();
  await page.getByLabel('金额迷你模式').check();
  await page.getByLabel('隐藏金额').check();
  await click('保存');
  await page.keyboard.press('Escape');
  await page.clock.runFor(2000);
  await expect(banner(page)).toHaveCount(0);
  await page.clock.runFor(1500);
  await expect(banner(page)).toHaveText('到点下班啦！');
  expect(await lastEnd(page)).toBe(String(Date.parse('2026-11-02T18:00:00+08:00')));
  await page.clock.runFor(11_000);
  await expect(banner(page)).toHaveCount(0);
  await page.clock.setSystemTime(new Date(before));
  await page.clock.runFor(4000);
  await expect(banner(page)).toHaveCount(0);
  await page.clock.setSystemTime(new Date(before));
  await page.reload();
  await page.clock.runFor(4000);
  await expect(banner(page)).toHaveCount(0);
  await click('桌宠信息');
  await click('设置');
  await expect(enabled).toBeChecked();
});

test('an overnight shift only reminds at its end, including when the next day has no shift', async ({ page }) => {
  await startClock(page, '2026-11-02T23:59:58+08:00');
  await page.addInitScript(() => {
    localStorage.setItem('wagespark.welcomed', 'true');
    localStorage.setItem('wagespark.prefs', JSON.stringify({ shiftReminder: true, idleChat: false }));
    localStorage.setItem('wagespark.schedule', JSON.stringify({
      zone: 'Asia/Shanghai', start: '22:00', end: '06:00', breakStart: '', breakEnd: '',
      rate: '100', basis: 'day', days: [1], exceptions: {}
    }));
  });
  await page.goto('/');
  await page.clock.runFor(4000);
  expect(await lastEnd(page)).toBeNull();
  await page.clock.setSystemTime(new Date('2026-11-03T05:59:58+08:00'));
  await page.clock.runFor(3500);
  await expect(banner(page)).toBeVisible();
  expect(await lastEnd(page)).toBe(String(Date.parse('2026-11-03T06:00:00+08:00')));
});

test('two visible copies share the reminder and neither replays a missed shift', async ({ page, context }) => {
  const other = await context.newPage();
  const pages = [page, other];
  for (const tab of pages) {
    await startClock(tab, '2026-11-02T17:59:58+08:00');
    await tab.addInitScript(() => {
      // Model two simultaneously visible browser windows, regardless of headless tab focus.
      Object.defineProperty(document, 'hidden', { value: false });
      localStorage.setItem('wagespark.welcomed', 'true');
      localStorage.setItem('wagespark.prefs', JSON.stringify({ shiftReminder: true, idleChat: false }));
      localStorage.setItem('wagespark.schedule', JSON.stringify({
        zone: 'Asia/Shanghai', start: '09:00', end: '18:00', breakStart: '', breakEnd: '',
        rate: '0', basis: 'hour', days: [1, 2, 3], exceptions: {}
      }));
    });
    await tab.goto('/');
  }
  const advance = (ms: number) => Promise.all(pages.map(tab => tab.clock.runFor(ms)));
  const count = async () => (await banner(page).count()) + (await banner(other).count());
  await advance(3000);
  await expect.poll(count).toBe(1);
  await advance(12_000);
  expect(await count()).toBe(0);
  const first = String(Date.parse('2026-11-02T18:00:00+08:00'));
  expect(await lastEnd(page)).toBe(first);
  await Promise.all(pages.map(tab => tab.clock.setSystemTime(new Date('2026-11-03T18:02:00+08:00'))));
  await advance(2000);
  expect(await count()).toBe(0);
  expect(await lastEnd(page)).toBe(first);
});

test('a hidden Windows pet skips the shift even when WebView2 reports a visible document', async ({ page }) => {
  await startClock(page, '2026-11-02T17:59:58+08:00');
  await page.addInitScript(() => {
    // WebView2 can keep document.hidden false after the Tauri window is hidden.
    Object.defineProperty(document, 'hidden', { value: false });
    Object.assign(window, { __TAURI__: {
      core: { invoke: async () => {} },
      event: { listen: async () => () => {} },
      window: { getCurrentWindow: () => ({ isVisible: async () => document.body.dataset.shown === 'yes' }) }
    } });
    localStorage.setItem('wagespark.prefs', JSON.stringify({ shiftReminder: true, idleChat: false }));
    localStorage.setItem('wagespark.schedule', JSON.stringify({
      zone: 'Asia/Shanghai', start: '09:00', end: '18:00', breakStart: '', breakEnd: '',
      rate: '0', basis: 'hour', days: [1, 2], exceptions: {}
    }));
  });
  await page.goto('/?surface=pet');
  await expect(page.locator('.desktop-pet')).toBeVisible();
  await page.clock.runFor(3500);
  await page.evaluate(() => navigator.locks.request('wagespark.shiftReminder', () => {}));
  expect(await lastEnd(page)).toBeNull();
  await expect(banner(page)).toHaveCount(0);
  await page.evaluate(() => { document.body.dataset.shown = 'yes'; });
  await page.clock.runFor(2500);
  expect(await lastEnd(page)).toBeNull();
  await page.clock.setSystemTime(new Date('2026-11-03T17:59:58+08:00'));
  await page.clock.runFor(3500);
  await expect(banner(page)).toBeVisible();
  expect(await lastEnd(page)).toBe(String(Date.parse('2026-11-03T18:00:00+08:00')));
});
