import { expect, test, type Page } from '@playwright/test';

const banner = (page: Page) => page.getByRole('status', { name: '下班提醒' });
const lastEnd = (page: Page) => page.evaluate(() => localStorage.getItem('wagespark.lastShiftEnd'));

async function startClock(page: Page, time: string) {
  const at = Date.parse(time);
  await page.clock.install({ time: new Date(at - 60_000) });
  await page.clock.pauseAt(new Date(at));
}

async function openDayShift(page: Page, shiftReminder: unknown = true) {
  await startClock(page, '2026-11-02T17:59:58+08:00');
  await page.addInitScript(enabled => {
    localStorage.setItem('wagespark.welcomed', 'true');
    localStorage.setItem('wagespark.prefs', JSON.stringify({ shiftReminder: enabled, idleChat: false }));
    localStorage.setItem('wagespark.schedule', JSON.stringify({
      zone: 'Asia/Shanghai', start: '09:00', end: '18:00', breakStart: '', breakEnd: '',
      rate: '0', basis: 'hour', days: [1, 2, 3], exceptions: {}
    }));
  }, shiftReminder);
  await page.goto('/');
}

// Hold the same Web Lock as a competing tab, then wait for queued claims to finish.
async function holdReminderLock(page: Page) {
  await page.evaluate(() => new Promise<void>(ready => {
    void navigator.locks.request('wagespark.shiftReminder', () => new Promise<void>(unlock => {
      window.addEventListener('release-reminder', () => unlock(), { once: true });
      ready();
    }));
  }));
  return () => page.evaluate(async () => {
    window.dispatchEvent(new Event('release-reminder'));
    await navigator.locks.request('wagespark.shiftReminder', () => {});
  });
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
    await tab.addInitScript(() => {
      // Model two simultaneously visible browser windows, regardless of headless tab focus.
      Object.defineProperty(document, 'hidden', { value: false });
    });
    await openDayShift(tab);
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

for (const change of ['hide and return', 'mark leave']) {
  test(`drops a queued reminder after ${change} and still notifies the next shift`, async ({ page }) => {
    await openDayShift(page);
    const release = await holdReminderLock(page);
    await page.clock.runFor(3000);
    if (change === 'mark leave') {
      const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
      await click('桌宠信息');
      await click('愿望 / 日历');
      await click('2026-11-02');
      await click('保存休假');
      await expect(page.getByText('2026-11-02 · 无薪假')).toBeVisible();
    } else {
      await page.evaluate(() => {
        for (const hidden of [true, false]) {
          Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
          document.dispatchEvent(new Event('visibilitychange'));
        }
      });
    }
    await release();
    expect(await lastEnd(page)).toBeNull();
    await expect(banner(page)).toHaveCount(0);
    await page.clock.setSystemTime(new Date('2026-11-03T17:59:58+08:00'));
    await page.clock.runFor(3500);
    await expect(banner(page)).toBeVisible();
    expect(await lastEnd(page)).toBe(String(Date.parse('2026-11-03T18:00:00+08:00')));
  });
}

for (const value of ['false', 'true']) {
  test(`legacy string "${value}" keeps reminders off in settings and at shift end`, async ({ page }) => {
    await openDayShift(page, value);
    await page.clock.runFor(3500);
    await page.evaluate(() => navigator.locks.request('wagespark.shiftReminder', () => {}));
    expect(await lastEnd(page)).toBeNull();
    await expect(banner(page)).toHaveCount(0);
    await page.getByRole('button', { name: '桌宠信息' }).click();
    await page.getByRole('button', { name: '设置' }).click();
    await expect(page.getByRole('checkbox', { name: '下班提醒' })).not.toBeChecked();
  });
}

test('a temporary read failure cannot replay a previously claimed reminder', async ({ page }) => {
  await openDayShift(page);
  await page.evaluate(end => {
    localStorage.setItem('wagespark.lastShiftEnd', String(end));
    const read = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) {
      if (key === 'wagespark.lastShiftEnd') {
        Storage.prototype.getItem = read;
        throw new DOMException('Storage unavailable', 'SecurityError');
      }
      return read.call(this, key);
    };
  }, Date.parse('2026-11-02T18:00:00+08:00'));
  await page.clock.runFor(3500);
  await page.evaluate(() => navigator.locks.request('wagespark.shiftReminder', () => {}));
  await expect(banner(page)).toHaveCount(0);
  await page.clock.setSystemTime(new Date('2026-11-03T17:59:58+08:00'));
  await page.clock.runFor(3500);
  await expect(banner(page)).toBeVisible();
});

test('a failed timestamp write skips the bubble and a later shift replaces a corrupt marker', async ({ page }) => {
  await openDayShift(page);
  await page.evaluate(() => {
    localStorage.setItem('wagespark.lastShiftEnd', 'broken');
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'wagespark.lastShiftEnd') {
        Storage.prototype.setItem = write;
        throw new DOMException('Storage full', 'QuotaExceededError');
      }
      write.call(this, key, value);
    };
  });
  await page.clock.runFor(3500);
  await page.evaluate(() => navigator.locks.request('wagespark.shiftReminder', () => {}));
  expect(await lastEnd(page)).toBe('broken');
  await expect(banner(page)).toHaveCount(0);
  await page.clock.setSystemTime(new Date('2026-11-03T17:59:58+08:00'));
  await page.clock.runFor(3500);
  await expect(banner(page)).toBeVisible();
  expect(await lastEnd(page)).toBe(String(Date.parse('2026-11-03T18:00:00+08:00')));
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
      rate: '0', basis: 'hour', days: [1, 2, 3], exceptions: {}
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
  const release = await holdReminderLock(page);
  await page.clock.runFor(3500);
  await page.evaluate(() => { document.body.dataset.shown = 'no'; });
  await release();
  expect(await lastEnd(page)).toBeNull();
  await expect(banner(page)).toHaveCount(0);
  await page.evaluate(() => { document.body.dataset.shown = 'yes'; });
  await page.clock.setSystemTime(new Date('2026-11-04T17:59:58+08:00'));
  await page.clock.runFor(3500);
  await expect(banner(page)).toBeVisible();
  expect(await lastEnd(page)).toBe(String(Date.parse('2026-11-04T18:00:00+08:00')));
});
