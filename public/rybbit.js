(() => {
  const { hostname, pathname, search, hash } = location;
  const site = {"actyl.org":3}[hostname];
  const allowed = "^/(?:$|(?:association|e|p)(?:/|$))";
  if (!site || !new RegExp(allowed).test(pathname) || search || hash) return;
  const script = document.createElement("script");
  script.src = "https://stats.tomjanvier.com/api/script.js?siteId=" + site;
  script.defer = true;
  script.dataset.skipPatterns = JSON.stringify(["re:^(?!" + allowed + ")"]);
  document.head.appendChild(script);
})();
