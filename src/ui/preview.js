import { buildSvgElement } from "../core/exporters.js";
import { computePdfGridSpec } from "../core/pdf_exporter.js";
import { ECC_META } from "../core/qr_engine.js";

export function setAlertSegments(container, segments) {
	container.replaceChildren();
	for (const seg of segments) {
		if (typeof seg === "string") {
			container.appendChild(document.createTextNode(seg));
		} else if (seg && seg.strong) {
			const strong = document.createElement("strong");
			strong.textContent = seg.strong;
			container.appendChild(strong);
		}
	}
}

export function renderEmptyPreview(state, ctxInfo, payloadResult) {
	state.lastValidQr = null;
	state.lastPayload = "";
	const paperCard = document.getElementById("paperPreviewCard");
	paperCard.style.display = "none";
	paperCard.replaceChildren();

	document.getElementById("emptyPreviewState").classList.add("is-visible");
	document.getElementById("emptyStateTitle").textContent =
		payloadResult.emptyTitle;
	document.getElementById("emptyStateDesc").textContent =
		payloadResult.emptyDesc;

	const badge = document.getElementById("staticStatusBadge");
	badge.classList.add("badge-neutral");
	document.getElementById("staticStatusText").textContent =
		"Aguardando preenchimento";
	document.getElementById("rawPayloadDisplay").textContent =
		"Nenhum conteúdo codificado no momento.";
	document.getElementById("copyRawPayloadBtn").disabled = true;

	document.getElementById("previewScaleMeta").textContent =
		ctxInfo.cmLabel + " • —";
	document.getElementById("metaVersion").textContent = "—";
	document.getElementById("metaGrid").textContent = "—";
	document.getElementById("metaEcc").textContent = ECC_META[state.ecc].label;
	document.getElementById("metaBytes").textContent = "0 bytes UTF-8";
	document.getElementById("physModuleMmVal").textContent = "—";
	document.getElementById("pdfScaleSummary").textContent =
		"Preencha os dados obrigatórios para calcular o aproveitamento da folha A4.";
}

export function renderOverflowPreview(
	state,
	qrRes,
	onSelectEcc,
	setFieldError,
) {
	state.lastValidQr = null;
	const paperCard = document.getElementById("paperPreviewCard");
	paperCard.style.display = "none";
	paperCard.replaceChildren();

	document.getElementById("emptyPreviewState").classList.add("is-visible");
	document.getElementById("staticStatusBadge").classList.add("badge-err");
	document.getElementById("staticStatusText").textContent =
		"Capacidade excedida";
	document.getElementById("emptyStateTitle").textContent =
		"Capacidade excedida (" +
		qrRes.byteLength.toLocaleString("pt-BR") +
		" bytes)";

	const overflowBtn = document.getElementById("overflowRecoverBtn");
	if (qrRes.suggestedEcc) {
		document.getElementById("emptyStateDesc").textContent =
			"O texto ultrapassa o limite de " +
			qrRes.maxBytesForEcc.toLocaleString("pt-BR") +
			" bytes do nível " +
			ECC_META[state.ecc].shortLabel +
			", mas cabe perfeitamente reduzindo a correção de erro para " +
			qrRes.suggestedEccLabel +
			".";
		overflowBtn.textContent =
			"Mudar correção para " + qrRes.suggestedEccLabel + " e gerar código";
		overflowBtn.classList.remove("is-hidden");
		overflowBtn.onclick = () => onSelectEcc(qrRes.suggestedEcc);
	} else {
		const excess = qrRes.byteLength - qrRes.maxBytesAbsolute;
		document.getElementById("emptyStateDesc").textContent =
			"O limite máximo físico da norma ISO/IEC 18004 (Versão 40) é de " +
			qrRes.maxBytesAbsolute.toLocaleString("pt-BR") +
			" bytes. Reduza ao menos " +
			excess.toLocaleString("pt-BR") +
			" bytes.";
	}

	if (state.mode === "text") {
		setFieldError(
			"plainTextInput",
			"plainTextError",
			"Capacidade excedida para o nível " +
				state.ecc +
				" (" +
				qrRes.byteLength +
				" / " +
				qrRes.maxBytesForEcc +
				" bytes).",
		);
	}

	document.getElementById("previewScaleMeta").textContent =
		"Acima do limite ISO";
	document.getElementById("metaVersion").textContent = "Excedida (> V40)";
	document.getElementById("metaGrid").textContent = "—";
	document.getElementById("metaEcc").textContent = ECC_META[state.ecc].label;
	document.getElementById("metaBytes").textContent =
		qrRes.byteLength.toLocaleString("pt-BR") + " bytes UTF-8";
	document.getElementById("physModuleMmVal").textContent = "—";
	document.getElementById("pdfScaleSummary").textContent =
		"Reduza o conteúdo ou ajuste a correção de erro para liberar o PDF.";
}

