import { normalizeHex } from "../core/contrast.js";
import { exportPngFile, exportSvgFile } from "../core/exporters.js";
import {
	extractBrazilPhoneDigits,
	formatBrazilPhone,
} from "../core/payload.js";
import { exportPdfFile } from "../core/pdf_exporter.js";

function fallbackCopyText(text) {
	const ta = document.createElement("textarea");
	ta.value = text;
	ta.className = "sr-copy-buffer";
	document.body.appendChild(ta);
	ta.select();
	try {
		document.execCommand("copy");
	} catch {
		/* ignore */
	}
	document.body.removeChild(ta);
}

function bindTabs(state, renderAll) {
	const tabs = Array.from(document.querySelectorAll(".mode-tab"));
	function activateMode(modeName, focusTab) {
		state.mode = modeName;
		for (const t of tabs) {
			const active = t.getAttribute("data-mode") === modeName;
			t.setAttribute("aria-selected", active ? "true" : "false");
			t.tabIndex = active ? 0 : -1;
			if (active && focusTab) t.focus();
		}
		for (const p of document.querySelectorAll(".mode-panel")) {
			p.classList.toggle("is-active", p.id === "panel-" + modeName);
		}
		renderAll();
	}

	tabs.forEach((tab, idx) => {
		tab.tabIndex = idx === 0 ? 0 : -1;
		tab.addEventListener("click", () =>
			activateMode(tab.getAttribute("data-mode"), false),
		);
		tab.addEventListener("keydown", (ev) => {
			if (ev.key !== "ArrowRight" && ev.key !== "ArrowLeft") return;
			ev.preventDefault();
			const nextIdx =
				ev.key === "ArrowRight"
					? (idx + 1) % tabs.length
					: (idx - 1 + tabs.length) % tabs.length;
			activateMode(tabs[nextIdx].getAttribute("data-mode"), true);
		});
	});
}

function bindColorControls(state, setColors, renderAll) {
	for (const btn of document.querySelectorAll(".swatch-pill")) {
		btn.addEventListener("click", () => {
			setColors(btn.getAttribute("data-fg"), btn.getAttribute("data-bg"));
		});
	}

	const fgPicker = document.getElementById("fgColorPicker");
	const fgHexInp = document.getElementById("fgHexInput");
	const bgPicker = document.getElementById("bgColorPicker");
	const bgHexInp = document.getElementById("bgHexInput");

	fgPicker.addEventListener("input", () => {
		state.fgHex = fgPicker.value.toUpperCase();
		fgHexInp.value = state.fgHex;
		renderAll();
	});
	bgPicker.addEventListener("input", () => {
		state.bgHex = bgPicker.value.toUpperCase();
		bgHexInp.value = state.bgHex;
		renderAll();
	});
	fgHexInp.addEventListener("input", () => {
		const norm = normalizeHex(fgHexInp.value);
		if (!norm) return;
		state.fgHex = norm;
		fgPicker.value = norm;
		renderAll();
	});
	fgHexInp.addEventListener("blur", () => {
		fgHexInp.value = state.fgHex;
	});
	bgHexInp.addEventListener("input", () => {
		const norm = normalizeHex(bgHexInp.value);
		if (!norm) return;
		state.bgHex = norm;
		bgPicker.value = norm;
		renderAll();
	});
	bgHexInp.addEventListener("blur", () => {
		bgHexInp.value = state.bgHex;
	});

	document
		.getElementById("swapColorsBtn")
		.addEventListener("click", () => setColors(state.bgHex, state.fgHex));
	document
		.getElementById("restoreContrastBtn")
		.addEventListener("click", () => {
			state.contrastOverride = false;
			document.getElementById("contrastOverrideCheck").checked = false;
			setColors("#000000", "#FFFFFF");
		});
	document
		.getElementById("contrastOverrideCheck")
		.addEventListener("change", (ev) => {
			state.contrastOverride = ev.target.checked;
			renderAll();
		});
}

function bindPayloadInputs(renderAll) {
	const urlInput = document.getElementById("urlInput");
	urlInput.addEventListener("input", renderAll);
	document.getElementById("clearUrlBtn").addEventListener("click", () => {
		urlInput.value = "";
		urlInput.focus();
		renderAll();
	});
	document.getElementById("applyHttpsBtn").addEventListener("click", () => {
		const v = urlInput.value.trim();
		if (v && !/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(v)) {
			urlInput.value = "https://" + v;
			renderAll();
		}
	});

	const waPhoneInput = document.getElementById("waPhoneInput");
	waPhoneInput.addEventListener("input", () => {
		const formatted = formatBrazilPhone(
			extractBrazilPhoneDigits(waPhoneInput.value),
		);
		if (waPhoneInput.value !== formatted) waPhoneInput.value = formatted;
		renderAll();
	});
	document
		.getElementById("waMessageInput")
		.addEventListener("input", renderAll);

	document.getElementById("wifiSsidInput").addEventListener("input", renderAll);
	const wifiSec = document.getElementById("wifiSecuritySelect");
	const wifiPass = document.getElementById("wifiPassInput");
	const togglePassBtn = document.getElementById("toggleWifiPassBtn");
	wifiSec.addEventListener("change", () => {
		const isOpen = wifiSec.value === "nopass";
		wifiPass.disabled = isOpen;
		togglePassBtn.disabled = isOpen;
		if (isOpen) wifiPass.value = "";
		document.getElementById("wifiPassReqTag").textContent = isOpen
			? "Desativada (Rede aberta)"
			: "Obrigatória";
		renderAll();
	});
	wifiPass.addEventListener("input", renderAll);
	togglePassBtn.addEventListener("click", () => {
		const isPwd = wifiPass.type === "password";
		wifiPass.type = isPwd ? "text" : "password";
		togglePassBtn.textContent = isPwd ? "Ocultar" : "Mostrar";
		togglePassBtn.setAttribute(
			"aria-label",
			isPwd ? "Ocultar senha" : "Mostrar senha",
		);
	});
	document
		.getElementById("wifiHiddenCheck")
		.addEventListener("change", renderAll);

	for (const id of [
		"vcNameInput",
		"vcOrgInput",
		"vcTitleInput",
		"vcTelInput",
		"vcEmailInput",
		"vcUrlInput",
	]) {
		document.getElementById(id).addEventListener("input", renderAll);
	}

	const plainInput = document.getElementById("plainTextInput");
	plainInput.addEventListener("input", renderAll);
	document.getElementById("clearTextBtn").addEventListener("click", () => {
		plainInput.value = "";
		plainInput.focus();
		renderAll();
	});
}

