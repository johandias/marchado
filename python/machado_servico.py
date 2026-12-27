#!/usr/bin/env python3
"""
Serviço local opcional do Marchado.

O site funciona inteiro sem ele. Quando este serviço está no ar, a página oferece as contas
que exigem bibliotecas científicas (scipy, statsmodels) e a leitura direta do SQL Server (pyodbc).
Nada é enviado para fora: ouve só em 127.0.0.1 e só atende páginas das origens permitidas.

Para rodar o site e este serviço de uma vez, use o machado.py na pasta de cima: `python3 machado.py`.
Este arquivo é o serviço sozinho, para quem já serve o site de outro jeito.

Uso:
    python3 machado_servico.py                 # porta 8799, sem SQL, para o site em 127.0.0.1:8787 ou localhost:8787
    python3 machado_servico.py --porta 8800
    python3 machado_servico.py --origem http://127.0.0.1:9000   # site em outra porta; pode repetir
    python3 machado_servico.py --aceitar-arquivo                # site aberto direto do disco (file://)
    python3 machado_servico.py --permitir-sql  # habilita /sql; mostra um código para digitar na página

Quem protege o banco de verdade é o usuário da conexão: use um que só tenha permissão de leitura.
A análise da consulta feita aqui é uma segunda barreira, não a primeira.

Pare com Ctrl+C.
"""
import argparse, hmac, importlib, json, math, re, secrets, sys, threading, traceback, unicodedata
from urllib.parse import urlsplit
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

VERSAO = "1.2"
LIMITE_CORPO = 32 * 1024 * 1024
PERMITIR_SQL = False
LANCADOR = False  # True quando quem subiu foi o machado.py, que também serve o site
ORIGENS = {"http://127.0.0.1:8787", "http://localhost:8787"}
SQL_LINHAS, SQL_LINHAS_MAX, SQL_SEGUNDOS = 50000, 200000, 60


class Recusa(Exception):
    """Pedido recusado por regra. A mensagem é escrita aqui e pode ir para a tela."""


class Pareamento:
    """Código mostrado no terminal. Prova que quem pede a consulta está vendo esta máquina, e não só uma página aberta nela."""
    LETRAS = "BCDFGHJKMNPQRSTVWXYZ23456789"
    ERROS = 5

    def __init__(self):
        self.trava = threading.Lock()
        self.novo()

    def novo(self):
        self.codigo = "".join(secrets.choice(self.LETRAS) for _ in range(8))
        self.erros = 0

    def mostrar(self):
        return self.codigo[:4] + "-" + self.codigo[4:]

    def confere(self, dado):
        limpo = re.sub(r"[\s-]", "", str(dado or "")).upper().encode("utf-8")
        with self.trava:
            if hmac.compare_digest(limpo, self.codigo.encode("utf-8")):
                self.erros = 0
                return True
            if limpo:
                self.erros += 1
                if self.erros >= self.ERROS:
                    self.novo()
                    print("Muitas tentativas erradas. Novo código de pareamento: " + self.mostrar(), flush=True)
            return False


PAR = Pareamento()


def tem(nome):
    try:
        return importlib.import_module(nome)
    except Exception:
        return None


def libs():
    out = {}
    for n in ("numpy", "scipy", "pandas", "statsmodels", "sklearn", "pyodbc"):
        m = tem(n)
        out[n] = getattr(m, "__version__", "sim") if m else None
    return out


def numeros(v):
    """Só números finitos; o resto vira None e fica de fora das contas."""
    out = []
    for x in v:
        try:
            f = float(x)
            out.append(f if math.isfinite(f) else None)
        except (TypeError, ValueError):
            out.append(None)
    return out


