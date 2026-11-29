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
    check_offline_list()


# Todo arquivo do app precisa estar na lista do sw.js, senão não funciona
# sem internet. Avisa o que falta (e o que está na lista mas não existe).
def check_offline_list():
    text = (ROOT / 'sw.js').read_text(encoding='utf-8')
    listed = {re.sub(r'\?v=\d+$', '', f) for f in re.findall(r"'\./([^']+)'", text)}
    files = {p.relative_to(ROOT).as_posix() for folder in ('js', 'css', 'img', 'icons')
             for p in (ROOT / folder).rglob('*') if p.is_file()}
    missing = sorted(files - listed)
    gone = sorted(f for f in listed - files if f not in ('index.html', 'manifest.webmanifest'))
    for f in missing:
        print(f'AVISO: {f} não está na lista do sw.js (não vai funcionar sem internet)')
    for f in gone:
        print(f'AVISO: {f} está na lista do sw.js mas não existe (a instalação offline vai falhar)')
    if not missing and not gone:
        print('ok lista offline do sw.js completa')


if __name__ == '__main__':
    main()
