import struct, zlib, os

GRID = 24
BG = (255, 232, 240)        # rose très pâle
HEART = (232, 85, 109)      # rose corail

HEART = [
    "0110110",
    "1111111",
    "1111111",
    "1111111",
    "0111110",
    "0011100",
    "0001000",
]

def make_icon(size):
    rows = []
    for y in range(size):
        row = bytearray()
        for x in range(size):
            gx = x * GRID // size
            gy = y * GRID // size
            # coeur centré : grille 7 de large, 7 de haut, offset (8, 9) dans une grille 24
            hx, hy = gx - 8, gy - 9
            on = 0 <= hx < 7 and 0 <= hy < 7 and HEART[hy][hx] == "1"
            color = (232, 85, 109) if on else (255, 232, 240)
            row += bytes(color) + b"\xff"
        rows.append(bytes(row))
    raw = b"".join(b"\x00" + r for r in rows)

    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xffffffff)

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw))
    png += chunk(b"IEND", b"")
    return png

os.makedirs("icons", exist_ok=True)
for s in (192, 512):
    with open(f"icons/icon-{s}.png", "wb") as f:
        f.write(make_icon(s))
print("icônes créées")