def prever(corpo):
    """Previsão com statsmodels (SARIMAX) quando existe; senão diz o que falta."""
    y = [x for x in numeros(corpo.get("serie", [])) if x is not None]
    h = max(1, min(120, int(corpo.get("h", 6))))
    m = max(0, min(366, int(corpo.get("sazonalidade", 0) or 0)))
    if len(y) < 8:
        return {"erro": "São %d períodos. A previsão exige pelo menos 8." % len(y)}
    sm = tem("statsmodels.api")
    if sm is None:
        return {"erro": "statsmodels não está instalado nesta máquina.", "instalar": "pip install statsmodels"}
    import numpy as np
    melhor = None
    ordens = [(1, 0, 0), (1, 1, 1), (0, 1, 1), (2, 1, 0)]
    sazonais = [(0, 0, 0, 0)] + ([(1, 0, 0, m), (0, 1, 1, m)] if m > 1 and len(y) >= 2 * m + 4 else [])
    for o in ordens:
        for s in sazonais:
            try:
                mod = sm.tsa.statespace.SARIMAX(np.asarray(y, float), order=o, seasonal_order=s,
                                                enforce_stationarity=False, enforce_invertibility=False)
                res = mod.fit(disp=False)
                if melhor is None or res.aic < melhor[0]:
                    melhor = (res.aic, res, o, s)
            except Exception:
                continue
    if melhor is None:
        return {"erro": "Nenhum modelo convergiu com esta série."}
    aic, res, o, s = melhor
    f = res.get_forecast(steps=h)
    ic = f.conf_int(alpha=0.2)
    return {
        "modelo": "SARIMAX%s%s" % (o, ("x%s" % (s,)) if s[3] else ""),
        "aic": float(aic),
        "valores": [float(v) for v in f.predicted_mean],
        "baixo": [float(r[0]) for r in ic],
        "alto": [float(r[1]) for r in ic],
        "observacao": "Intervalo de 80%. Ajustado por máxima verossimilhança, escolhido pelo menor AIC entre %d combinações." % (len(ordens) * len(sazonais)),
    }


def testes(corpo):
    """Testes que o navegador não traz: normalidade, igualdade de variâncias e ANOVA clássica."""
    sp = tem("scipy.stats")
    if sp is None:
        return {"erro": "scipy não está instalado nesta máquina.", "instalar": "pip install scipy"}
    grupos = [[x for x in numeros(g) if x is not None] for g in corpo.get("grupos", [])]
    grupos = [g for g in grupos if len(g) >= 3]
    if len(grupos) < 2:
        return {"erro": "São precisos pelo menos dois grupos com 3 valores cada."}
    out = {"grupos": len(grupos), "n": sum(len(g) for g in grupos)}
    try:
        H, p = sp.kruskal(*grupos)
        out["kruskal"] = {"H": float(H), "p": float(p)}
    except Exception as e:
        out["kruskal"] = {"erro": str(e)}
    try:
        F, p = sp.f_oneway(*grupos)
        out["anova"] = {"F": float(F), "p": float(p)}
    except Exception as e:
        out["anova"] = {"erro": str(e)}
    try:
        W, p = sp.levene(*grupos)
        out["levene"] = {"W": float(W), "p": float(p), "leitura": "p baixo indica variâncias diferentes entre os grupos"}
    except Exception as e:
        out["levene"] = {"erro": str(e)}
    sh = []
    for g in grupos[:12]:
        if 3 <= len(g) <= 5000:
            try:
                W, p = sp.shapiro(g)
                sh.append({"n": len(g), "W": float(W), "p": float(p)})
            except Exception:
                pass
    if sh:
        out["shapiro"] = sh
        out["leitura_shapiro"] = "p baixo indica que o grupo não segue uma normal; prefira o teste de Kruskal-Wallis."
    return out


PROIBIDAS = set("""INSERT UPDATE DELETE MERGE TRUNCATE INTO DROP ALTER CREATE GRANT REVOKE DENY EXEC EXECUTE CALL
OPENROWSET OPENQUERY OPENDATASOURCE BULK BACKUP RESTORE SHUTDOWN KILL RECONFIGURE DBCC USE DECLARE SET WAITFOR GOTO WHILE IF
BEGIN COMMIT ROLLBACK SAVE TRAN TRANSACTION WRITETEXT UPDATETEXT READTEXT ENABLE DISABLE REVERT SETUSER CHECKPOINT PRINT
RAISERROR THROW RETURN GO CURSOR OPEN FETCH_STATUS LOAD DUMP TABLOCK TABLOCKX UPDLOCK XLOCK HOLDLOCK""".split())


