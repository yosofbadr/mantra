# Quit the test instance the normal way, so Zen writes its session file
# first. A plain kill loses up to 15 s of tab and workspace changes.
import sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
try:
    from mn import session
    session("chrome").cmd("Marionette:Quit", {"flags": ["eAttemptQuit"]})
except Exception as error:
    print("quit.py:", error, file=sys.stderr); sys.exit(1)
