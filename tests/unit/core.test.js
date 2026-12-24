import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import jsQR from "jsqr";
import { PDFDocument, StandardFonts } from "pdf-lib";
import {
	analyzeContrast,
	getRelativeLuminance,
	normalizeHex,
} from "../../src/core/contrast.js";
import {
	buildMergedRunsPath,
	buildSlugFilename,
	buildSvgMarkup,
	escapeXml,
} from "../../src/core/exporters.js";
import {
	buildModePayload,
	detectShortenerHost,
	escapeVCardField,
	escapeWifiField,
	extractBrazilPhoneDigits,
	formatBrazilPhone,
} from "../../src/core/payload.js";
import {
	buildPdfBytes,
	sanitizeForWinAnsi,
} from "../../src/core/pdf_exporter.js";
import {
	computeCardGeometry,
	encodeText,
	getMaxByteCapacity,
} from "../../src/core/qr_engine.js";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const PROTO_PATH = path.join(
	REPO_ROOT,
	"docs/design_references/gerador_permanente_qr_code_estatico_1_1.html",
);
const EXPECTED_PROTO_SHA256 =
	"2e0e9b092d04189d4e05a80850531b7005cab58b3ae107ab622e012760b636b1";

function decodeMatrixWithJsQr(qr, quietZone = 4, scale = 4) {
	const qz = Math.max(4, quietZone);
	const dim = (qr.size + qz * 2) * scale;
	const rgba = new Uint8ClampedArray(dim * dim * 4);
	rgba.fill(255);
	for (let y = 0; y < qr.size; y++) {
		for (let x = 0; x < qr.size; x++) {
			if (!qr.modules[y][x]) continue;
			for (let sy = 0; sy < scale; sy++) {
				for (let sx = 0; sx < scale; sx++) {
					const px = (x + qz) * scale + sx;
					const py = (y + qz) * scale + sy;
					const off = (py * dim + px) * 4;
					rgba[off] = 0;
					rgba[off + 1] = 0;
					rgba[off + 2] = 0;
					rgba[off + 3] = 255;
				}
			}
		}
	}
	const result = jsQR(rgba, dim, dim, { inversionAttempts: "dontInvert" });
	assert.ok(result, "jsQR failed to decode generated QR matrix");
	return Buffer.from(result.binaryData).toString("utf8");
}

function decodePpmFileWithJsQr(ppmPath, crop) {
	const buf = fs.readFileSync(ppmPath);
	let pos = 0;
	function readToken() {
		while (
			pos < buf.length &&
			(buf[pos] === 32 || buf[pos] === 9 || buf[pos] === 10 || buf[pos] === 13)
		) {
			pos++;
		}
		if (buf[pos] === 35) {
			while (pos < buf.length && buf[pos] !== 10) pos++;
			return readToken();
		}
		const start = pos;
		while (pos < buf.length && buf[pos] > 32) pos++;
		return buf.subarray(start, pos).toString("ascii");
	}
	const magic = readToken();
	assert.equal(magic, "P6", "Expected binary P6 PPM");
	const w = parseInt(readToken(), 10);
	const h = parseInt(readToken(), 10);
	const maxVal = parseInt(readToken(), 10);
	assert.equal(maxVal, 255);
	pos += 1; // single whitespace separator

	const x0 = crop ? Math.max(0, Math.floor(crop.x)) : 0;
	const y0 = crop ? Math.max(0, Math.floor(crop.y)) : 0;
	const cw = crop ? Math.min(w - x0, Math.ceil(crop.w)) : w;
	const ch = crop ? Math.min(h - y0, Math.ceil(crop.h)) : h;

	const rgba = new Uint8ClampedArray(cw * ch * 4);
	for (let y = 0; y < ch; y++) {
		for (let x = 0; x < cw; x++) {
			const p = pos + ((y0 + y) * w + (x0 + x)) * 3;
			const o = (y * cw + x) * 4;
			rgba[o] = buf[p];
			rgba[o + 1] = buf[p + 1];
			rgba[o + 2] = buf[p + 2];
			rgba[o + 3] = 255;
		}
	}
	const decoded = jsQR(rgba, cw, ch, { inversionAttempts: "attemptBoth" });
	assert.ok(decoded, `jsQR failed to decode rasterized PDF page ${ppmPath}`);
	return Buffer.from(decoded.binaryData).toString("utf8");
}