def mascarar(consulta):
    """
    Separa código de texto. Devolve (executar, analisar): a consulta sem comentários, que é a que vai para o banco,
    e a mesma sem o conteúdo de textos e nomes entre colchetes ou aspas, que é a que se confere.
    Mandar a versão sem comentários evita que o banco e esta análise discordem sobre onde um comentário termina.
    """
    executar, analisar, i, n = [], [], 0, len(consulta)
    while i < n:
        c, par = consulta[i], consulta[i:i + 2]
        if par == "--":
            while i < n and consulta[i] not in "\r\n":
                i += 1
            executar.append(" "); analisar.append(" ")
        elif par == "/*":
            nivel, i = 1, i + 2
            while i < n and nivel:
                if consulta[i:i + 2] == "/*":
                    nivel, i = nivel + 1, i + 2
                elif consulta[i:i + 2] == "*/":
                    nivel, i = nivel - 1, i + 2
                else:
                    i += 1
            if nivel:
                raise Recusa("A consulta tem um comentário que não termina.")
            executar.append(" "); analisar.append(" ")
        elif c in "'\"[":
            fecha, j = "]" if c == "[" else c, i + 1
            while True:
                j = consulta.find(fecha, j)
                if j < 0:
                    raise Recusa("A consulta tem aspas ou colchete que não fecha.")
                if consulta[j + 1:j + 2] == fecha:
                    j += 2
                    continue
                break
            executar.append(consulta[i:j + 1])
            analisar.append(" '' " if c == "'" else " [n] ")
            i = j + 1
        else:
            executar.append(c); analisar.append(c)
            i += 1
    return "".join(executar).strip(), "".join(analisar).strip()


def conferir_consulta(consulta):
    """Aceita uma única instrução de leitura. Devolve o texto a executar ou levanta Recusa com o motivo."""
    if not isinstance(consulta, str) or len(consulta) > 200000:
        raise Recusa("Consulta inválida ou longa demais.")
    if "\x00" in consulta:
        raise Recusa("A consulta tem um caractere inválido.")
    executar, analisar = mascarar(consulta)
    for ch in analisar:
        if ord(ch) > 127 and (not ch.isalnum() or unicodedata.normalize("NFKC", ch) != ch):
            raise Recusa("A consulta tem um caractere especial fora de aspas (%s). Digite de novo esse trecho." % unicodedata.name(ch, "sem nome"))
    if analisar.endswith(";"):
        analisar, executar = analisar.rstrip("; \t\r\n"), executar.rstrip("; \t\r\n")
    if ";" in analisar:
        raise Recusa("Só uma instrução por vez: retire o que vem depois do ponto e vírgula.")
    if "{" in analisar or "}" in analisar:
        raise Recusa("Sequências entre chaves não são aceitas na consulta.")
    itens = re.findall(r"[^\W\d][\w@#$]*|[()]|\[n\]|''|[^\s\w]|\d\w*", analisar)
    if not itens or itens[0].upper() not in ("SELECT", "WITH"):
        raise Recusa("Só consultas de leitura: comece com SELECT ou WITH.")
    nivel, selects, antes = 0, 0, ""
    for k, item in enumerate(itens):
        w = item.upper()
        # o SQL Server lê "1DROP" como 1 seguido de DROP
        if item[0].isdigit() and not re.fullmatch(r"[0-9]+|0[xX][0-9a-fA-F]*|[0-9]+[eE][0-9]*", item):
            raise Recusa("Há um número grudado em uma palavra (%s). Separe com espaço." % item[:20])
        if w == "(":
            nivel += 1
        elif w == ")":
            nivel -= 1
        elif w in PROIBIDAS or (w == "NEXT" and itens[k + 1:k + 2] and itens[k + 1].upper() == "VALUE"):
            raise Recusa("A palavra %s não é aceita: aqui só se lê. Se for o nome de uma coluna, escreva entre colchetes." % w)
        elif w == "SELECT" and nivel == 0:
            selects += 1
            if selects > 1 and antes not in ("UNION", "ALL", "EXCEPT", "INTERSECT"):
                raise Recusa("Só uma instrução por vez: há mais de um SELECT solto.")
        antes = w
    return executar