function bindPrintAndExports(
	state,
	setEccLevel,
	renderAll,
	flashExportToast,
	showRuntimeError,
) {
	for (const btn of document.querySelectorAll("[data-ecc]")) {
		btn.addEventListener("click", () =>
			setEccLevel(btn.getAttribute("data-ecc")),
		);
	}
	for (const btn of document.querySelectorAll("[data-qz]")) {
		btn.addEventListener("click", () => {
			const qzVal = Math.max(4, parseInt(btn.getAttribute("data-qz"), 10) || 4);
			state.quietZone = qzVal;
			for (const b of document.querySelectorAll("[data-qz]")) {
				b.setAttribute(
					"aria-pressed",
					parseInt(b.getAttribute("data-qz"), 10) === qzVal ? "true" : "false",
				);
			}
			renderAll();
		});
	}

	const bottomLabelInput = document.getElementById("bottomLabelInput");
	bottomLabelInput.addEventListener("input", () => {
		state.bottomLabel = bottomLabelInput.value;
		renderAll();
	});
	document.getElementById("clearLabelBtn").addEventListener("click", () => {
		bottomLabelInput.value = "";
		state.bottomLabel = "";
		renderAll();
	});
	for (const chip of document.querySelectorAll("[data-label-chip]")) {
		chip.addEventListener("click", () => {
			const val = chip.getAttribute("data-label-chip");
			bottomLabelInput.value = val;
			state.bottomLabel = val;
			renderAll();
		});
	}

	for (const btn of document.querySelectorAll("[data-print-mm]")) {
		btn.addEventListener("click", () => {
			const mm = parseInt(btn.getAttribute("data-print-mm"), 10) || 40;
			state.printMm = mm;
			for (const b of document.querySelectorAll("[data-print-mm]")) {
				b.setAttribute(
					"aria-pressed",
					parseInt(b.getAttribute("data-print-mm"), 10) === mm
						? "true"
						: "false",
				);
			}
			renderAll();
		});
	}

	document
		.getElementById("pdfLayoutSelect")
		.addEventListener("change", renderAll);

	document.getElementById("copyRawPayloadBtn").addEventListener("click", () => {
		if (!state.lastPayload) return;
		const labelSpan = document.getElementById("copyRawBtnText");
		const showCopied = () => {
			labelSpan.textContent = "Conteúdo copiado!";
			setTimeout(() => {
				labelSpan.textContent = "Copiar conteúdo exato";
			}, 2200);
		};
		if (navigator.clipboard?.writeText) {
			navigator.clipboard
				.writeText(state.lastPayload)
				.then(showCopied)
				.catch(() => {
					fallbackCopyText(state.lastPayload);
					showCopied();
				});
		} else {
			fallbackCopyText(state.lastPayload);
			showCopied();
		}
	});

	document.getElementById("downloadSvgBtn").addEventListener("click", () => {
		if (state.lastValidQr)
			exportSvgFile(state.lastValidQr, state, flashExportToast);
	});
	document.getElementById("downloadPngBtn").addEventListener("click", () => {
		if (!state.lastValidQr) return;
		const targetW =
			parseInt(document.getElementById("pngSizeSelect").value, 10) || 2048;
		exportPngFile(state.lastValidQr, state, targetW, flashExportToast);
	});
	document.getElementById("downloadPdfBtn").addEventListener("click", () => {
		if (!state.lastValidQr) return;
		const layoutMode = document.getElementById("pdfLayoutSelect").value;
		exportPdfFile(state.lastValidQr, state, layoutMode, flashExportToast).catch(
			(err) => {
				showRuntimeError(err?.message ? err.message : "Falha ao gerar PDF.");
			},
		);
	});
}

export function bindAllEvents(deps) {
	bindTabs(deps.state, deps.renderAll);
	bindColorControls(deps.state, deps.setColors, deps.renderAll);
	bindPayloadInputs(deps.renderAll);
	bindPrintAndExports(
		deps.state,
		deps.setEccLevel,
		deps.renderAll,
		deps.flashExportToast,
		deps.showRuntimeError,
	);
}
