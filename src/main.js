import "./styles.css";
import { analyzeContrast } from "./core/contrast.js";
import { buildModePayload, PRINT_CONTEXTS } from "./core/payload.js";
import {
	encodeText,
	getMaxByteCapacity,
	getUtf8ByteLength,
} from "./core/qr_engine.js";
import { bindAllEvents } from "./ui/bindings.js";
import {
	renderContrastGuard,
	renderEmptyPreview,
	renderExportGate,
	renderOverflowPreview,
	renderValidPreview,
	setAlertSegments,
} from "./ui/preview.js";
import { initThemePolarity } from "./ui/theme.js";

function showRuntimeError(msg) {
	const banner = document.getElementById("runtimeErrorBanner");
	if (!banner) return;
	banner.textContent = "Falha interna detectada na interface: " + msg;
	banner.classList.add("is-visible");
}

window.addEventListener("error", (ev) => {
	showRuntimeError(ev?.message ? ev.message : "Erro inesperado de execução.");
});

window.addEventListener("unhandledrejection", (ev) => {
	const reason = ev?.reason
		? ev.reason.message || String(ev.reason)
		: "Promessa rejeitada.";
	showRuntimeError(reason);
});

const state = {
	mode: "url",
	ecc: "M",
	quietZone: 4,
	fgHex: "#000000",
	bgHex: "#FFFFFF",
	contrastOverride: false,
	bottomLabel: "Cardápio Digital",
	printMm: 40,
	pngSize: 2048,
	pdfLayout: "single",
	lastValidQr: null,
	lastPayload: "",
	shortenerDomain: null,
};

let toastTimer = null;

function flashExportToast(text) {
	const toast = document.getElementById("exportToast");
	toast.textContent = text;
	toast.classList.add("is-visible");
	if (toastTimer) clearTimeout(toastTimer);
	toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 3800);
}

function clearAllFieldErrors() {
	for (const id of [
		"urlError",
		"waPhoneError",
		"wifiSsidError",
		"wifiPassError",
		"vcNameError",
		"vcEmailError",
		"plainTextError",
	]) {
		const el = document.getElementById(id);
		if (el) {
			el.textContent = "";
			el.classList.remove("is-visible");
		}
	}
	for (const id of [
		"urlInput",
		"waPhoneInput",
		"wifiSsidInput",
		"wifiPassInput",
		"vcNameInput",
		"vcEmailInput",
		"plainTextInput",
	]) {
		const el = document.getElementById(id);
		if (el) el.classList.remove("has-error");
	}
}

function setFieldError(inputId, errorId, message) {
	const inp = document.getElementById(inputId);
	const err = document.getElementById(errorId);
	if (inp) inp.classList.add("has-error");
	if (err) {
		err.textContent = message;
		err.classList.add("is-visible");
	}
}

function readCurrentFields() {
	return {
		url: document.getElementById("urlInput").value,
		waPhone: document.getElementById("waPhoneInput").value,
		waMessage: document.getElementById("waMessageInput").value,
		wifiSsid: document.getElementById("wifiSsidInput").value,
		wifiSecurity: document.getElementById("wifiSecuritySelect").value,
		wifiPass: document.getElementById("wifiPassInput").value,
		wifiHidden: document.getElementById("wifiHiddenCheck").checked,
		vcName: document.getElementById("vcNameInput").value,
		vcOrg: document.getElementById("vcOrgInput").value,
		vcTitle: document.getElementById("vcTitleInput").value,
		vcTel: document.getElementById("vcTelInput").value,
		vcEmail: document.getElementById("vcEmailInput").value,
		vcUrl: document.getElementById("vcUrlInput").value,
		plainText: document.getElementById("plainTextInput").value,
	};
}

function updatePlainTextMeter(rawPlain) {
	const plainBytes = getUtf8ByteLength(rawPlain);
	const maxBytes = getMaxByteCapacity(state.ecc);
	document.getElementById("textByteCounter").textContent =
		plainBytes.toLocaleString("pt-BR") +
		(plainBytes === 1 ? " byte UTF-8 utilizado" : " bytes UTF-8 utilizados");
	document.getElementById("textCapacityStatus").textContent =
		"Limite no nível " +
		state.ecc +
		": " +
		maxBytes.toLocaleString("pt-BR") +
		" bytes";
	const pct = Math.min(100, (plainBytes / maxBytes) * 100);
	const bar = document.getElementById("textByteBar");
	bar.style.width = pct.toFixed(1) + "%";
	bar.style.backgroundColor =
		plainBytes > maxBytes
			? "var(--err-dot)"
			: pct > 80
				? "var(--warn-dot)"
				: "var(--accent)";
}

