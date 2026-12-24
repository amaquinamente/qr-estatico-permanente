import { computeCardGeometry } from "./qr_engine.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const LABEL_FONT_FAMILY =
	"-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export function escapeXml(str) {
	return String(str)
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&apos;");
}

export function buildMergedRunsPath(modules, size, qz) {
	const parts = [];
	for (let y = 0; y < size; y++) {
		const row = modules[y];
		let x = 0;
		while (x < size) {
			if (row[x]) {
				const startX = x;
				while (x < size && row[x]) x++;
				const len = x - startX;
				parts.push(`M${startX + qz} ${y + qz}h${len}v1h-${len}z`);
			} else {
				x++;
			}
		}
	}
	return parts.join("");
}

export function buildSvgMarkup(qr, options) {
	const { quietZone, bottomLabel, fgHex, bgHex, standalone = false } = options;
	const geom = computeCardGeometry(qr.size, quietZone, bottomLabel);
	const pathData = buildMergedRunsPath(qr.modules, qr.size, geom.qz);
	const scalePx = 16;
	const pxW = Math.round(geom.totalW * scalePx);
	const pxH = Math.round(geom.totalH * scalePx);

	const header = standalone ? '<?xml version="1.0" encoding="UTF-8"?>\n' : "";
	const dims = standalone ? ` width="${pxW}" height="${pxH}"` : "";
	let svg =
		header +
		`<svg xmlns="${SVG_NS}" viewBox="0 0 ${geom.totalW.toFixed(3)} ${geom.totalH.toFixed(3)}"${dims} role="img" aria-label="QR Code Estático ISO/IEC 18004">` +
		`<rect x="0" y="0" width="${geom.totalW.toFixed(3)}" height="${geom.totalH.toFixed(3)}" fill="${escapeXml(bgHex)}"/>` +
		`<path d="${pathData}" fill="${escapeXml(fgHex)}" shape-rendering="crispEdges"/>`;

	if (geom.hasLabel) {
		svg +=
			`<text x="${(geom.totalW / 2).toFixed(3)}" y="${geom.labelBaselineY.toFixed(3)}" ` +
			`text-anchor="middle" fill="${escapeXml(fgHex)}" ` +
			`font-family="${escapeXml(LABEL_FONT_FAMILY)}" ` +
			`font-weight="700" font-size="${geom.fontSizeMod.toFixed(3)}" letter-spacing="0.01em">` +
			`${escapeXml(geom.label)}</text>`;
	}

	svg += "</svg>";
	return svg;
}

export function buildSvgElement(doc, qr, options) {
	const { quietZone, bottomLabel, fgHex, bgHex } = options;
	const geom = computeCardGeometry(qr.size, quietZone, bottomLabel);
	const pathData = buildMergedRunsPath(qr.modules, qr.size, geom.qz);

	const svgEl = doc.createElementNS(SVG_NS, "svg");
	svgEl.setAttribute("xmlns", SVG_NS);
	svgEl.setAttribute(
		"viewBox",
		`0 0 ${geom.totalW.toFixed(3)} ${geom.totalH.toFixed(3)}`,
	);
	svgEl.setAttribute("role", "img");
	svgEl.setAttribute("aria-label", "QR Code Estático ISO/IEC 18004");

	const rectEl = doc.createElementNS(SVG_NS, "rect");
	rectEl.setAttribute("x", "0");
	rectEl.setAttribute("y", "0");
	rectEl.setAttribute("width", geom.totalW.toFixed(3));
	rectEl.setAttribute("height", geom.totalH.toFixed(3));
	rectEl.setAttribute("fill", bgHex);
	svgEl.appendChild(rectEl);

	const pathEl = doc.createElementNS(SVG_NS, "path");
	pathEl.setAttribute("d", pathData);
	pathEl.setAttribute("fill", fgHex);
	pathEl.setAttribute("shape-rendering", "crispEdges");
	svgEl.appendChild(pathEl);

	if (geom.hasLabel) {
		const textEl = doc.createElementNS(SVG_NS, "text");
		textEl.setAttribute("x", (geom.totalW / 2).toFixed(3));
		textEl.setAttribute("y", geom.labelBaselineY.toFixed(3));
		textEl.setAttribute("text-anchor", "middle");
		textEl.setAttribute("fill", fgHex);
		textEl.setAttribute("font-family", LABEL_FONT_FAMILY);
		textEl.setAttribute("font-weight", "700");
		textEl.setAttribute("font-size", geom.fontSizeMod.toFixed(3));
		textEl.setAttribute("letter-spacing", "0.01em");
		textEl.textContent = geom.label;
		svgEl.appendChild(textEl);
	}

	return svgEl;
}