test("immutable prototype matches locked SHA-256 digest", () => {
	const digest = crypto
		.createHash("sha256")
		.update(fs.readFileSync(PROTO_PATH))
		.digest("hex");
	assert.equal(digest, EXPECTED_PROTO_SHA256);
});

test("URL payload validation, https helper, and shortener detection", () => {
	assert.equal(buildModePayload("url", { url: "   " }).valid, false);
	assert.equal(
		buildModePayload("url", { url: "https://site com espaco.com.br" }).valid,
		false,
	);
	assert.equal(buildModePayload("url", { url: "localhost" }).valid, false);

	const noProto = buildModePayload("url", { url: "padaria.com.br/menu" });
	assert.equal(noProto.valid, true);
	assert.equal(noProto.showHttpsHelper, true);
	assert.equal(noProto.shortenerDomain, null);

	const shortUrl = buildModePayload("url", {
		url: "https://www.bit.ly/promo123",
	});
	assert.equal(shortUrl.valid, true);
	assert.equal(shortUrl.shortenerDomain, "bit.ly");
	assert.equal(
		detectShortenerHost("https://sub.tinyurl.com/abc"),
		"sub.tinyurl.com",
	);
	assert.equal(detectShortenerHost("https://bit.ly./abc"), "bit.ly");
	assert.equal(
		detectShortenerHost("https://www.tinyurl.com../x"),
		"tinyurl.com",
	);
	assert.equal(detectShortenerHost("https://notbit.ly.example.com"), null);
});

test("WhatsApp Brazilian phone normalization and accented message encoding", () => {
	assert.equal(extractBrazilPhoneDigits("+55 (11) 98765-4321"), "11987654321");
	assert.equal(formatBrazilPhone("11987654321"), "(11) 98765-4321");
	assert.equal(formatBrazilPhone("1134567890"), "(11) 3456-7890");

	assert.equal(
		buildModePayload("whatsapp", { waPhone: "(10) 98765-4321" }).valid,
		false,
	);
	assert.equal(
		buildModePayload("whatsapp", { waPhone: "(20) 98765-4321" }).valid,
		false,
	);
	assert.equal(
		buildModePayload("whatsapp", { waPhone: "(11) 1234" }).valid,
		false,
	);

	const landline = buildModePayload("whatsapp", {
		waPhone: "(11) 3456-7890",
		waMessage: "Olá! Café, pão de queijo e açúcar.",
	});
	assert.equal(landline.valid, true);
	assert.equal(
		landline.payload,
		"https://wa.me/551134567890?text=" +
			encodeURIComponent("Olá! Café, pão de queijo e açúcar."),
	);
});

test("Wi-Fi and vCard 3.0 escaping and blank omission", () => {
	assert.equal(escapeWifiField('Café\\;:"x,y'), 'Café\\\\\\;\\:\\"x\\,y');
	const wifi = buildModePayload("wifi", {
		wifiSsid: 'Loja;A:B\\C,"D"',
		wifiSecurity: "WPA",
		wifiPass: "Senh@;123:456,789",
		wifiHidden: true,
	});
	assert.equal(wifi.valid, true);
	assert.equal(
		wifi.payload,
		'WIFI:T:WPA;S:Loja\\;A\\:B\\\\C\\,\\"D\\";P:Senh@\\;123\\:456\\,789;H:true;;',
	);

	const openWifi = buildModePayload("wifi", {
		wifiSsid: "Clientes",
		wifiSecurity: "nopass",
		wifiPass: "ignored",
		wifiHidden: false,
	});
	assert.equal(openWifi.payload, "WIFI:T:nopass;S:Clientes;H:false;;");
	assert.equal(
		buildModePayload("wifi", {
			wifiSsid: "Clientes",
			wifiSecurity: "WPA",
			wifiPass: "",
		}).valid,
		false,
	);

	assert.equal(escapeVCardField("A, B; C\\D\nE"), "A\\, B\\; C\\\\D\\nE");
	const vc = buildModePayload("vcard", {
		vcName: "João Carlos de Souza",
		vcOrg: "Padaria, Pães & Cia; LTDA",
		vcTitle: "",
		vcTel: "+55 (21) 99999-0000",
		vcEmail: "contato@padaria.com.br",
		vcUrl: "",
	});
	assert.equal(vc.valid, true);
	assert.equal(
		vc.payload,
		[
			"BEGIN:VCARD",
			"VERSION:3.0",
			"N:Souza;João;Carlos de;;",
			"FN:João Carlos de Souza",
			"ORG:Padaria\\, Pães & Cia\\; LTDA",
			"TEL;TYPE=CELL,VOICE:+55 (21) 99999-0000",
			"EMAIL;TYPE=INTERNET:contato@padaria.com.br",
			"END:VCARD",
		].join("\r\n"),
	);
	assert.equal(
		buildModePayload("vcard", { vcName: "Ana", vcEmail: "invalido" }).valid,
		false,
	);
});