function renderAll() {
	clearAllFieldErrors();
	state.shortenerDomain = null;
	document.getElementById("urlHttpsHelper").classList.remove("is-visible");
	document.getElementById("urlShortenerAlert").classList.remove("is-visible");

	const fields = readCurrentFields();
	updatePlainTextMeter(fields.plainText);
	const payloadResult = buildModePayload(state.mode, fields);

	if (payloadResult.showHttpsHelper) {
		document.getElementById("urlHttpsHelper").classList.add("is-visible");
	}
	if (payloadResult.error) {
		setFieldError(
			payloadResult.error.inputId,
			payloadResult.error.errorId,
			payloadResult.error.message,
		);
	}
	if (payloadResult.shortenerDomain) {
		state.shortenerDomain = payloadResult.shortenerDomain;
		setAlertSegments(document.getElementById("urlShortenerText"), [
			{
				strong: `Alerta de link encurtado ou intermediário (${payloadResult.shortenerDomain}):`,
			},
			" mesmo gravado em um QR Code estático, esse endereço depende de um redirecionador externo. Se o link encurtado expirar, atingir limite ou sair do ar, o material impresso deixará de funcionar. Prefira colar o endereço final direto da sua página.",
		]);
		document.getElementById("urlShortenerAlert").classList.add("is-visible");
	}

	const contrast = analyzeContrast(state.fgHex, state.bgHex);
	renderContrastGuard(state, contrast);

	const badge = document.getElementById("staticStatusBadge");
	badge.classList.remove("badge-warn", "badge-err", "badge-neutral");
	const overflowBtn = document.getElementById("overflowRecoverBtn");
	overflowBtn.classList.add("is-hidden");
	overflowBtn.onclick = null;
	document.getElementById("denseModuleAlert").classList.remove("is-visible");

	const ctxInfo = PRINT_CONTEXTS[String(state.printMm)];
	document.getElementById("physDistanceVal").textContent = ctxInfo.distance;

	if (!payloadResult.valid) {
		renderEmptyPreview(state, ctxInfo, payloadResult);
	} else {
		state.lastPayload = payloadResult.payload;
		document.getElementById("rawPayloadDisplay").textContent =
			payloadResult.payload;
		document.getElementById("copyRawPayloadBtn").disabled = false;
		const qrRes = encodeText(payloadResult.payload, state.ecc);
		if (qrRes.overflow) {
			renderOverflowPreview(state, qrRes, setEccLevel, setFieldError);
		} else {
			renderValidPreview(state, ctxInfo, qrRes);
		}
	}

	renderExportGate(state, contrast);
}

function setEccLevel(newEcc) {
	state.ecc = newEcc;
	for (const btn of document.querySelectorAll("[data-ecc]")) {
		btn.setAttribute(
			"aria-pressed",
			btn.getAttribute("data-ecc") === newEcc ? "true" : "false",
		);
	}
	renderAll();
}

function setColors(fg, bg) {
	state.fgHex = fg;
	state.bgHex = bg;
	document.getElementById("fgColorPicker").value = fg;
	document.getElementById("fgHexInput").value = fg;
	document.getElementById("bgColorPicker").value = bg;
	document.getElementById("bgHexInput").value = bg;
	renderAll();
}

function registerServiceWorker() {
	if (!("serviceWorker" in navigator)) return;
	if (
		location.protocol !== "https:" &&
		location.hostname !== "localhost" &&
		location.hostname !== "127.0.0.1"
	) {
		return;
	}
	window.addEventListener("load", () => {
		navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(() => {
			/* ignore registration errors in unsupported contexts */
		});
	});
}

try {
	initThemePolarity();
	bindAllEvents({
		state,
		renderAll,
		setColors,
		setEccLevel,
		flashExportToast,
		showRuntimeError,
	});
	renderAll();
	registerServiceWorker();
} catch (err) {
	showRuntimeError(err?.message ? err.message : String(err));
}