export function buildSlugFilename(mode, bottomLabel, ext, suffix) {
	let base = "qr-estatico-" + mode;
	const lbl = String(bottomLabel || "")
		.trim()
		.toLowerCase()
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
	if (lbl) base += "-" + lbl.slice(0, 24);
	if (suffix) base += "-" + suffix;
	return base + "." + ext;
}

export function triggerBlobDownload(blob, filename) {
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = filename;
	document.body.appendChild(a);
	a.click();
	document.body.removeChild(a);
	setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function exportSvgFile(qr, state, onToast) {
	const svgStr = buildSvgMarkup(qr, {
		quietZone: state.quietZone,
		bottomLabel: state.bottomLabel,
		fgHex: state.fgHex,
		bgHex: state.bgHex,
		standalone: true,
	});
	const blob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
	const fname = buildSlugFilename(state.mode, state.bottomLabel, "svg");
	triggerBlobDownload(blob, fname);
	if (onToast) onToast("Arquivo vetorial " + fname + " baixado.");
	return fname;
}

export function exportPngFile(qr, state, targetW, onToast) {
	const geom = computeCardGeometry(qr.size, state.quietZone, state.bottomLabel);
	const scale = targetW / geom.totalW;
	const targetH = Math.round(geom.totalH * scale);

	const canvas = document.createElement("canvas");
	canvas.width = targetW;
	canvas.height = targetH;
	const ctx = canvas.getContext("2d");
	ctx.imageSmoothingEnabled = false;

	ctx.fillStyle = state.bgHex;
	ctx.fillRect(0, 0, targetW, targetH);

	ctx.fillStyle = state.fgHex;
	for (let y = 0; y < qr.size; y++) {
		const row = qr.modules[y];
		const y0 = Math.round((y + geom.qz) * scale);
		const y1 = Math.round((y + geom.qz + 1) * scale);
		let x = 0;
		while (x < qr.size) {
			if (row[x]) {
				const startX = x;
				while (x < qr.size && row[x]) x++;
				const x0 = Math.round((startX + geom.qz) * scale);
				const x1 = Math.round((x + geom.qz) * scale);
				ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
			} else {
				x++;
			}
		}
	}

	if (geom.hasLabel) {
		const fontPx = Math.round(geom.fontSizeMod * scale);
		ctx.fillStyle = state.fgHex;
		ctx.font = `700 ${fontPx}px ${LABEL_FONT_FAMILY}`;
		ctx.textAlign = "center";
		ctx.textBaseline = "alphabetic";
		ctx.fillText(
			geom.label,
			targetW / 2,
			Math.round(geom.labelBaselineY * scale),
		);
	}

	const fname = buildSlugFilename(
		state.mode,
		state.bottomLabel,
		"png",
		targetW + "px",
	);
	if (canvas.toBlob) {
		canvas.toBlob((blob) => {
			if (blob) {
				triggerBlobDownload(blob, fname);
				if (onToast) onToast("Imagem " + fname + " baixada.");
			}
		}, "image/png");
	} else {
		const dataUrl = canvas.toDataURL("image/png");
		const a = document.createElement("a");
		a.href = dataUrl;
		a.download = fname;
		a.click();
		if (onToast) onToast("Imagem " + fname + " baixada.");
	}
	return fname;
}
