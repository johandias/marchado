#!/usr/bin/env python3
"""
Inicia o Marchado (site + serviço Python opcional) em um único comando.

Uso:
    python3 machado.py                  # abre o site e o serviço Python local
    python3 machado.py --sem-python     # abre só o site (tudo calculado no navegador)
    python3 machado.py --permitir-sql   # também libera consultas SELECT/WITH ao SQL Server
    python3 machado.py --nao-abrir      # não abre o navegador automaticamente
    python3 machado.py --porta 9000 --porta-python 9001

Ouve apenas em 127.0.0.1. Nada é enviado para fora. Pare com Ctrl+C.
"""
import argparse
import functools
import os
import sys
import threading
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

RAIZ = Path(__file__).resolve().parent


class StaticHandler(SimpleHTTPRequestHandler):
    """Serve os arquivos do Marchado com Cache-Control desativado para uso local."""

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def log_message(self, fmt, *args):
        return


def iniciar_servico_python(porta_site, porta_py, permitir_sql):
    sys.path.insert(0, str(RAIZ / "python"))
    import machado_servico as srv_mod

    srv_mod.PERMITIR_SQL = permitir_sql
    srv_mod.LANCADOR = True
    srv_mod.ORIGENS.update({
        f"http://127.0.0.1:{porta_site}",
        f"http://localhost:{porta_site}",
    })

    srv_py = ThreadingHTTPServer(("127.0.0.1", porta_py), srv_mod.Handler)
    t = threading.Thread(target=srv_py.serve_forever, daemon=True)
    t.start()
    return srv_mod, srv_py


def main():
    p = argparse.ArgumentParser(description="Inicia o Marchado localmente (site + Python opcional).")
    p.add_argument("--porta", type=int, default=8787, help="porta do site (padrão: 8787)")
    p.add_argument("--porta-python", type=int, default=8799, help="porta do serviço Python (padrão: 8799)")
    p.add_argument("--sem-python", action="store_true", help="sobe apenas o site, sem iniciar o serviço Python")
    p.add_argument("--permitir-sql", action="store_true", help="habilita a rota /sql no serviço Python")
    p.add_argument("--nao-abrir", action="store_true", help="não abre o navegador automaticamente")
    args = p.parse_args()

    handler = functools.partial(StaticHandler, directory=str(RAIZ))
    try:
        srv_site = ThreadingHTTPServer(("127.0.0.1", args.porta), handler)
    except OSError as e:
        print(f"Não foi possível abrir o site na porta {args.porta}: {e}")
        print(f"Tente outra porta, por exemplo: python3 machado.py --porta {args.porta + 1}")
        sys.exit(1)

    srv_py = None
    if not args.sem_python:
        try:
            srv_mod, srv_py = iniciar_servico_python(args.porta, args.porta_python, args.permitir_sql)
            L = srv_mod.libs()
            presentes = ", ".join(f"{k} {v}" for k, v in L.items() if v) or "nenhuma extra"
            faltam = [k for k, v in L.items() if not v]
            print(f"Serviço Python: http://127.0.0.1:{args.porta_python}")
            print(f"Bibliotecas: {presentes}")
            if faltam:
                print(f"Ausentes (opcionais): {', '.join(faltam)}")
            if args.permitir_sql:
                print(f"SQL Server habilitado. Código de pareamento: {srv_mod.PAR.mostrar()}")
        except OSError as e:
            print(f"Aviso: serviço Python não iniciou na porta {args.porta_python} ({e}).")
            print("O site vai abrir normalmente, calculando tudo no navegador.")
    else:
        print("Serviço Python: desativado (--sem-python).")

    url = f"http://127.0.0.1:{args.porta}"
    print(f"Marchado aberto em: {url}")
    print("Tudo roda localmente em 127.0.0.1. Pressione Ctrl+C para encerrar.")

    if not args.nao_abrir:
        threading.Timer(0.35, lambda: webbrowser.open(url)).start()

    try:
        srv_site.serve_forever()
    except KeyboardInterrupt:
        print("\nEncerrando Marchado...")
    finally:
        if srv_py is not None:
            srv_py.shutdown()
            srv_py.server_close()
        srv_site.server_close()


if __name__ == "__main__":
    main()
