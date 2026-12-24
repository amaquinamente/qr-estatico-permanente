export const KNOWN_SHORTENERS = [
	"bit.ly",
	"bitly.com",
	"tinyurl.com",
	"t.co",
	"rb.gy",
	"linktr.ee",
	"cutt.ly",
	"is.gd",
	"me-qr.com",
	"qr.io",
	"qrco.de",
	"shorturl.at",
	"rebrand.ly",
	"ow.ly",
	"tiny.cc",
	"v.gd",
	"buff.ly",
	"qrfy.com",
];

export const PRINT_CONTEXTS = {
	25: { cmLabel: "2,5 cm", distance: "15 a 25 cm", widthMm: 25 },
	40: { cmLabel: "4,0 cm", distance: "25 a 45 cm", widthMm: 40 },
	100: { cmLabel: "10,0 cm", distance: "80 cm a 1,5 m", widthMm: 100 },
};

export function escapeWifiField(str) {
	return String(str).replace(/([\\;,:"])/g, "\\$1");
}

export function escapeVCardField(str) {
	return String(str)
		.replace(/\\/g, "\\\\")
		.replace(/\r?\n/g, "\\n")
		.replace(/;/g, "\\;")
		.replace(/,/g, "\\,");
}

export function extractBrazilPhoneDigits(inputVal) {
	let digits = String(inputVal || "").replace(/\D+/g, "");
	if (
		(digits.length === 12 || digits.length === 13) &&
		digits.indexOf("55") === 0
	) {
		digits = digits.slice(2);
	}
	return digits.slice(0, 11);
}

export function formatBrazilPhone(digits) {
	if (!digits) return "";
	if (digits.length <= 2) return "(" + digits;
	if (digits.length <= 6)
		return "(" + digits.slice(0, 2) + ") " + digits.slice(2);
	if (digits.length <= 10) {
		return (
			"(" +
			digits.slice(0, 2) +
			") " +
			digits.slice(2, 6) +
			"-" +
			digits.slice(6)
		);
	}
	return (
		"(" +
		digits.slice(0, 2) +
		") " +
		digits.slice(2, 7) +
		"-" +
		digits.slice(7, 11)
	);
}

export function detectShortenerHost(rawUrl) {
	const trimmed = String(rawUrl || "").trim();
	if (!trimmed) return null;
	const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
		? trimmed
		: "https://" + trimmed;
	try {
		const parsed = new URL(candidate);
		const host = parsed.hostname
			.toLowerCase()
			.replace(/^www\./, "")
			.replace(/\.+$/, "");
		for (const dom of KNOWN_SHORTENERS) {
			if (host === dom || host.endsWith("." + dom)) {
				return host;
			}
		}
	} catch {
		return null;
	}
	return null;
}

function buildUrlPayload(fields) {
	const urlVal = String(fields.url || "").trim();
	if (!urlVal) {
		return {
			valid: false,
			emptyTitle: "Informe o endereço do site ou link",
			emptyDesc:
				"Digite ou cole o endereço completo da página (ex.: https://seucomercio.com.br) para gerar o QR Code.",
		};
	}
	if (/\s/.test(urlVal)) {
		return {
			valid: false,
			error: {
				inputId: "urlInput",
				errorId: "urlError",
				message: "O endereço não pode conter espaços em branco.",
			},
			emptyTitle: "Endereço com formato inválido",
			emptyDesc:
				"Remova os espaços em branco do endereço digitado para gerar um link válido.",
		};
	}

	const hasProtocol = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(urlVal);
	const showHttpsHelper = !hasProtocol && urlVal.indexOf(".") !== -1;
	const testCandidate = hasProtocol ? urlVal : "https://" + urlVal;

	try {
		const parsed = new URL(testCandidate);
		if (!parsed.hostname || parsed.hostname.indexOf(".") === -1) {
			return {
				valid: false,
				showHttpsHelper,
				error: {
					inputId: "urlInput",
					errorId: "urlError",
					message: "Informe um domínio completo (ex.: padariacentral.com.br).",
				},
				emptyTitle: "Domínio incompleto",
				emptyDesc:
					"Inclua a extensão do site (como .com.br, .org ou .net) para que o celular reconheça o link.",
			};
		}
	} catch {
		return {
			valid: false,
			showHttpsHelper,
			error: {
				inputId: "urlInput",
				errorId: "urlError",
				message:
					"Verifique o endereço digitado. Exemplo válido: https://seusite.com.br",
			},
			emptyTitle: "Endereço inválido",
			emptyDesc: "Corrija o endereço do site para gerar o QR Code.",
		};
	}

	return {
		valid: true,
		payload: urlVal,
		showHttpsHelper,
		shortenerDomain: detectShortenerHost(urlVal),
	};
}

function buildWhatsappPayload(fields) {
	const digits = extractBrazilPhoneDigits(fields.waPhone || "");
	const msg = String(fields.waMessage || "").trim();

	if (!digits) {
		return {
			valid: false,
			emptyTitle: "Informe o número de WhatsApp",
			emptyDesc:
				"Digite o DDD e o número de telefone com 10 ou 11 dígitos para criar o link direto wa.me.",
		};
	}

	const ddd = parseInt(digits.slice(0, 2), 10);
	const validDdd = ddd >= 11 && ddd <= 99 && ddd % 10 !== 0;
	if ((digits.length !== 10 && digits.length !== 11) || !validDdd) {
		return {
			valid: false,
			error: {
				inputId: "waPhoneInput",
				errorId: "waPhoneError",
				message:
					"Informe um DDD válido e número com 10 ou 11 dígitos (ex.: (11) 98765-4321).",
			},
			emptyTitle: "Número de WhatsApp incompleto",
			emptyDesc: "Complete o DDD + número brasileiro com 10 ou 11 dígitos.",
		};
	}

	const suffix = msg.length > 0 ? "?text=" + encodeURIComponent(msg) : "";
	return { valid: true, payload: "https://wa.me/55" + digits + suffix };
}

function buildWifiPayload(fields) {
	const ssid = String(fields.wifiSsid || "").trim();
	const sec = fields.wifiSecurity || "WPA";
	const pass = String(fields.wifiPass || "");
	const hidden = Boolean(fields.wifiHidden);

	if (!ssid) {
		return {
			valid: false,
			error: {
				inputId: "wifiSsidInput",
				errorId: "wifiSsidError",
				message: "Digite o nome exato da rede Wi-Fi (SSID).",
			},
			emptyTitle: "Informe o nome da rede Wi-Fi",
			emptyDesc:
				"Preencha o campo SSID com o nome da rede para gerar a conexão automática.",
		};
	}

	if (sec !== "nopass" && pass.length === 0) {
		return {
			valid: false,
			error: {
				inputId: "wifiPassInput",
				errorId: "wifiPassError",
				message:
					"Informe a senha da rede ou mude a segurança para Aberta (Sem senha).",
			},
			emptyTitle: "Falta a senha da rede Wi-Fi",
			emptyDesc:
				"Digite a senha configurada no roteador ou selecione Segurança: Aberta.",
		};
	}

	const passPart = sec !== "nopass" ? "P:" + escapeWifiField(pass) + ";" : "";
	const hiddenPart = "H:" + (hidden ? "true" : "false") + ";;";
	return {
		valid: true,
		payload:
			"WIFI:T:" +
			sec +
			";S:" +
			escapeWifiField(ssid) +
			";" +
			passPart +
			hiddenPart,
	};
}

function buildVcardNameProp(fullName) {
	const nameParts = fullName.split(/\s+/);
	if (nameParts.length === 1) {
		return escapeVCardField(nameParts[0]) + ";;;;";
	}
	const lastName = nameParts[nameParts.length - 1];
	const firstName = nameParts[0];
	const middleName = nameParts.slice(1, -1).join(" ");
	return (
		escapeVCardField(lastName) +
		";" +
		escapeVCardField(firstName) +
		";" +
		escapeVCardField(middleName) +
		";;"
	);
}

function buildVcardPayload(fields) {
	const fullName = String(fields.vcName || "").trim();
	const org = String(fields.vcOrg || "").trim();
	const title = String(fields.vcTitle || "").trim();
	const tel = String(fields.vcTel || "").trim();
	const email = String(fields.vcEmail || "").trim();
	const site = String(fields.vcUrl || "").trim();

	if (!fullName) {
		return {
			valid: false,
			error: {
				inputId: "vcNameInput",
				errorId: "vcNameError",
				message: "O nome completo é obrigatório no cartão de contato.",
			},
			emptyTitle: "Informe o nome do contato",
			emptyDesc:
				"Preencha ao menos o nome completo para montar o cartão vCard 3.0.",
		};
	}

	if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
		return {
			valid: false,
			error: {
				inputId: "vcEmailInput",
				errorId: "vcEmailError",
				message:
					"Informe um e-mail válido (ex.: nome@empresa.com.br) ou deixe em branco.",
			},
			emptyTitle: "E-mail com formato inválido",
			emptyDesc: "Corrija o endereço de e-mail informado no cartão de contato.",
		};
	}

	const lines = [
		"BEGIN:VCARD",
		"VERSION:3.0",
		"N:" + buildVcardNameProp(fullName),
		"FN:" + escapeVCardField(fullName),
	];
	const optional = [
		["ORG:", org],
		["TITLE:", title],
		["TEL;TYPE=CELL,VOICE:", tel],
		["EMAIL;TYPE=INTERNET:", email],
		["URL:", site],
	];
	for (const [prefix, val] of optional) {
		if (val) lines.push(prefix + escapeVCardField(val));
	}
	lines.push("END:VCARD");
	return { valid: true, payload: lines.join("\r\n") };
}

function buildTextPayload(fields) {
	const rawPlain = String(fields.plainText || "");
	if (rawPlain.trim().length === 0) {
		return {
			valid: false,
			emptyTitle: "Digite o texto do código",
			emptyDesc:
				"Escreva qualquer texto, código interno ou instrução para gravar diretamente nos módulos.",
		};
	}
	return { valid: true, payload: rawPlain };
}

const MODE_BUILDERS = {
	url: buildUrlPayload,
	whatsapp: buildWhatsappPayload,
	wifi: buildWifiPayload,
	vcard: buildVcardPayload,
	text: buildTextPayload,
};

export function buildModePayload(mode, fields) {
	const builder = MODE_BUILDERS[mode];
	if (!builder) {
		return { valid: false, emptyTitle: "Modo inválido", emptyDesc: "" };
	}
	return builder(fields);
}
