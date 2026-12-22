import Script from "next/script";

// Google Tag Manager for the whole website (container GTM-M9H282PS).
// Loaded once from the root layout so every page gets it. This is the
// standard GTM install: push gtm.start onto dataLayer, then load gtm.js.
// The noscript iframe covers visitors with JavaScript turned off.
// The CSP in next.config.mjs sets no script-src/connect-src/frame-src,
// so googletagmanager.com and google-analytics.com are not blocked.
export const GTM_ID = "GTM-M9H282PS";

export function GoogleTagManagerScript() {
  return (
    <Script id="google-tag-manager" strategy="afterInteractive">
      {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${GTM_ID}');`}
    </Script>
  );
}

export function GoogleTagManagerNoScript() {
  return (
    <noscript>
      <iframe
        src={`https://www.googletagmanager.com/ns.html?id=${GTM_ID}`}
        height="0"
        width="0"
        style={{ display: "none", visibility: "hidden" }}
        title="Google Tag Manager"
      />
    </noscript>
  );
}
