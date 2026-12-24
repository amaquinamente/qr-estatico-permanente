import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import jsQR from "jsqr";
import { chromium } from "playwright-core";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const DIST_DIR = path.join(REPO_ROOT, "dist");
const PROTO_PATH = path.join(
	REPO_ROOT,
	"docs/design_references/gerador_permanente_qr_code_estatico_1_1.html",
);

const MIME = {
	".html": "text/html; charset=utf-8",
	".js": "application/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".svg": "image/svg+xml; charset=utf-8",
	".png": "image/png",
	".webmanifest": "application/manifest+json; charset=utf-8",
	".json": "application/json; charset=utf-8",
};

function findChromeExecutable() {
	const candidates = [
		process.env.PLAYWRIGHT_CHROME_PATH,
		path.join(
			os.homedir(),
			".cache/ms-playwright/chromium-1259/chrome-linux64/chrome",
		),
		path.join(
			os.homedir(),
			".cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell",
		),
	].filter(Boolean);
	for (const c of candidates) {
		if (fs.existsSync(c)) return c;
	}
	return undefined;
}

function startStaticServer() {
	return new Promise((resolve) => {
		const server = http.createServer((req, res) => {
			const urlPath = (req.url || "/").split("?")[0];
			if (urlPath === "/__proto__/" || urlPath === "/__proto__/index.html") {
				res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
				res.end(fs.readFileSync(PROTO_PATH));
				return;
			}

			let rel = urlPath;
			if (rel.startsWith("/qr-estatico-permanente/")) {
				rel = rel.slice("/qr-estatico-permanente".length);
			} else if (rel === "/qr-estatico-permanente") {
				res.writeHead(302, { Location: "/qr-estatico-permanente/" });
				res.end();
				return;
			}
			if (rel === "/") rel = "/index.html";
			const filePath = path.resolve(DIST_DIR, "." + rel);
			if (
				!filePath.startsWith(DIST_DIR) ||
				!fs.existsSync(filePath) ||
				fs.statSync(filePath).isDirectory()
			) {
				res.writeHead(404);
				res.end("Not found");
				return;
			}
			const ext = path.extname(filePath);
			res.writeHead(200, {
				"Content-Type": MIME[ext] || "application/octet-stream",
			});
			res.end(fs.readFileSync(filePath));
		});
		server.listen(0, "127.0.0.1", () => {
			const addr = server.address();
			resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
		});
	});
}

function decodePpmWithJsQr(ppmPath) {
	const buf = fs.readFileSync(ppmPath);
	let pos = 0;
	function readToken() {
		while (pos < buf.length && buf[pos] <= 32) pos++;
		if (buf[pos] === 35) {
			while (pos < buf.length && buf[pos] !== 10) pos++;
			return readToken();
		}
		const start = pos;
		while (pos < buf.length && buf[pos] > 32) pos++;
		return buf.subarray(start, pos).toString("ascii");
	}
	assert.equal(readToken(), "P6");
	const w = parseInt(readToken(), 10);
	const h = parseInt(readToken(), 10);
	assert.equal(parseInt(readToken(), 10), 255);
	pos += 1;
	const rgba = new Uint8ClampedArray(w * h * 4);
	for (let i = 0, p = pos; i < w * h; i++, p += 3) {
		rgba[i * 4] = buf[p];
		rgba[i * 4 + 1] = buf[p + 1];
		rgba[i * 4 + 2] = buf[p + 2];
		rgba[i * 4 + 3] = 255;
	}
	const decoded = jsQR(rgba, w, h, { inversionAttempts: "attemptBoth" });
	assert.ok(decoded, "jsQR failed to decode downloaded PDF");
	return Buffer.from(decoded.binaryData).toString("utf8");
}

