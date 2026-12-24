import QRCode from "qrcode";

export const ECC_META = {
	L: {
		ordinal: 0,
		maxBytes: 2953,
		label: "Nível L (7%)",
		shortLabel: "L (7%)",
	},
	M: {
		ordinal: 1,
		maxBytes: 2331,
		label: "Nível M (15%)",
		shortLabel: "M (15%)",
	},
	Q: {
		ordinal: 2,
		maxBytes: 1663,
		label: "Nível Q (25%)",
		shortLabel: "Q (25%)",
	},
	H: {
		ordinal: 3,
		maxBytes: 1273,
		label: "Nível H (30%)",
		shortLabel: "H (30%)",
	},
};

const utf8Encoder = new TextEncoder();

export function getMaxByteCapacity(eccKey) {
	return (ECC_META[eccKey] || ECC_META.M).maxBytes;
}

export function getUtf8ByteLength(text) {
	return utf8Encoder.encode(String(text || "")).length;
}

export function encodeText(text, eccKey) {
	const safeEcc = ECC_META[eccKey] ? eccKey : "M";
	const utf8Bytes = utf8Encoder.encode(String(text));
	const byteLen = utf8Bytes.length;
	const maxBytesForEcc = getMaxByteCapacity(safeEcc);

	if (byteLen > maxBytesForEcc) {
		const fallbackOrder = ["Q", "M", "L"];
		let suggestedEcc = null;
		for (const cand of fallbackOrder) {
			if (
				ECC_META[cand].ordinal < ECC_META[safeEcc].ordinal &&
				byteLen <= getMaxByteCapacity(cand)
			) {
				suggestedEcc = cand;
				break;
			}
		}
		return {
			overflow: true,
			byteLength: byteLen,
			maxBytesForEcc,
			maxBytesAbsolute: getMaxByteCapacity("L"),
			suggestedEcc,
			suggestedEccLabel: suggestedEcc
				? ECC_META[suggestedEcc].shortLabel
				: null,
		};
	}

	const qr = QRCode.create([{ data: utf8Bytes, mode: "byte" }], {
		errorCorrectionLevel: safeEcc,
	});

	const size = qr.modules.size;
	const modules = [];
	for (let y = 0; y < size; y++) {
		const row = [];
		for (let x = 0; x < size; x++) {
			row.push(Boolean(qr.modules.get(y, x)));
		}
		modules.push(row);
	}

	return {
		overflow: false,
		version: qr.version,
		size,
		mask: qr.maskPattern,
		ecc: safeEcc,
		eccLabel: ECC_META[safeEcc].label,
		byteLength: byteLen,
		modules,
	};
}

export function computeCardGeometry(qrSize, quietZone, labelText) {
	const qz = Math.max(4, Number(quietZone) || 4);
	const totalW = qrSize + qz * 2;
	const cleanLabel = String(labelText || "").trim();
	const hasLabel = cleanLabel.length > 0;
	// Keep mandatory quiet zone on all 4 sides; label band sits strictly outside bottom quiet zone
	const fontSizeMod = Math.max(2.1, totalW * 0.068);
	const extraLabelH = hasLabel ? fontSizeMod * 1.65 : 0;
	const totalH = totalW + extraLabelH;
	const labelBaselineY = totalW + fontSizeMod * 0.92;
	return {
		qz,
		qrSize,
		totalW,
		totalH,
		hasLabel,
		label: cleanLabel,
		fontSizeMod,
		labelBaselineY,
	};
}
