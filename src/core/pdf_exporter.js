import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { hexToRgb } from "./contrast.js";
import { buildSlugFilename, triggerBlobDownload } from "./exporters.js";
import { PRINT_CONTEXTS } from "./payload.js";
import { computeCardGeometry } from "./qr_engine.js";

const MM_TO_PT = 72 / 25.4;
const A4_WIDTH_PT = 210 * MM_TO_PT;
const A4_HEIGHT_PT = 297 * MM_TO_PT;

export function sanitizeForWinAnsi(font, rawText) {
	const text = String(rawText || "").normalize("NFC");
	const supported = new Set(font.getCharacterSet());
	let out = "";
	let replacedCount = 0;
	for (const ch of text) {
		if (supported.has(ch.codePointAt(0))) {
			out += ch;
		} else {
			out += "?";
			replacedCount++;
		}
	}
	return { text: out, replacedCount };
}

export function computePdfGridSpec(qr, options, layoutMode) {
	const geom = computeCardGeometry(
		qr.size,
		options.quietZone,
		options.bottomLabel,
	);
	const cardWMm = options.printMm;
	const cardHMm = cardWMm * (geom.totalH / geom.totalW);

	if (layoutMode === "single") {
		return {
			cols: 1,
			rows: 1,
			count: 1,
			cardWMm,
			cardHMm,
			cardWPt: cardWMm * MM_TO_PT,
			cardHPt: cardHMm * MM_TO_PT,
			gapPt: 0,
			pageW: A4_WIDTH_PT,
			pageH: A4_HEIGHT_PT,
			geom,
		};
	}

	const availWMm = 210 - 28;
	const availHMm = 297 - 38;
	const gapMm = cardWMm <= 30 ? 6 : cardWMm <= 50 ? 8 : 12;
	const cols = Math.max(1, Math.floor((availWMm + gapMm) / (cardWMm + gapMm)));
	const rows = Math.max(1, Math.floor((availHMm + gapMm) / (cardHMm + gapMm)));

	return {
		cols,
		rows,
		count: cols * rows,
		cardWMm,
		cardHMm,
		cardWPt: cardWMm * MM_TO_PT,
		cardHPt: cardHMm * MM_TO_PT,
		gapPt: gapMm * MM_TO_PT,
		pageW: A4_WIDTH_PT,
		pageH: A4_HEIGHT_PT,
		geom,
	};
}

function drawCornerTrimMarks(page, xPt, yBottomPt, wPt, hPt) {
	const off = 2.5;
	const len = 7.5;
	const left = xPt - off;
	const right = xPt + wPt + off;
	const bot = yBottomPt - off;
	const top = yBottomPt + hPt + off;
	const color = rgb(0.62, 0.62, 0.6);
	const thickness = 0.35;

	const segments = [
		[
			{ x: left - len, y: bot },
			{ x: left, y: bot },
		],
		[
			{ x: left, y: bot - len },
			{ x: left, y: bot },
		],
		[
			{ x: right, y: bot },
			{ x: right + len, y: bot },
		],
		[
			{ x: right, y: bot - len },
			{ x: right, y: bot },
		],
		[
			{ x: left - len, y: top },
			{ x: left, y: top },
		],
		[
			{ x: left, y: top },
			{ x: left, y: top + len },
		],
		[
			{ x: right, y: top },
			{ x: right + len, y: top },
		],
		[
			{ x: right, y: top },
			{ x: right, y: top + len },
		],
	];

	for (const [start, end] of segments) {
		page.drawLine({ start, end, thickness, color });
	}
}

function drawQrRowRuns(page, row, yBotPt, cardLeft, qz, modPt, fgColor) {
	let mx = 0;
	while (mx < row.length) {
		if (!row[mx]) {
			mx++;
			continue;
		}
		const startX = mx;
		while (mx < row.length && row[mx]) mx++;
		page.drawRectangle({
			x: cardLeft + (qz + startX) * modPt,
			y: yBotPt,
			width: (mx - startX) * modPt,
			height: modPt,
			color: fgColor,
		});
	}
}