async function decodeImageBufferViaPage(page, dataUrl) {
	const imgData = await page.evaluate(async (src) => {
		const img = new Image();
		await new Promise((res, rej) => {
			img.onload = res;
			img.onerror = rej;
			img.src = src;
		});
		const natW = img.naturalWidth || img.width || 600;
		const natH = img.naturalHeight || img.height || 600;
		const scale = natW > 640 ? 640 / natW : 1;
		const w = Math.round(natW * scale);
		const h = Math.round(natH * scale);
		const c = document.createElement("canvas");
		c.width = w;
		c.height = h;
		const ctx = c.getContext("2d");
		ctx.drawImage(img, 0, 0, w, h);
		const bytes = new Uint8Array(ctx.getImageData(0, 0, w, h).data.buffer);
		let binary = "";
		const chunk = 0x8000;
		for (let i = 0; i < bytes.length; i += chunk) {
			binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
		}
		return { width: w, height: h, b64: btoa(binary) };
	}, dataUrl);
	const raw = Buffer.from(imgData.b64, "base64");
	const decoded = jsQR(
		new Uint8ClampedArray(raw.buffer, raw.byteOffset, raw.byteLength),
		imgData.width,
		imgData.height,
		{ inversionAttempts: "dontInvert" },
	);
	assert.ok(decoded, "jsQR failed to decode downloaded image/SVG");
	return Buffer.from(decoded.binaryData).toString("utf8");
}

async function compareScreenshots(page, bufA, bufB, maskRect) {
	return page.evaluate(
		async ({ a, b, mask }) => {
			async function load(b64) {
				const img = new Image();
				await new Promise((res, rej) => {
					img.onload = res;
					img.onerror = rej;
					img.src = "data:image/png;base64," + b64;
				});
				const c = document.createElement("canvas");
				c.width = img.naturalWidth;
				c.height = img.naturalHeight;
				const ctx = c.getContext("2d");
				ctx.drawImage(img, 0, 0);
				return {
					w: c.width,
					h: c.height,
					data: ctx.getImageData(0, 0, c.width, c.height).data,
				};
			}
			const ia = await load(a);
			const ib = await load(b);
			if (ia.w !== ib.w || ia.h !== ib.h) {
				return { sizeMismatch: true, wA: ia.w, hA: ia.h, wB: ib.w, hB: ib.h };
			}
			let totalDiff = 0;
			let shellDiff = 0;
			let shellTotal = 0;
			for (let y = 0; y < ia.h; y++) {
				for (let x = 0; x < ia.w; x++) {
					const i = (y * ia.w + x) * 4;
					const differs =
						Math.abs(ia.data[i] - ib.data[i]) > 2 ||
						Math.abs(ia.data[i + 1] - ib.data[i + 1]) > 2 ||
						Math.abs(ia.data[i + 2] - ib.data[i + 2]) > 2;
					if (differs) totalDiff++;
					const inMask =
						mask &&
						x >= mask.x &&
						x <= mask.x + mask.width &&
						y >= mask.y &&
						y <= mask.y + mask.height;
					if (!inMask) {
						shellTotal++;
						if (differs) shellDiff++;
					}
				}
			}
			return {
				sizeMismatch: false,
				totalDiff,
				totalPct: (totalDiff / (ia.w * ia.h)) * 100,
				shellDiff,
				shellTotal,
				shellPct: (shellDiff / Math.max(1, shellTotal)) * 100,
			};
		},
		{ a: bufA.toString("base64"), b: bufB.toString("base64"), mask: maskRect },
	);
}