test("WCAG contrast guard and polarity checks", () => {
	assert.equal(normalizeHex("#0f2"), "#00FF22");
	assert.equal(normalizeHex("invalid"), null);
	assert.ok(getRelativeLuminance("#FFFFFF") > getRelativeLuminance("#000000"));

	const bw = analyzeContrast("#000000", "#FFFFFF");
	assert.equal(bw.status, "ok");
	assert.equal(bw.inverted, false);
	assert.equal(bw.ratioFormatted, "21,0 : 1");

	const borderAa = analyzeContrast("#767676", "#FFFFFF");
	assert.equal(borderAa.status, "ok");
	assert.ok(borderAa.ratio >= 4.5);
});

test("WCAG contrast guard moderate, low, and inverted branches", () => {
	const warn = analyzeContrast("#808080", "#FFFFFF");
	assert.equal(warn.status, "warn");
	assert.equal(warn.inverted, false);

	const low = analyzeContrast("#AAAAAA", "#FFFFFF");
	assert.equal(low.status, "err");
	assert.equal(low.inverted, false);

	const inv = analyzeContrast("#FFFFFF", "#000000");
	assert.equal(inv.status, "err");
	assert.equal(inv.inverted, true);
});

test("independent round-trip jsQR decode across all 5 modes, UTF-8 accents, version >= 7, and ECC L/M/Q/H", () => {
	const payloads = [
		buildModePayload("url", {
			url: "https://padariacentral.com.br/cardapio-sao-joao",
		}).payload,
		buildModePayload("whatsapp", {
			waPhone: "(11) 98765-4321",
			waMessage:
				"Olá! Quero informações sobre orçamento e catálogo — ação rápida.",
		}).payload,
		buildModePayload("wifi", {
			wifiSsid: 'Café_Pão;5G:"VIP",Loja\\1',
			wifiSecurity: "WPA",
			wifiPass: 'Senh@;ãçéõ\\,:"',
			wifiHidden: true,
		}).payload,
		buildModePayload("vcard", {
			vcName: "Mariana Costa Silva",
			vcOrg: "Estúdio São João; Arquitetura, LTDA",
			vcTitle: "Arquiteta Titular",
			vcTel: "+55 (11) 98765-4321",
			vcEmail: "contato@estudio.com.br",
			vcUrl: "https://estudio.com.br",
		}).payload,
		// Long UTF-8 text forcing QR version >= 7 across all ECC levels
		"Atenção: patrimônio nº 2026-000145 — instruções de operação e manutenção do equipamento. " +
			"Verificação completa em português com acentuação: ã ç é õ á í ó ú â ê ô. ".repeat(
				4,
			),
	];

	let sawVersionGte7 = false;
	for (const ecc of ["L", "M", "Q", "H"]) {
		for (const payload of payloads) {
			const qr = encodeText(payload, ecc);
			assert.equal(qr.overflow, false);
			if (qr.version >= 7) sawVersionGte7 = true;
			const decoded = decodeMatrixWithJsQr(qr, 4, 4);
			assert.equal(
				decoded,
				payload,
				`Mismatch at ECC=${ecc}, version=${qr.version}`,
			);
		}
	}
	assert.equal(
		sawVersionGte7,
		true,
		"Expected at least one test payload to reach QR version >= 7",
	);
});

