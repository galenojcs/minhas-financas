"""Atualiza a versão do app em todos os arquivos de uma vez.

Uso:  python versao.py 11

Cada versão usa endereços novos para os arquivos (app.js?v=11, core.js?v=11...).
Assim o navegador nunca junta um arquivo novo com um antigo guardado na memória.
Rode sempre que mudar qualquer arquivo do app, antes de publicar.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).parent


def edit(path, fn):
    p = ROOT / path
    text = p.read_text(encoding='utf-8')
    new = fn(text)
    if new != text:
        p.write_text(new, encoding='utf-8', newline='')
        print('ok', path)


def main():
    if len(sys.argv) != 2 or not sys.argv[1].isdigit():
        sys.exit('Uso: python versao.py <número>, por exemplo: python versao.py 11')
    v = sys.argv[1]

    # Imports entre os módulos: from './core.js' -> from './core.js?v=N'
    imp = re.compile(r"(from '\./[\w-]+\.js)(\?v=\d+)?'")
    for js in sorted((ROOT / 'js').glob('*.js')):
        edit(f'js/{js.name}', lambda t: imp.sub(rf"\1?v={v}'", t))

    # index.html: script e CSS
    edit('index.html', lambda t: re.sub(r'(js/[\w-]+\.js|css/app\.css)(\?v=\d+)?"', rf'\1?v={v}"', t))

    # sw.js: nome do cache e lista de arquivos
    def sw(t):
        t = re.sub(r"const VERSION = 'v\d+';", f"const VERSION = 'v{v}';", t)
        return re.sub(r"('\./(?:js|css)/[\w-]+\.(?:js|css))(\?v=\d+)?'", rf"\1?v={v}'", t)
    edit('sw.js', sw)


if __name__ == '__main__':
    main()