async function verifyOfflineServiceWorkers(browser, baseUrl) {
	for (const mountPath of ["/", "/qr-estatico-permanente/"]) {
		const ctx = await browser.newContext({
			acceptDownloads: true,
			viewport: { width: 1280, height: 900 },
		});
		const page = await ctx.newPage();
		const externalReqs = [];
		const consoleErrors = [];
		const pageErrors = [];
		page.on("request", (req) => {
			const u = req.url();
			if (
				!u.startsWith(baseUrl) &&
				!u.startsWith("data:") &&
				!u.startsWith("blob:")
			) {
				externalReqs.push(u);
			}
		});
		page.on("console", (msg) => {
			if (msg.type() === "error") consoleErrors.push(msg.text());
		});
		page.on("pageerror", (err) => pageErrors.push(err.message));

		await page.goto(baseUrl + mountPath, { waitUntil: "networkidle" });
		await page.evaluate(() => navigator.serviceWorker.ready);
		await page.reload({ waitUntil: "networkidle" });
		const swState = await page.evaluate(() => {
			const seen = new Set();
			const dupIds = [];
			for (const el of document.querySelectorAll("[id]")) {
				if (seen.has(el.id)) dupIds.push(el.id);
				seen.add(el.id);
			}
			return {
				controlled: Boolean(navigator.serviceWorker.controller),
				scriptUrl: navigator.serviceWorker.controller?.scriptURL || null,
				dupIds,
			};
		});
		assert.equal(swState.controlled, true, `SW did not control ${mountPath}`);
		assert.equal(swState.scriptUrl, baseUrl + mountPath + "sw.js");
		assert.deepEqual(
			swState.dupIds,
			[],
			`Duplicate IDs detected at ${mountPath}`,
		);

		await ctx.setOffline(true);
		await page.reload({ waitUntil: "domcontentloaded" });
		assert.match(
			(await page.textContent("#metaVersion")) || "",
			/Versão \d+/,
			`Offline reload failed at ${mountPath}`,
		);
		await ctx.setOffline(false);

		assert.deepEqual(externalReqs, [], `External requests at ${mountPath}`);
		assert.deepEqual(consoleErrors, [], `Console errors at ${mountPath}`);
		assert.deepEqual(pageErrors, [], `Page errors at ${mountPath}`);
		await ctx.close();
		console.log(`PASS offline SW + zero-network + 0-dup-ids at ${mountPath}`);
	}
}

async function downloadAndDecodePng(page, decoderPage, tmpDir, name, expected) {
	const [dl] = await Promise.all([
		page.waitForEvent("download"),
		page.click("#downloadPngBtn"),
	]);
	const outPath = path.join(tmpDir, name);
	await dl.saveAs(outPath);
	const b64 = fs.readFileSync(outPath).toString("base64");
	assert.equal(
		await decodeImageBufferViaPage(decoderPage, "data:image/png;base64," + b64),
		expected,
	);
}

async function verifyDefaultExports(page, decoderPage, tmpDir, initialUrl) {
	const defaultPayload = "https://padariacentral.com.br/cardapio";
	const [svgDl] = await Promise.all([
		page.waitForEvent("download"),
		page.click("#downloadSvgBtn"),
	]);
	const svgPath = path.join(tmpDir, "default.svg");
	await svgDl.saveAs(svgPath);
	const svgB64 = fs.readFileSync(svgPath).toString("base64");
	assert.equal(
		await decodeImageBufferViaPage(
			decoderPage,
			"data:image/svg+xml;base64," + svgB64,
		),
		defaultPayload,
	);
	assert.equal(page.url(), initialUrl);

	await downloadAndDecodePng(
		page,
		decoderPage,
		tmpDir,
		"default.png",
		defaultPayload,
	);

	for (const layout of ["single", "grid"]) {
		await page.selectOption("#pdfLayoutSelect", layout);
		const [pdfDl] = await Promise.all([
			page.waitForEvent("download"),
			page.click("#downloadPdfBtn"),
		]);
		const pdfPath = path.join(tmpDir, `default_${layout}.pdf`);
		await pdfDl.saveAs(pdfPath);
		const info = execFileSync("pdfinfo", [pdfPath], { encoding: "utf8" });
		const pm = info.match(/Page size:\s+([\d.]+)\s+x\s+([\d.]+)\s+pts/);
		assert.ok(pm, `pdfinfo missing Page size:\n${info}`);
		assert.ok(Math.abs(parseFloat(pm[1]) - 595.28) < 0.2);
		assert.ok(Math.abs(parseFloat(pm[2]) - 841.89) < 0.2);
		if (layout === "single") {
			const prefix = path.join(tmpDir, "e2e_single");
			execFileSync("pdftoppm", ["-r", "200", "-singlefile", pdfPath, prefix]);
			assert.equal(decodePpmWithJsQr(prefix + ".ppm"), defaultPayload);
		}
	}
}

