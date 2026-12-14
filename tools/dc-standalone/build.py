#!/usr/bin/env python3
"""Build a standalone index.html from a Claude Design .dc.html artboard.

usage: build.py SRC.dc.html OUT.html [--dev] [--asset /_blob/ID=path.png ...]
"""
import base64, json, mimetypes, re, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent


def main():
    args = sys.argv[1:]
    dev = '--dev' in args
    assets = {}
    pos = []
    i = 0
    while i < len(args):
        a = args[i]
        if a == '--dev':
            pass
        elif a == '--asset':
            k, v = args[i + 1].split('=', 1)
            assets[k] = v
            i += 1
        else:
            pos.append(a)
        i += 1
    src, out = Path(pos[0]), Path(pos[1])
    html = src.read_text(encoding='utf-8')

    title = re.search(r'<title>(.*?)</title>', html, re.S)
    title = title.group(1).strip() if title else 'Design'
    lang = re.search(r'<html[^>]*lang="([^"]+)"', html)
    lang = lang.group(1) if lang else 'ko'

    m = re.search(r'<x-dc>(.*)</x-dc>', html, re.S)
    template = m.group(1)
    st = html.index('<script type="text/x-dc"')
    pm = re.compile(r"<script[^>]*?data-props='([^']*)'[^>]*>", re.S).match(html, st)
    if pm:
        props_json, body_start = pm.group(1), pm.end()
    else:
        props_json, body_start = '{}', html.index('>', st) + 1
    logic = html[body_start:html.rindex('</script>')]

    # default props from data-props
    import html as htmlmod
    meta = json.loads(htmlmod.unescape(props_json))
    defaults = {k: v.get('default') for k, v in meta.items() if not k.startswith('$') and isinstance(v, dict) and 'default' in v}

    for key, path in assets.items():
        p = Path(path)
        mime = mimetypes.guess_type(p.name)[0] or 'application/octet-stream'
        uri = 'data:%s;base64,%s' % (mime, base64.b64encode(p.read_bytes()).decode())
        template = template.replace(key, uri)
        logic = logic.replace(key, uri)

    v = HERE / 'vendor'
    if dev:
        react = (v / 'react.development.js').read_text(encoding='utf-8')
        rdom = (v / 'react-dom.development.js').read_text(encoding='utf-8')
    else:
        react = (v / 'react.production.min.js').read_text(encoding='utf-8')
        rdom = (v / 'react-dom.production.min.js').read_text(encoding='utf-8')
    runtime = (HERE / 'dc-standalone-runtime.js').read_text(encoding='utf-8')

    def safe(js):
        return js.replace('</script', '<\\/script')

    tpl_js = 'window.__DC_TEMPLATE = ' + json.dumps(template, ensure_ascii=False).replace('</', '<\\/') + ';'

    page = f'''<!doctype html>
<html lang="{lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<!-- Standalone build of a Claude Design artboard. React 18 (MIT) is bundled below. -->
<script>{safe(react)}</script>
<script>{safe(rdom)}</script>
<script>{safe(runtime)}</script>
<script>{tpl_js}</script>
</head>
<body>
<div id="dc-root"></div>
<script>{safe(logic)}</script>
<script>
DCStandalone.mount({{
  template: window.__DC_TEMPLATE,
  component: function () {{ return Component; }},
  props: {json.dumps(defaults, ensure_ascii=False)},
  container: document.getElementById('dc-root')
}});
</script>
</body>
</html>
'''
    out.write_text(page, encoding='utf-8')
    print('wrote', out, len(page.encode('utf-8')), 'bytes')


if __name__ == '__main__':
    main()
