import struct, zlib, os

def make_icon(size):
    bg = (243, 222, 190)        # sable
    sun = (222, 145, 89)        # terracotta
    stone_dark = (75, 74, 69)   # charbon
    sage = (142, 159, 115)      # vert sauge
    cream = (250, 240, 220)     # crème

    def in_ellipse(x, y, cx, cy, rx, ry):
        dx = (x - cx) / rx
        dy = (y - cy) / ry
        return dx * dx + dy * dy <= 1.0

    shapes = [
        (sun,        0.16, 0.16, 0.11, 0.11),
        (stone_dark, 0.50, 0.74, 0.30, 0.14),
        (sage,       0.50, 0.57, 0.22, 0.11),
        (cream,      0.50, 0.44, 0.14, 0.09),
    ]

    rows = []
    for y in range(size):
        row = bytearray()
        for x in range(size):
            nx, ny = x / size, y / size
            color = bg
            for c, cx, cy, rx, ry in shapes:
                if in_ellipse(nx, ny, cx, cy, rx, ry):
                    color = c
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
print("icônes zen créées")