async function verifyModesAndSafety(page, decoderPage, tmpDir) {
	await page.fill("#urlInput", "https://bit.ly/oferta");
	assert.equal(await page.isVisible("#urlShortenerAlert"), true);
	assert.match(
		await page.textContent("#staticStatusText"),
		/encurtador externo/,
	);

	await page.click("#tab-whatsapp");
	assert.equal(await page.isDisabled("#downloadSvgBtn"), true);
	await page.fill("#waPhoneInput", "1012345678");
	assert.equal(await page.isVisible("#waPhoneError"), true);
	await page.fill("#waPhoneInput", "11987654321");
	await page.fill("#waMessageInput", "Olá! Vim pelo QR Code.");
	await downloadAndDecodePng(
		page,
		decoderPage,
		tmpDir,
		"wa.png",
		await page.textContent("#rawPayloadDisplay"),
	);

	await page.click("#tab-wifi");
	await page.fill("#wifiSsidInput", 'Café;VIP:5G\\A,"B"');
	await page.fill("#wifiPassInput", 'Senh@;123:"abc",\\');
	await page.check("#wifiHiddenCheck");
	await downloadAndDecodePng(
		page,
		decoderPage,
		tmpDir,
		"wifi.png",
		await page.textContent("#rawPayloadDisplay"),
	);

	await page.click("#tab-vcard");
	await page.fill("#vcNameInput", "Mariana Costa Silva");
	await page.fill("#vcOrgInput", "Estúdio, São João; LTDA");
	await page.fill("#vcEmailInput", "contato@estudio.com.br");
	await downloadAndDecodePng(
		page,
		decoderPage,
		tmpDir,
		"vc.png",
		await page.textContent("#rawPayloadDisplay"),
	);

	await page.click("#tab-text");
	await page.click('[data-ecc="H"]');
	await page.fill("#plainTextInput", "X".repeat(1300));
	assert.equal(await page.isDisabled("#downloadSvgBtn"), true);
	await page.click("#overflowRecoverBtn");
	assert.equal(await page.isDisabled("#downloadSvgBtn"), false);
	assert.match(await page.textContent("#metaEcc"), /Nível Q/);

	await page.fill(
		"#plainTextInput",
		'<script>window.__xss=1</script><img src=x onerror="window.__xss=2">',
	);
	await page.fill("#bottomLabelInput", "<img src=x onerror=window.__xss=3>");
	assert.equal(await page.evaluate(() => window.__xss), undefined);
	assert.equal(
		await page.textContent("#paperPreviewCard svg text"),
		"<img src=x onerror=window.__xss=3>",
	);

	await page.click("#swapColorsBtn");
	assert.equal(await page.isDisabled("#downloadSvgBtn"), true);
	assert.equal(await page.isDisabled("#downloadPngBtn"), true);
	assert.equal(await page.isDisabled("#downloadPdfBtn"), true);
	await page.click("#restoreContrastBtn");
	assert.equal(await page.isDisabled("#downloadSvgBtn"), false);

	await page.fill("#fgHexInput", "#AAAAAA");
	await page.fill("#bgHexInput", "#FFFFFF");
	assert.equal(await page.isDisabled("#downloadSvgBtn"), true);
	assert.equal(await page.isDisabled("#downloadPngBtn"), true);
	assert.equal(await page.isDisabled("#downloadPdfBtn"), true);
	await page.click("#restoreContrastBtn");
	assert.equal(await page.isDisabled("#downloadSvgBtn"), false);
}