export function renderValidPreview(state, ctxInfo, qrRes) {
	state.lastValidQr = qrRes;
	document.getElementById("emptyPreviewState").classList.remove("is-visible");

	const paperCard = document.getElementById("paperPreviewCard");
	paperCard.style.display = "flex";
	paperCard.style.backgroundColor = state.bgHex;
	paperCard.replaceChildren(
		buildSvgElement(document, qrRes, {
			quietZone: state.quietZone,
			bottomLabel: state.bottomLabel,
			fgHex: state.fgHex,
			bgHex: state.bgHex,
		}),
	);

	const badge = document.getElementById("staticStatusBadge");
	const statusText = document.getElementById("staticStatusText");
	if (state.shortenerDomain) {
		badge.classList.add("badge-warn");
		statusText.textContent =
			"Estático com encurtador externo (" + state.shortenerDomain + ")";
	} else {
		statusText.textContent = "100% Estático — Sem redirecionamento";
	}

	document.getElementById("previewScaleMeta").textContent =
		ctxInfo.cmLabel + " • " + qrRes.size + "×" + qrRes.size;
	document.getElementById("metaVersion").textContent =
		"Versão " + qrRes.version;
	document.getElementById("metaGrid").textContent =
		qrRes.size + " × " + qrRes.size + " módulos";
	document.getElementById("metaEcc").textContent = qrRes.eccLabel;
	document.getElementById("metaBytes").textContent =
		qrRes.byteLength.toLocaleString("pt-BR") +
		(qrRes.byteLength === 1 ? " byte UTF-8" : " bytes UTF-8");

	const modMm = state.printMm / (qrRes.size + state.quietZone * 2);
	const modMmFormatted = modMm.toFixed(2).replace(".", ",");
	document.getElementById("physModuleMmVal").textContent =
		modMmFormatted + " mm por módulo";

	if (modMm < 0.4) {
		setAlertSegments(document.getElementById("denseModuleAlertText"), [
			{
				strong: `Código muito denso para impressão em ${ctxInfo.cmLabel} (${modMmFormatted} mm por módulo):`,
			},
			" módulos menores que ",
			{ strong: "0,40 mm" },
			" podem borrar em impressoras comuns. Para leitura segura, escolha um tamanho físico maior (4 cm ou 10 cm), encurte os campos opcionais ou use correção L/M.",
		]);
		document.getElementById("denseModuleAlert").classList.add("is-visible");
	}

	const layoutVal = document.getElementById("pdfLayoutSelect").value;
	const pdfSpec = computePdfGridSpec(qrRes, state, layoutVal);
	document.getElementById("pdfScaleSummary").textContent =
		layoutVal === "single"
			? `Gera 1 código centralizado na folha A4 em escala real 1:1 (${ctxInfo.cmLabel} de largura) com marcas discretas de corte.`
			: `Gera grade com ${pdfSpec.count} códigos (${pdfSpec.cols} × ${pdfSpec.rows}) de ${ctxInfo.cmLabel} na folha A4 com marcas de recorte.`;
}

export function renderExportGate(state, contrast) {
	const contrastBlocked = contrast.status === "err" && !state.contrastOverride;
	const canExport = Boolean(state.lastValidQr) && !contrastBlocked;

	document.getElementById("downloadSvgBtn").disabled = !canExport;
	document.getElementById("downloadPngBtn").disabled = !canExport;
	document.getElementById("downloadPdfBtn").disabled = !canExport;

	const blockNotice = document.getElementById("exportBlockNotice");
	if (state.lastValidQr && contrastBlocked) {
		blockNotice.textContent =
			"Download bloqueado por segurança: restaure o contraste das cores na seção 2 (ou marque a confirmação de risco) para exportar.";
		blockNotice.classList.add("is-visible");
	} else {
		blockNotice.classList.remove("is-visible");
	}
}

export function renderContrastGuard(state, contrast) {
	const guardCard = document.getElementById("contrastGuardCard");
	const cTitle = document.getElementById("contrastStatusTitle");
	const cRatio = document.getElementById("contrastRatioBadge");
	const cDesc = document.getElementById("contrastStatusDesc");
	const recoveryArea = document.getElementById("contrastRecoveryArea");

	guardCard.classList.remove("state-warn", "state-err");
	cRatio.textContent = "Contraste " + contrast.ratioFormatted;

	if (contrast.status === "ok") {
		state.contrastOverride = false;
		document.getElementById("contrastOverrideCheck").checked = false;
		cTitle.textContent = "Pronto para leitura em papel";
		cDesc.textContent =
			"Módulos escuros sobre fundo claro com contraste forte e seguro para qualquer câmera.";
		recoveryArea.classList.remove("is-visible");
	} else if (contrast.status === "warn") {
		state.contrastOverride = false;
		document.getElementById("contrastOverrideCheck").checked = false;
		guardCard.classList.add("state-warn");
		cTitle.textContent = "Contraste moderado — atenção à iluminação";
		cDesc.textContent =
			"Entre 3,0:1 e 4,5:1 a leitura pode falhar em ambientes com meia-luz ou papel fosco/kraft.";
		recoveryArea.classList.remove("is-visible");
	} else {
		guardCard.classList.add("state-err");
		recoveryArea.classList.add("is-visible");
		cTitle.textContent = contrast.inverted
			? "Bloqueio de segurança: polaridade invertida ou nula"
			: "Bloqueio de segurança: contraste insuficiente (< 3,0:1)";
		cDesc.textContent = contrast.inverted
			? "Os módulos estão mais claros (ou iguais) ao fundo. Câmeras de celular procuram quadrados escuros cercados por margem clara no papel e falham em códigos invertidos."
			: "A diferença entre módulos e papel é fraca demais para leitura confiável por câmeras.";
	}

	document.querySelectorAll(".swatch-pill").forEach((btn) => {
		const match =
			btn.getAttribute("data-fg") === state.fgHex &&
			btn.getAttribute("data-bg") === state.bgHex;
		btn.classList.toggle("is-active", match);
	});
}
