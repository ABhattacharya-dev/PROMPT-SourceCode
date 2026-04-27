const puppeteer = require('puppeteer');
const path = require('path');

const EXTENSION_PATH = path.resolve(__dirname, '../extension');

(async () => {
    let browser;
    try {
        console.log("Launching browser with extension...");
        browser = await puppeteer.launch({
            headless: false,
            args: [
                `--disable-extensions-except=${EXTENSION_PATH}`,
                `--load-extension=${EXTENSION_PATH}`,
                `--window-size=1200,800`
            ]
        });

        const page = await browser.newPage();
        await page.setViewport({ width: 1200, height: 800 });
        console.log("Navigating to google.com...");
        await page.goto('https://www.google.com', {waitUntil: 'networkidle2'});

        console.log("Focusing textarea...");
        await page.evaluate(() => {
            const ta = document.querySelector('textarea[name="q"], input[name="q"]');
            if(ta) {
                ta.focus();
                ta.dispatchEvent(new Event('focusin', {bubbles: true}));
            }
        });

        await new Promise(r => setTimeout(r, 2000));
        
        await page.screenshot({ path: 'google_focus.png' });

        const coords = await page.evaluate(() => {
            const ta = document.querySelector('textarea[name="q"], input[name="q"]');
            const th = document.getElementById('prompt-toggle-host');
            return {
                textarea: ta ? ta.getBoundingClientRect().toJSON() : null,
                toggleHost: th ? th.style.cssText : null,
                toggleDisplay: th ? window.getComputedStyle(th).display : null,
            };
        });
        console.log("DOM State:", coords);

    } catch (err) {
        console.error('TEST FAILED:', err);
    } finally {
        if (browser) await browser.close();
    }
})();
