"""Print the lines of stdin that Hunspell accepts. python -I spell_batch.py <aff> <dic>."""

import ctypes
import sys

lib = ctypes.CDLL("libhunspell-1.7.so.0")
lib.Hunspell_create.argtypes = [ctypes.c_char_p, ctypes.c_char_p]
lib.Hunspell_create.restype = ctypes.c_void_p
lib.Hunspell_spell.argtypes = [ctypes.c_void_p, ctypes.c_char_p]
handle = lib.Hunspell_create(sys.argv[1].encode(), sys.argv[2].encode())
if not handle:
    sys.exit("Hunspell_create failed")
spell = lib.Hunspell_spell
out = sys.stdout.buffer
for line in sys.stdin.buffer:
    if spell(handle, line.rstrip(b"\n")):
        out.write(line)