def ler_conexao(texto):
    """Pares da string de conexão. Valor entre chaves pode ter ponto e vírgula dentro."""
    pares = []
    for m in re.finditer(r"\s*([^=;]+?)\s*=\s*(\{(?:[^}]|\}\})*\}|[^;]*)\s*(?:;|$)", texto):
        v = m.group(2).strip()
        pares.append((re.sub(r"\s+", "", m.group(1)).lower(), v[1:-1].replace("}}", "}") if v[:1] == "{" and v[-1:] == "}" else v))
    return pares


def conferir_conexao(texto):
    """Recusa o que faria o driver gravar arquivo ou carregar uma biblioteca escolhida na página, e lista os avisos de transporte."""
    pares = ler_conexao(texto)
    d = dict(reversed(pares))
    for k, v in pares:
        if k in ("savefile", "filedsn", "trace", "tracefile", "translationdll", "querylog_on", "querylogfile", "attachdbfilename"):
            raise Recusa("A string de conexão usa uma opção que não é aceita aqui: %s." % k)
        if k == "driver" and ("/" in v or "\\" in v):
            raise Recusa("Indique o driver pelo nome, não por um caminho de arquivo.")
    avisos, enc = [], d.get("encrypt", "").lower()
    if enc in ("no", "false", "0", "optional"):
        avisos.append("A conexão está com Encrypt=no: senha e dados podem trafegar sem criptografia até o banco. Use Encrypt=yes.")
    elif not enc and "18" not in d.get("driver", ""):
        avisos.append("A string de conexão não diz Encrypt=yes, e drivers antigos não criptografam por padrão. Acrescente Encrypt=yes.")
    if d.get("trustservercertificate", "").lower() in ("yes", "true", "1"):
        avisos.append("A conexão está com TrustServerCertificate=yes: o certificado não é conferido e alguém no caminho pode se passar pelo banco. Use só em rede de teste.")
    return avisos


def limpar(texto, conexao=""):
    """Tira senha e string de conexão de qualquer mensagem que vá para a tela ou para o terminal."""
    texto = str(texto)
    segredos = [v for k, v in ler_conexao(conexao) if k in ("pwd", "password", "accesstoken") and v]
    if conexao:
        segredos.append(conexao)
    for v in sorted(set(segredos), key=len, reverse=True):
        for forma in (v, v.replace("}", "}}")):
            texto = texto.replace(forma, "***")
    return re.sub(r"(?i)\b(pwd|password|accesstoken)\s*=\s*(\{(?:[^}]|\}\})*\}|[^;\s]*)", r"\1=***", texto)[:600]


def valor(v):
    if v is None or isinstance(v, (bool, str)):
        return str(v) if isinstance(v, bool) else v
    if isinstance(v, (int, float)):
        return float(v)
    return v.isoformat() if hasattr(v, "isoformat") else str(v)


def sql(corpo):
    """Consulta um SQL Server pelo pyodbc. Só funciona com --permitir-sql e com o código mostrado no terminal."""
    if not PERMITIR_SQL:
        return {"erro": "O serviço foi iniciado sem --permitir-sql. Reinicie com essa opção para consultar o banco."}
    if not PAR.confere(corpo.get("codigo")):
        return {"erro": "Código de pareamento errado ou ausente. Digite o que aparece na janela do terminal em que o serviço está rodando.", "pareamento": False}
    conexao, consulta = corpo.get("conexao"), corpo.get("consulta")
    if not isinstance(conexao, str) or not isinstance(consulta, str) or not conexao.strip() or not consulta.strip():
        return {"erro": "Informe a string de conexão e a consulta."}
    conexao = conexao.strip()
    try:
        limite = max(1, min(SQL_LINHAS_MAX, int(corpo.get("limite", SQL_LINHAS))))
    except (TypeError, ValueError):
        limite = SQL_LINHAS
    texto = conferir_consulta(consulta)
    avisos = conferir_conexao(conexao)
    pyodbc = tem("pyodbc")
    if pyodbc is None:
        return {"erro": "pyodbc não está instalado nesta máquina.", "instalar": "pip install pyodbc (e o driver ODBC da Microsoft)"}
    cn = None
    try:
        cn = pyodbc.connect(conexao, timeout=15, autocommit=False)
        cn.timeout = SQL_SEGUNDOS
        cur = cn.cursor()
        cur.execute(texto)
        if not cur.description:
            return {"erro": "A consulta não devolveu uma tabela.", "avisos": avisos}
        cols = [d[0] for d in cur.description]
        linhas = [[valor(v) for v in r] for r in cur.fetchmany(limite + 1)]
        return {"colunas": cols, "linhas": linhas[:limite], "cortado": len(linhas) > limite, "avisos": avisos}
    except Exception as e:
        # sem traceback: a mensagem do driver pode repetir a string de conexão
        msg = "%s: %s" % (type(e).__name__, limpar(e, conexao))
        sys.stderr.write("Consulta falhou. %s\n" % msg)
        return {"erro": "O banco recusou a consulta ou a conexão. " + msg, "avisos": avisos}
    finally:
        if cn is not None:
            for fim in (cn.rollback, cn.close):
                try:
                    fim()
                except Exception:
                    pass