function drawPdfCard(ctx, cardLeft, cardTop) {
	const {
		page,
		qr,
		spec,
		modPt,
		fgColor,
		bgColor,
		borderColor,
		fontBold,
		labelText,
	} = ctx;
	const { geom } = spec;
	const cardBottom = cardTop - spec.cardHPt;

	page.drawRectangle({
		x: cardLeft,
		y: cardBottom,
		width: spec.cardWPt,
		height: spec.cardHPt,
		color: bgColor,
		borderColor,
		borderWidth: 0.25,
	});

	for (let my = 0; my < qr.size; my++) {
		const rowBotPt = cardTop - (geom.qz + my + 1) * modPt;
		drawQrRowRuns(
			page,
			qr.modules[my],
			rowBotPt,
			cardLeft,
			geom.qz,
			modPt,
			fgColor,
		);
	}

	if (geom.hasLabel) {
		let fontPt = geom.fontSizeMod * modPt;
		const maxLabelW = spec.cardWPt * 0.92;
		let measuredW = fontBold.widthOfTextAtSize(labelText, fontPt);
		if (measuredW > maxLabelW && measuredW > 0) {
			fontPt *= maxLabelW / measuredW;
			measuredW = fontBold.widthOfTextAtSize(labelText, fontPt);
		}
		page.drawText(labelText, {
			x: cardLeft + (spec.cardWPt - measuredW) / 2,
			y: cardTop - geom.labelBaselineY * modPt,
			size: fontPt,
			font: fontBold,
			color: fgColor,
		});
	}

	drawCornerTrimMarks(page, cardLeft, cardBottom, spec.cardWPt, spec.cardHPt);
}

export async function buildPdfBytes(qr, options, layoutMode) {
	const spec = computePdfGridSpec(qr, options, layoutMode);
	const { geom } = spec;

	const pdfDoc = await PDFDocument.create();
	pdfDoc.setTitle("QR Code Estático Permanente — ISO/IEC 18004");
	pdfDoc.setProducer("qr-estatico-permanente");
	pdfDoc.setCreator("qr-estatico-permanente");

	const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
	const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
	const page = pdfDoc.addPage([spec.pageW, spec.pageH]);

	const fgRaw = hexToRgb(options.fgHex);
	const bgRaw = hexToRgb(options.bgHex);
	const labelSanitized = geom.hasLabel
		? sanitizeForWinAnsi(fontBold, geom.label)
		: { text: "", replacedCount: 0 };

	const cardCtx = {
		page,
		qr,
		spec,
		modPt: spec.cardWPt / geom.totalW,
		fgColor: rgb(fgRaw.r / 255, fgRaw.g / 255, fgRaw.b / 255),
		bgColor: rgb(bgRaw.r / 255, bgRaw.g / 255, bgRaw.b / 255),
		borderColor: rgb(0.86, 0.86, 0.84),
		fontBold,
		labelText: labelSanitized.text,
	};

	const totalBlockW = spec.cols * spec.cardWPt + (spec.cols - 1) * spec.gapPt;
	const totalBlockH = spec.rows * spec.cardHPt + (spec.rows - 1) * spec.gapPt;
	const startX = (spec.pageW - totalBlockW) / 2;
	const startTopY = (spec.pageH + totalBlockH) / 2 + 12;

	for (let r = 0; r < spec.rows; r++) {
		for (let c = 0; c < spec.cols; c++) {
			const cardLeft = startX + c * (spec.cardWPt + spec.gapPt);
			const cardTop = startTopY - r * (spec.cardHPt + spec.gapPt);
			drawPdfCard(cardCtx, cardLeft, cardTop);
		}
	}

	const ctxInfo = PRINT_CONTEXTS[String(options.printMm)] || PRINT_CONTEXTS[40];
	const footerLine = `QR Code Estatico Permanente (ISO/IEC 18004)  •  Escala real 1:1 (${ctxInfo.cmLabel})  •  Imprimir em 100% (Tamanho real / Sem ajuste de margem)`;
	page.drawText(footerLine, {
		x: 42,
		y: 26,
		size: 7.5,
		font: fontRegular,
		color: rgb(0.42, 0.42, 0.4),
	});

	const bytes = await pdfDoc.save();
	return {
		bytes,
		spec,
		replacedLabelChars: labelSanitized.replacedCount,
	};
}

export async function exportPdfFile(qr, state, layoutMode, onToast) {
	const { bytes, replacedLabelChars } = await buildPdfBytes(
		qr,
		state,
		layoutMode,
	);
	const blob = new Blob([bytes], { type: "application/pdf" });
	const suffix = layoutMode === "grid" ? "grade-a4" : "folha-a4";
	const fname = buildSlugFilename(state.mode, state.bottomLabel, "pdf", suffix);
	triggerBlobDownload(blob, fname);
	if (onToast) {
		const extra =
			replacedLabelChars > 0
				? ` (${replacedLabelChars} caractere(s) fora do padrão WinAnsi substituído(s) por "?" no rótulo do PDF.)`
				: "";
		onToast("PDF vetorial " + fname + " baixado." + extra);
	}
	return fname;
}