test("capacity overflow recovery suggestions and quiet zone >= 4 floor", () => {
	assert.equal(getMaxByteCapacity("L"), 2953);
	assert.equal(getMaxByteCapacity("M"), 2331);
	assert.equal(getMaxByteCapacity("Q"), 1663);
	assert.equal(getMaxByteCapacity("H"), 1273);

	const overH = encodeText("a".repeat(1300), "H");
	assert.equal(overH.overflow, true);
	assert.equal(overH.suggestedEcc, "Q");

	const overM = encodeText("a".repeat(2400), "M");
	assert.equal(overM.overflow, true);
	assert.equal(overM.suggestedEcc, "L");

	const overAll = encodeText("a".repeat(2954), "L");
	assert.equal(overAll.overflow, true);
	assert.equal(overAll.suggestedEcc, null);

	for (const badQz of [0, 1, 2, 3, -5]) {
		assert.equal(computeCardGeometry(29, badQz, "").qz, 4);
	}
});

test("PDF structural oracle (pdfinfo) and independent pdftoppm + jsQR decode for single and grid A4", async () => {
	const payload = "https://padariacentral.com.br/cardapio?loja=sao-joao";
	const qr = encodeText(payload, "M");
	const options = {
		quietZone: 4,
		bottomLabel: "Cardápio Digital • São João",
		fgHex: "#0F2942",
		bgHex: "#FFFFFF",
		printMm: 40,
	};

	const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wt_qr_pdf_"));
	try {
		for (const layout of ["single", "grid"]) {
			const { bytes, spec, replacedLabelChars } = await buildPdfBytes(
				qr,
				options,
				layout,
			);
			assert.equal(
				replacedLabelChars,
				0,
				"Portuguese accented label should encode natively in WinAnsi",
			);
			assert.equal(Buffer.from(bytes.slice(0, 5)).toString("ascii"), "%PDF-");
			assert.ok(
				Buffer.from(bytes.slice(-16)).toString("ascii").includes("%%EOF"),
			);

			const pdfPath = path.join(tmpDir, `${layout}.pdf`);
			fs.writeFileSync(pdfPath, bytes);

			const info = execFileSync("pdfinfo", [pdfPath], { encoding: "utf8" });
			const m = info.match(/Page size:\s+([\d.]+)\s+x\s+([\d.]+)\s+pts/);
			assert.ok(m, `pdfinfo did not report Page size:\n${info}`);
			assert.ok(
				Math.abs(parseFloat(m[1]) - 595.28) < 0.2,
				`Unexpected width: ${m[1]}`,
			);
			assert.ok(
				Math.abs(parseFloat(m[2]) - 841.89) < 0.2,
				`Unexpected height: ${m[2]}`,
			);

			const prefix = path.join(tmpDir, `${layout}_page`);
			execFileSync("pdftoppm", ["-r", "200", "-singlefile", pdfPath, prefix]);
			if (layout === "single") {
				const decoded = decodePpmFileWithJsQr(prefix + ".ppm");
				assert.equal(
					decoded,
					payload,
					"PDF (single) did not decode back to exact payload",
				);
			} else {
				assert.ok(
					spec.count >= 4,
					`Expected multi-cell A4 grid, got ${spec.count}`,
				);
				const ptToPx = 200 / 72;
				const totalBlockW =
					spec.cols * spec.cardWPt + (spec.cols - 1) * spec.gapPt;
				const totalBlockH =
					spec.rows * spec.cardHPt + (spec.rows - 1) * spec.gapPt;
				const startX = (spec.pageW - totalBlockW) / 2;
				const startTopY = (spec.pageH + totalBlockH) / 2 + 12;
				for (const [r, c] of [
					[0, 0],
					[spec.rows - 1, spec.cols - 1],
				]) {
					const leftPt = startX + c * (spec.cardWPt + spec.gapPt);
					const topPt = startTopY - r * (spec.cardHPt + spec.gapPt);
					const decoded = decodePpmFileWithJsQr(prefix + ".ppm", {
						x: (leftPt - 2) * ptToPx,
						y: (spec.pageH - topPt - 2) * ptToPx,
						w: (spec.cardWPt + 4) * ptToPx,
						h: (spec.cardHPt + 4) * ptToPx,
					});
					assert.equal(
						decoded,
						payload,
						`PDF grid cell (${r},${c}) did not decode back to exact payload`,
					);
				}
			}
		}

		// Non-WinAnsi emoji in bottom label must fail-safely sanitize instead of crashing
		const doc = await PDFDocument.create();
		const bold = await doc.embedFont(StandardFonts.HelveticaBold);
		const nfdSan = sanitizeForWinAnsi(bold, "Cafe\u0301");
		assert.equal(nfdSan.replacedCount, 0);
		assert.equal(nfdSan.text, "Café");
		const san = sanitizeForWinAnsi(bold, "Café 😀");
		assert.equal(san.replacedCount, 1);
		assert.equal(san.text, "Café ?");
		const emojiPdf = await buildPdfBytes(
			qr,
			{ ...options, bottomLabel: "Café 😀" },
			"single",
		);
		assert.equal(emojiPdf.replacedLabelChars, 1);
		const widePdf = await buildPdfBytes(
			qr,
			{ ...options, bottomLabel: "W".repeat(34) },
			"single",
		);
		assert.equal(widePdf.replacedLabelChars, 0);
	} finally {
		fs.rmSync(tmpDir, { recursive: true, force: true });
	}
});

