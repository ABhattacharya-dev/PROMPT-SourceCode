const puppeteer = require('puppeteer');
const path = require('path');
const http = require('http');

const EXTENSION_PATH = path.resolve(__dirname, '../extension');

const HTML_CONTENT = `
<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Other Areas Test</title></head>
<body style="font-family: sans-serif; padding: 2rem;">
    <h1>Testing inputs and contenteditables</h1>
    
    <h2>Standard Input Field</h2>
    <input type="text" id="test-input" value="im writing an input" style="width: 300px; padding: 5px;">
    
    <br><br>
    <h2>Deeply Nested ContentEditable</h2>
    <div id="test-contenteditable" contenteditable="true" style="border: 1px solid #ccc; width: 400px; padding: 10px; min-height: 50px;">
        <p>This is a <b>rich text</b> editor.</p>
        <div>And it makes writing <i>messy html</i>.</div>
    </div>
</body>
</html>
`;

const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(HTML_CONTENT);
});

server.listen(5001, async () => {
    let browser;
    try {
        console.log("Setting up browser...");
        browser = await puppeteer.launch({
            headless: false,
            args: [
                `--disable-extensions-except=${EXTENSION_PATH}`,
                `--load-extension=${EXTENSION_PATH}`
            ]
        });

        const workerTarget = await browser.waitForTarget(
            target => target.type() === 'service_worker',
            { timeout: 10000 }
        );
        const extUrl = workerTarget.url();
        const extId = extUrl.split('/')[2];

        const page = await browser.newPage();
        await page.goto('http://localhost:5001', { waitUntil: 'networkidle0' });
        await new Promise(r => setTimeout(r, 1000)); // wait for extension run_at document_idle

        async function refineField(fieldId, instructionStr) {
            console.log(`\n▶ Testing field: #${fieldId}`);
            await page.evaluate((id) => document.getElementById(id).focus(), fieldId);
            await new Promise(r => setTimeout(r, 1000));

            return await page.evaluate(async (instructionStr, id) => {
                return new Promise(async (resolve, reject) => {
                    try {
                        const toggleHost = document.getElementById('prompt-toggle-host');
                        if (!toggleHost) throw new Error("Toggle host not injected");
                        const btn = toggleHost.shadowRoot.getElementById('btn');
                        btn.click();

                        await new Promise(r => setTimeout(r, 500));

                        const panelHost = document.getElementById('prompt-panel-host');
                        if (!panelHost) throw new Error("Panel host not spawned");
                        const instr = panelHost.shadowRoot.getElementById('instruction-area');
                        instr.value = instructionStr;
                        instr.dispatchEvent(new Event('input', { bubbles: true }));
                        instr.dispatchEvent(new Event('change', { bubbles: true }));

                        panelHost.shadowRoot.getElementById('refine-btn').click();

                        let attempts = 0;
                        while (attempts < 100) {
                            const errorMsg = panelHost.shadowRoot.getElementById('error-msg');
                            if (errorMsg && errorMsg.classList.contains('visible')) {
                                throw new Error("Panel error: " + errorMsg.textContent);
                            }
                            const preview = panelHost.shadowRoot.getElementById('preview-section');
                            if (preview && preview.classList.contains('visible')) {
                                const newTxt = panelHost.shadowRoot.getElementById('refined-text').textContent;
                                panelHost.shadowRoot.getElementById('accept-btn').click(); // accept changes

                                const targetEl = document.getElementById(id);
                                const finalContent = targetEl.tagName === "INPUT" ? targetEl.value : targetEl.innerHTML;

                                resolve({ returnedText: newTxt, appliedContent: finalContent });
                                return;
                            }
                            await new Promise(r => setTimeout(r, 200));
                            attempts++;
                        }
                        throw new Error("Timeout waiting for refined generated text.");
                    } catch (err) {
                        reject(err.toString());
                    }
                });
            }, instructionStr, fieldId);
        }

        // Test 1: Standard Input
        const inputRes = await refineField('test-input', "make it elegant");
        console.log("✔️ Input Test Passed.");
        console.log("   Extension Received:", inputRes.returnedText);
        console.log("   Input Value After:", inputRes.appliedContent);

        // Test 2: ContentEditable
        const ceRes = await refineField('test-contenteditable', "make it humorous");
        console.log("✔️ ContentEditable Test Passed.");
        console.log("   Extension Received:", ceRes.returnedText);
        console.log("   Rich HTML After:", ceRes.appliedContent);

    } catch (err) {
        console.error('❌ TEST FAILED:', err);
    } finally {
        if (browser) await browser.close();
        server.close();
    }
});
