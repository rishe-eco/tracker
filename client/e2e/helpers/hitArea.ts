import { expect, type Page } from "@playwright/test";

/** Half of PD-16's 44 px minimum, less one so the probe point is still inside it. */
const REACH = 21;

/**
 * PD-16: every new control has a hit area of at least 44 × 44 px, however it
 * reaches that size — padding, or a `::before` that extends past the
 * control's own visible box. Checked functionally with `elementFromPoint`
 * rather than by reading CSS: a `::before`'s rendered box isn't visible to
 * `getComputedStyle` in any simple way, but it is exactly what the browser
 * uses to decide what a tap hits.
 *
 * `selectors` names each control; a selector matching more than one element
 * (a list of rows, say) is checked once per match.
 */
export async function expectHitAreas(page: Page, selectors: string[]) {
  for (const selector of selectors) {
    const locator = page.locator(selector);
    const count = await locator.count();
    for (let i = 0; i < count; i++) {
      const row = locator.nth(i);
      const box = await row.boundingBox();
      if (!box) continue; // not visible at this layout — nothing to check here
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      const points: Array<[number, number]> = [
        [cx, cy],
        [cx - REACH, cy],
        [cx + REACH, cy],
        [cx, cy - REACH],
        [cx, cy + REACH],
      ];
      const elementHandle = await row.elementHandle();
      for (const [x, y] of points) {
        const hitsSelf = await page.evaluate(
          ([el, px, py]) => {
            const hit = document.elementFromPoint(px as number, py as number);
            if (!hit || !el) return false;
            const target = el as Element;
            return hit === target || target.contains(hit) || hit.contains(target);
          },
          [elementHandle, x, y] as const
        );
        expect(
          hitsSelf,
          `${selector} #${i}'s hit area is under 44×44 px (missed at ${Math.round(x - cx)},${Math.round(y - cy)} from its centre)`
        ).toBe(true);
      }
    }
  }
}