test("SVG escaping, merged runs, filename slug hygiene, and built dist/ zero-external-URL audit", () => {
	assert.equal(escapeXml("<script>\"&'"), "&lt;script&gt;&quot;&amp;&apos;");
	const qr = encodeText("https://exemplo.com.br", "M");
	const svg = buildSvgMarkup(qr, {
		quietZone: 4,
		bottomLabel: '<script>alert("xss")</script>',
		fgHex: "#000000",
		bgHex: "#FFFFFF",
		standalone: true,
	});
	assert.ok(!svg.includes("<script>"));
	assert.ok(
		svg.includes("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;"),
	);
	assert.ok(buildMergedRunsPath(qr.modules, qr.size, 4).startsWith("M"));
	assert.equal(
		buildSlugFilename("wifi", "Café / Pão & Queijo!", "pdf", "grade-a4"),
		"qr-estatico-wifi-cafe-pao-queijo-grade-a4.pdf",
	);

	// Verify dist/ contains zero external CDN / font / analytics URLs
	const distDir = path.join(REPO_ROOT, "dist");
	assert.ok(
		fs.existsSync(path.join(distDir, "index.html")),
		"dist/ must be built before unit audit",
	);
	const allowedUrlPrefixes = [
		"http://www.w3.org/2000/svg",
		"http://www.w3.org/1999/xhtml",
		"http://www.w3.org/1999/xlink",
		"http://www.w3.org/XML/1998/namespace",
		"http://www.w3.org/1998/Math/MathML",
		"https://padariacentral.com.br",
		"https://seucomercio.com.br",
		"https://seusite.com.br",
		"https://estudio.com.br",
		"https://wa.me/55",
		// PDF/library internal doc/spec strings (never fetched at runtime; verified by E2E zero-network intercept)
		"http://www.pdf",
		"https://github.com/Hopding/pdf-lib",
		"http://www.color.org",
		"http://ns.adobe.com/",
		"http://purl.org/dc/elements/",
		"http://www.aiim.org/pdfa/",
		"https://www.w3.org/TR/",
		"http://www.w3.org/TR/",
	];
	function scanDir(dir) {
		for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
			const full = path.join(dir, ent.name);
			if (ent.isDirectory()) scanDir(full);
			else if (/\.(html|css|js|webmanifest|svg)$/.test(ent.name)) {
				const text = fs.readFileSync(full, "utf8");
				const urls = text.match(/https?:\/\/[^\s"'`)<>\\]+/g) || [];
				for (const u of urls) {
					const ok = allowedUrlPrefixes.some((p) => u.startsWith(p));
					assert.ok(
						ok,
						`Unexpected external URL in ${path.relative(REPO_ROOT, full)}: ${u}`,
					);
				}
				assert.ok(
					!text.includes("/home/"),
					`Hardcoded /home/ path found in ${full}`,
				);
			}
		}
	}
	scanDir(distDir);
});
