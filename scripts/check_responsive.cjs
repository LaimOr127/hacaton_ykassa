// Run against a local demo with Playwright and its three browsers installed.
const assert = require("node:assert/strict");
const { chromium, firefox, webkit } = require("playwright");

const origin = process.argv[2] || "http://127.0.0.1:8000";
const widths = [320, 390, 600, 768, 820, 821, 1024, 1440, 1667, 2000, 2560];

function measureHero() {
  const box = (selector) => document.querySelector(selector).getBoundingClientRect();
  function lines(node) {
    const range = document.createRange();
    range.selectNodeContents(node);
    return range.getClientRects().length;
  }
  const title = document.querySelector(".studio-intro h1");
  const frame = box(".order-example");
  const main = box("main");
  const footer = box(".site-footer");
  const receipt = box(".example-slip");
  const total = box(".slip-sum dd");
  return {
    titleLines: lines(title.firstChild),
    emphasisLines: lines(title.querySelector("em").firstChild),
    shopLines: lines(document.querySelector(".slip-shop").firstChild),
    gridAligned: Math.abs(main.left - box(".brand").left) < 1 &&
      Math.abs(main.left - footer.left) < 1 && Math.abs(main.right - footer.right) < 1,
    navRows: new Set(Array.from(document.querySelectorAll(".site-header nav a"),
      (link) => Math.round(link.getBoundingClientRect().top))).size,
    fits: [receipt, total, box(".order-example blockquote")].every(
      (item) => item.left >= frame.left && item.right <= frame.right &&
        item.top >= frame.top && item.bottom <= frame.bottom
    ),
  };
}

async function checkEngine(engine) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    for (const width of widths) {
      await page.setViewportSize({ width, height: width < 800 ? 780 : 960 });
      await page.goto(new URL("/start", origin).href);
      await page.evaluate(() => document.fonts.ready);
      const result = await page.evaluate(measureHero);
      const label = engine.name() + " at " + width + "px: " + JSON.stringify(result);
      assert.ok(result.titleLines === 1 && result.emphasisLines === 1 && result.shopLines === 1, label);
      assert.ok(result.gridAligned && result.fits, label);
      assert.equal(result.navRows, 1, label);
    }
    await page.setViewportSize({ width: 320, height: 640 });
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize), "32px");
    const enlarged = await page.evaluate(measureHero);
    assert.ok(enlarged.gridAligned && enlarged.fits, engine.name() + " at double text size");
    console.log(engine.name() + ": heading, receipt and page alignment passed");
  } finally {
    await browser.close();
  }
}

(async () => {
  for (const engine of [chromium, firefox, webkit]) await checkEngine(engine);
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
