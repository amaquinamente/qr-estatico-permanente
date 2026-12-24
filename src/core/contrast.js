export function normalizeHex(raw) {
	if (!raw) return null;
	let clean = String(raw).trim().replace(/^#/, "");
	if (/^[0-9a-fA-F]{3}$/.test(clean)) {
		clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
	}
	if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
	return "#" + clean.toUpperCase();
}

export function hexToRgb(hex) {
	const h = hex.replace("#", "");
	return {
		r: parseInt(h.substring(0, 2), 16),
		g: parseInt(h.substring(2, 4), 16),
		b: parseInt(h.substring(4, 6), 16),
	};
}

export function getRelativeLuminance(hex) {
	const rgb = hexToRgb(hex);
	const chans = [rgb.r / 255, rgb.g / 255, rgb.b / 255].map((c) =>
		c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4),
	);
	return 0.2126 * chans[0] + 0.7152 * chans[1] + 0.0722 * chans[2];
}

export function analyzeContrast(fgHex, bgHex) {
	const lFg = getRelativeLuminance(fgHex);
	const lBg = getRelativeLuminance(bgHex);
	const ratio = (Math.max(lFg, lBg) + 0.05) / (Math.min(lFg, lBg) + 0.05);
	const inverted = lFg >= lBg;
	let status = "ok";
	if (inverted || ratio < 3.0) {
		status = "err";
	} else if (ratio < 4.5) {
		status = "warn";
	}
	return {
		ratio,
		ratioFormatted: ratio.toFixed(1).replace(".", ",") + " : 1",
		inverted,
		status,
	};
}
