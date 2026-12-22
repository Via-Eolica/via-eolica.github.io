"""Remove services tied to the original site's accounts from its pinned HTML."""

import re


def _replace_block(html, start, end, replacement=""):
    first = html.index(start)
    last = html.index(end, first + len(start))
    return html[:first] + replacement + html[last:]


def _remove_maptiler(html):
    html = _replace_block(html, "/* MapTiler's logo", "/* measure tool")
    html = _replace_block(html, "#sug li.mtc{", "#sug[hidden]")
    html = re.sub(r'(?m)^ *(?:--mtlogo-bg:|<a id="mtlogo")[^\n]*\n', "", html)
    html = _replace_block(html, "// MapTiler basemaps", "var map = new maplibregl.Map(")
    html = re.sub(r"(?m)^ +(?:mt_\w+:|\{id: 'mt_\w+'|\w+: +\{layers: \['mt_\w+')[^\n]*\n", "", html)
    html = html.replace(", 'topo', 'winter', 'landscape'", "", 1)
    html = html.replace(", 'mt_topo', 'mt_winter', 'mt_landscape'", "", 1)
    html = _replace_block(html, "    // MapTiler's logo", "    el.style.right")
    html = re.sub(r"(?m)^(  window\.wxScalePlace = place;)[^\n]*", r"\1", html)
    html = _replace_block(
        html, "  // MapTiler's logo", "  var p = document.getElementById('bmpanel');",
        "  if (window.wxScalePlace) window.wxScalePlace();\n",
    )

    # Keep Photon and coordinate search. Use the existing empty results state on failure.
    html = _replace_block(html, "// Photon first;", "function geoGet(")
    html = _replace_block(html, "// a MapTiler find", "var QI = ")
    html = html.replace(", sMT = false;", ";", 1).replace(" sMT = false;", "", 1)
    html = _replace_block(html, ".join('') +\n    // MapTiler's finds", "  SUG.hidden = false;", ".join('');\n")
    html = _replace_block(html, "  function show(fs, mt)", "  geoGet('https://photon.komoot.io/api/")
    html = html.replace(
        ".then(function(d){ geoOk(); show((d && d.features) || [], false); }, function(){ geoFail(); viaMT(); }); }",
        ".then(function(d){ if (my !== sReq) return; sres = (d && d.features) || []; renderSug(); },\n"
        "          function(){ if (my === sReq) hideSug(); }); }",
        1,
    )
    html = re.sub(r"(?m)geoPhoton\(\) \? 250 : 400\); \}\);[^\n]*", "250); });", html, count=1)

    # Retain saved Photon names and show coordinates when reverse geocoding fails.
    html = html.replace(", wxNamesMt = {}", "", 1)
    html = html.replace(" || wxNamesMt[k]", "", 1).replace(" || wxNamesMt[key]", "", 1)
    html = _replace_block(html, "// Photon first, MapTiler", "var wxNameBusy = ")
    html = _replace_block(html, "  function viaMT(){", "  geoGet('https://photon.komoot.io/reverse?")
    html = html.replace(".then(function(d){ geoOk();\n", ".then(function(d){\n", 1)
    return html.replace("}, function(){ geoFail(); viaMT(); });", "}, function(){ put(xy); });", 1)


def _remove_deno_relay(html):
    # Keep the optional layer handlers inert when their required endpoint is absent.
    relay_endpoints = {
        "wxPlnUrl": ("wxSetPlanes",),
        "wxGjUrl": ("wxSetGj",),
        "wxOgnRelay": (),
        "wxWarnUrl": ("wxSetWarn",),
        "wxAirUrl": ("wxSetAirC", "wxSetAirS"),
        "wxActUrl": ("wxSetAct",),
        "wxNotamUrl": ("wxSetNotam",),
    }
    for endpoint, setters in relay_endpoints.items():
        html, count = re.subn(rf"(?m)^window\.{endpoint} = [^\n]*\n", "", html)
        if count != 1:
            raise ValueError(f"Expected one inherited Deno endpoint for {endpoint}")
        for setter in setters:
            start = f"window.{setter} = function(on){{ "
            if html.count(start) != 1:
                raise ValueError(f"Expected one upstream handler for {setter}")
            html = html.replace(start, start.rstrip() + f"\n  if (on && !window.{endpoint}) return;\n  ", 1)

    # These loaders can also be called while their map switches are off.
    html = html.replace("function actFetch(ok){\n", "function actFetch(ok){\n  if (!window.wxActUrl) return;\n", 1)
    html = html.replace("function gjFetch(){\n", "function gjFetch(){\n  if (!window.wxGjUrl) return;\n", 1)
    html = re.sub(r"(?m)^var ognViaRelay = [^\n]*\n", "var ognBusy = false;\n", html)
    return _replace_block(
        html, "  // live.glidernet.org first;", "  .then(function(txt){", "  ognGet(window.wxOgnUrl, 8000)\n"
    )


def remove_inherited_services(html):
    html, count = re.subn(
        r"<!-- Cloudflare Web Analytics -->.*?<!-- End Cloudflare Web Analytics -->\n?", "", html, flags=re.DOTALL
    )
    if count != 1:
        raise ValueError("Expected one inherited Cloudflare analytics beacon")
    html = _remove_maptiler(html)
    html = _remove_deno_relay(html)
    if re.search(r"cloudflareinsights\.com|data-cf-beacon|maptiler\.com|\bMTKEY\b|\.martinovem\.deno\.net", html, re.I):
        raise ValueError("A service tied to the original site's account remains in the page")
    return html