def seguro(o):
    """JSON do navegador não aceita NaN nem infinito: viram nulo, que o site mostra como n/d."""
    if isinstance(o, dict):
        return {k: seguro(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [seguro(v) for v in o]
    if isinstance(o, float):
        return o if math.isfinite(o) else None
    return o


ROTAS = {"/prever": prever, "/testes": testes, "/sql": sql}


class Handler(BaseHTTPRequestHandler):
    server_version = "MarchadoLocal/" + VERSAO
    timeout = 60  # conexão parada não prende a linha de execução

    def log_message(self, fmt, *args):
        """Só método, rota e código da resposta: nada do que veio no corpo nem depois da interrogação."""
        rota = re.sub(r"[^\w/.-]", "", getattr(self, "path", "").split("?")[0])[:80]
        sys.stderr.write("%s %s %s\n" % (re.sub(r"\W", "", self.command or "")[:10], rota, args[1] if len(args) > 1 else ""))

    def _porteiro(self, corpo=False):
        """
        Confere quem pede antes de fazer qualquer coisa. Host errado indica um domínio de fora apontado para esta máquina
        (DNS rebinding); origem fora da lista é outra página; e exigir JSON impede o POST simples, que o navegador manda sem perguntar.
        """
        host = [h.strip().lower() for h in self.headers.get_all("Host", [])]
        if len(host) != 1 or host[0] not in ("127.0.0.1:%d" % self.server.server_port, "localhost:%d" % self.server.server_port):
            return self._json(421, {"erro": "Endereço recusado. Use http://127.0.0.1 e a porta do serviço."})
        origem = self.headers.get_all("Origin", [])
        if len(origem) > 1 or (origem and origem[0] not in ORIGENS) or (corpo and not origem):
            return self._json(403, {"erro": "Esta página não está na lista de origens do serviço. Reinicie com --origem e o endereço dela, ou com --aceitar-arquivo se ela foi aberta direto do disco."})
        if corpo and self.headers.get("Content-Type", "").split(";")[0].strip().lower() != "application/json":
            return self._json(415, {"erro": "O corpo precisa ser application/json."})
        return True

    def _cors(self):
        o = self.headers.get("Origin")
        self.send_header("Vary", "Origin")
        if o in ORIGENS:
            self.send_header("Access-Control-Allow-Origin", o)
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            if self.headers.get("Access-Control-Request-Private-Network") == "true":
                self.send_header("Access-Control-Allow-Private-Network", "true")

    def _json(self, codigo, dados):
        corpo = json.dumps(seguro(dados), ensure_ascii=False, allow_nan=False).encode("utf-8")
        self.close_connection = True
        self.send_response(codigo)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(corpo)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self._cors()
        self.end_headers()
        self.wfile.write(corpo)

    def do_OPTIONS(self):
        if self._porteiro() is not True:
            return
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        if self._porteiro() is not True:
            return
        if self.path.split("?")[0] == "/saude":
            return self._json(200, {"ok": True, "servico": "machado", "versao": VERSAO,
                                    "python": sys.version.split()[0], "bibliotecas": libs(),
                                    "sql": PERMITIR_SQL, "pareamento": PERMITIR_SQL, "lancador": LANCADOR, "desligar": True,
                                    "recursos": [n for n, c in (("prever", tem("statsmodels")), ("testes", tem("scipy")), ("sql", PERMITIR_SQL and tem("pyodbc"))) if c]})
        self._json(404, {"erro": "Rota desconhecida. Use /saude, /prever, /testes, /sql ou /desligar."})

    def do_POST(self):
        if self._porteiro(corpo=True) is not True:
            return
        if self.path.split("?")[0] == "/desligar":
            # Só a página do Marchado chega aqui: o porteiro já conferiu Host e origem.
            self._json(200, {"ok": True})
            print("\nDesligado pela página. O serviço de contas parou.", flush=True)
            return threading.Thread(target=self.server.shutdown, daemon=True).start()
        rota = ROTAS.get(self.path.split("?")[0])
        if not rota:
            return self._json(404, {"erro": "Rota desconhecida."})
        tam = self.headers.get("Content-Length", "")
        if not re.fullmatch(r"[0-9]{1,12}", tam):
            return self._json(411, {"erro": "O pedido precisa dizer o tamanho do corpo."})
        if int(tam) > LIMITE_CORPO:
            return self._json(413, {"erro": "Corpo grande demais."})
        try:
            corpo = json.loads(self.rfile.read(int(tam)) or b"{}")
            if not isinstance(corpo, dict):
                raise ValueError
        except ValueError:
            return self._json(400, {"erro": "O corpo não é um JSON válido."})
        try:
            self._json(200, rota(corpo))
        except Recusa as e:
            self._json(200, {"erro": str(e)})
        except Exception as e:
            if rota is sql:  # nada do pedido vai para o terminal
                sys.stderr.write("Falha em /sql: %s\n" % type(e).__name__)
                return self._json(500, {"erro": "O serviço falhou ao preparar a consulta."})
            traceback.print_exc()
            self._json(500, {"erro": "%s: %s" % (type(e).__name__, e)})


def origem_valida(texto):
    """Uma origem exata: esquema, máquina e porta, sem caminho nem curinga."""
    u = urlsplit(texto.strip().rstrip("/"))
    if u.scheme not in ("http", "https") or not u.hostname or u.path or u.query or u.fragment or u.username or "*" in texto:
        raise argparse.ArgumentTypeError("use o endereço completo da página, como http://127.0.0.1:9000")
    return "%s://%s" % (u.scheme, u.netloc.lower())


def main():
    global PERMITIR_SQL
    p = argparse.ArgumentParser(description="Serviço local opcional do Marchado.")
    p.add_argument("--porta", type=int, default=8799)
    p.add_argument("--permitir-sql", action="store_true", help="habilita a rota /sql (consulta de leitura via pyodbc)")
    p.add_argument("--origem", action="append", type=origem_valida, default=[], metavar="URL", help="endereço de página autorizado, além de 127.0.0.1:8787 e localhost:8787; pode repetir")
    p.add_argument("--aceitar-arquivo", action="store_true", help="aceita a página aberta direto do disco (file://). O navegador a identifica só como 'null', igual a outras páginas isoladas, então use apenas se precisar")
    a = p.parse_args()
    PERMITIR_SQL = a.permitir_sql
    ORIGENS.update(a.origem)
    if a.aceitar_arquivo:
        ORIGENS.add("null")
    srv = ThreadingHTTPServer(("127.0.0.1", a.porta), Handler)
    L = libs()
    print("Marchado: serviço local em http://127.0.0.1:%d" % a.porta)
    print("Bibliotecas: " + (", ".join("%s %s" % (k, v) for k, v in L.items() if v) or "nenhuma extra"))
    faltam = [k for k, v in L.items() if not v]
    if faltam:
        print("Ausentes (o site segue sem elas): " + ", ".join(faltam))
    print("SQL Server: " + ("habilitado" if PERMITIR_SQL else "desligado (use --permitir-sql)"))
    if PERMITIR_SQL:
        print("Código de pareamento, para digitar na tela Dados: " + PAR.mostrar())
        print("Use um usuário do banco que só tenha permissão de leitura.")
    print("Páginas aceitas: " + ", ".join(sorted("arquivo aberto do disco" if o == "null" else o for o in ORIGENS)))
    print("Deixe esta janela aberta. Ctrl+C para parar.")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nParado.")


if __name__ == "__main__":
    main()