async function verifyVisualParity(browser, baseUrl) {
	const viewports = [
		{ name: "desktop-1280", width: 1280, height: 900 },
		{ name: "tablet-768", width: 768, height: 1024 },
		{ name: "mobile-390", width: 390, height: 844 },
	];
	const selectors = [
		".app-header",
		".workspace-grid",
		".area-payload",
		".area-inspector",
		".area-print",
		"#paperPreviewCard",
	];
	const measure = (selList) => {
		const out = {};
		for (const sel of selList) {
			const el = document.querySelector(sel);
			const r = el.getBoundingClientRect();
			const cs = getComputedStyle(el);
			out[sel] = {
				x: Math.round(r.x),
				y: Math.round(r.y),
				w: Math.round(r.width),
				h: Math.round(r.height),
				bg: cs.backgroundColor,
				color: cs.color,
				fontSize: cs.fontSize,
				radius: cs.borderRadius,
			};
		}
		return out;
	};

	for (const vp of viewports) {
		for (const theme of ["light", "dark"]) {
			const cProto = await browser.newContext({
				viewport: { width: vp.width, height: vp.height },
				deviceScaleFactor: 1,
			});
			const cApp = await browser.newContext({
				viewport: { width: vp.width, height: vp.height },
				deviceScaleFactor: 1,
			});
			const pProto = await cProto.newPage();
			const pApp = await cApp.newPage();
			await pProto.goto(baseUrl + "/__proto__/", { waitUntil: "networkidle" });
			await pApp.goto(baseUrl + "/", { waitUntil: "networkidle" });
			await pProto.click(`[data-theme-opt="${theme}"]`);
			await pApp.click(`[data-theme-opt="${theme}"]`);
			await pProto.waitForTimeout(200);
			await pApp.waitForTimeout(200);

			const mProto = await pProto.evaluate(measure, selectors);
			const mApp = await pApp.evaluate(measure, selectors);
			for (const sel of selectors) {
				assert.ok(Math.abs(mProto[sel].x - mApp[sel].x) <= 1);
				assert.ok(Math.abs(mProto[sel].y - mApp[sel].y) <= 1);
				assert.ok(Math.abs(mProto[sel].w - mApp[sel].w) <= 1);
				assert.ok(Math.abs(mProto[sel].h - mApp[sel].h) <= 1);
				assert.equal(mProto[sel].bg, mApp[sel].bg);
				assert.equal(mProto[sel].color, mApp[sel].color);
				assert.equal(mProto[sel].fontSize, mApp[sel].fontSize);
				assert.equal(mProto[sel].radius, mApp[sel].radius);
			}

			const qrBox = await pApp.locator("#paperPreviewCard").boundingBox();
			const diff = await compareScreenshots(
				pApp,
				await pProto.screenshot({ fullPage: true }),
				await pApp.screenshot({ fullPage: true }),
				qrBox,
			);
			assert.equal(diff.sizeMismatch, false);
			assert.ok(diff.shellPct <= 0.05);
			console.log(
				`PASS 1:1 parity ${vp.name}/${theme}: shellDiff=${diff.shellDiff}/${diff.shellTotal} (${diff.shellPct.toFixed(4)}%) fullPageDiff=${diff.totalPct.toFixed(4)}%`,
			);
			await cProto.close();
			await cApp.close();
		}
	}
}

async function run() {
	assert.ok(fs.existsSync(path.join(DIST_DIR, "index.html")));
	const { server, baseUrl } = await startStaticServer();
	const tmpDownloads = fs.mkdtempSync(path.join(os.tmpdir(), "wt_qr_e2e_"));
	const executablePath = findChromeExecutable();
	const browser = await chromium.launch({
		...(executablePath ? { executablePath } : {}),
		headless: true,
		args: ["--no-sandbox"],
	});

	try {
		await verifyOfflineServiceWorkers(browser, baseUrl);
		const ctx = await browser.newContext({
			acceptDownloads: true,
			viewport: { width: 1280, height: 900 },
		});
		const page = await ctx.newPage();
		const decoderPage = await browser.newPage();
		await decoderPage.setContent("<!doctype html><html><body></body></html>");
		const errs = [];
		page.on("pageerror", (e) => errs.push(e.message));
		page.on("console", (m) => {
			if (m.type() === "error") errs.push(m.text());
		});
		await page.goto(baseUrl + "/", { waitUntil: "networkidle" });
		await verifyDefaultExports(page, decoderPage, tmpDownloads, page.url());
		await verifyModesAndSafety(page, decoderPage, tmpDownloads);
		assert.deepEqual(errs, [], `Runtime/console errors: ${errs}`);
		await decoderPage.close();
		await ctx.close();
		console.log(
			"PASS E2E downloads, jsQR round-trips, PDF oracle, safety gates, and XSS check",
		);
		await verifyVisualParity(browser, baseUrl);
	} finally {
		await browser.close();
		server.close();
		fs.rmSync(tmpDownloads, { recursive: true, force: true });
	}
}

run().catch((err) => {
	console.error(err);
	process.exit(1);
});
