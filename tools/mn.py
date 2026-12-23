# Minimal Marionette client for the Mantra test profile (localhost only).
import json, os, socket, sys
PORT = int(os.environ.get("MANTRA_PORT", 2828))
class M:
    def __init__(self, port=PORT):
        self.s = socket.create_connection(("127.0.0.1", port)); self.id = 0; self.read()
    def read(self):
        buf = b""
        while b":" not in buf: buf += self.receive(1)
        n, rest = buf.split(b":", 1); n = int(n)
        while len(rest) < n: rest += self.receive(n - len(rest))
        return json.loads(rest)
    def receive(self, n):
        data = self.s.recv(n)
        if not data: raise ConnectionError("Zen closed the connection")
        return data
    def cmd(self, name, params=None):
        self.id += 1
        data = json.dumps([0, self.id, name, params or {}]).encode()
        self.s.sendall(str(len(data)).encode() + b":" + data)
        r = self.read()
        if r[2]: raise RuntimeError(r[2])
        return r[3]
def session(context="chrome"):
    m = M(); m.cmd("WebDriver:NewSession", {"capabilities": {"alwaysMatch": {"moz:debuggerAddress": False}}})
    m.cmd("Marionette:SetContext", {"value": context}); return m
if __name__ == "__main__":
    m = session(sys.argv[2] if len(sys.argv) > 2 else "chrome")
    print(json.dumps(m.cmd("WebDriver:ExecuteAsyncScript" if "resolve(" in sys.argv[1] else "WebDriver:ExecuteScript",
        {"script": sys.argv[1] if "resolve(" not in sys.argv[1] else "const resolve = arguments[arguments.length-1];" + sys.argv[1], "args": []}), indent=1))
