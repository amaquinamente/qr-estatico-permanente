export function initThemePolarity() {
	const STORAGE_KEY = "qr_estatico_theme_pref";
	let saved = "system";
	try {
		const s = localStorage.getItem(STORAGE_KEY);
		if (s === "light" || s === "dark" || s === "system") saved = s;
	} catch {
		/* ignore storage restriction */
	}

	const mql = window.matchMedia
		? window.matchMedia("(prefers-color-scheme: dark)")
		: null;

	function applyTheme(pref) {
		const effective =
			pref === "system" ? (mql && mql.matches ? "dark" : "light") : pref;
		document.documentElement.setAttribute("data-theme", effective);
		document.querySelectorAll(".theme-btn").forEach((btn) => {
			btn.setAttribute(
				"aria-pressed",
				btn.getAttribute("data-theme-opt") === pref ? "true" : "false",
			);
		});
	}

	applyTheme(saved);

	document.querySelectorAll(".theme-btn").forEach((btn) => {
		btn.addEventListener("click", () => {
			saved = btn.getAttribute("data-theme-opt");
			try {
				localStorage.setItem(STORAGE_KEY, saved);
			} catch {
				/* ignore */
			}
			applyTheme(saved);
		});
	});

	if (mql) {
		const onSystemChange = () => {
			if (saved === "system") applyTheme("system");
		};
		if (mql.addEventListener) mql.addEventListener("change", onSystemChange);
		else if (mql.addListener) mql.addListener(onSystemChange);
	}
}
