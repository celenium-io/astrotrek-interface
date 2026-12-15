const isShowcase = process.env.NUXT_PUBLIC_SHOWCASE === "true"

export default defineNuxtConfig({
	ssr: !isShowcase,

	modules: ["@pinia/nuxt"],

	app: {
		head: {
			htmlAttrs: {
				lang: "en",
			},
			meta: [
				{ name: "viewport", content: "width=device-width, initial-scale=1, maximum-scale=1" },
				{
					name: "lang",
					content: "en",
				},
			],
			script: [
				{
					src: "https://analytics.ahrefs.com/analytics.js",
					"data-key": "+elFbKRVhrF1UOivXkb4JQ",
					async: true,
				},
			],
			link: [
				{
					id: "favicon",
					rel: "icon",
					type: "image/png",
				},
				{
					rel: "preconnect",
					href: "https://fonts.googleapis.com",
				},
				{
					rel: "preconnect",
					href: "https://fonts.gstatic.com",
					crossorigin: "anonymous",
				},
				{
					rel: "preload",
					as: "style",
					href: "https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;700&display=swap",
					onload: "this.onload=null;this.rel='stylesheet'",
				},
			],
		},
	},

	css: ["@/assets/styles/base.scss", "@/assets/styles/flex.scss", "@/assets/styles/text.scss"],
	devtools: { enabled: true },

	runtimeConfig: {
		public: {
			API_DEV: process.env.API_DEV,
			WSS_DEV: process.env.WSS_DEV,

			SHOWCASE: isShowcase,
		},
	},

	compatibilityDate: "2025-01-27",
})
