"""Lectura y escritura mínima de Radiance .hdr (RGBE, RLE nuevo) con numpy."""
import numpy as np

def read_hdr(path):
    with open(path, 'rb') as f:
        data = f.read()
    pos = 0
    # Encabezado hasta la línea vacía
    while True:
        end = data.index(b'\n', pos)
        line = data[pos:end]
        pos = end + 1
        if line.strip() == b'':
            break
    end = data.index(b'\n', pos)
    res = data[pos:end].split()
    pos = end + 1
    assert res[0] == b'-Y' and res[2] == b'+X', res
    H, W = int(res[1]), int(res[3])
    buf = np.frombuffer(data, dtype=np.uint8, offset=pos)
    out = np.empty((H, W, 4), dtype=np.uint8)
    p = 0
    for y in range(H):
        if int(buf[p]) == 2 and int(buf[p + 1]) == 2 and (int(buf[p + 2]) << 8 | int(buf[p + 3])) == W and W >= 8:
            p += 4
            for c in range(4):
                x = 0
                row = out[y, :, c]
                while x < W:
                    n = int(buf[p]); p += 1
                    if n > 128:
                        n -= 128
                        row[x:x + n] = buf[p]; p += 1
                    else:
                        row[x:x + n] = buf[p:p + n]; p += n
                    x += n
        else:  # sin RLE
            out[y] = buf[p:p + W * 4].reshape(W, 4); p += W * 4
    e = out[..., 3].astype(np.int32)
    scale = np.where(e > 0, np.ldexp(1.0, e - 136), 0.0).astype(np.float32)
    return out[..., :3].astype(np.float32) * scale[..., None]

def write_hdr(path, img):
    """Escribe RGBE sin RLE (lo lee cualquier lector)."""
    img = np.asarray(img, dtype=np.float32)
    H, W, _ = img.shape
    m = img.max(axis=2)
    mant, ex = np.frexp(m)
    scale = np.where(m > 1e-32, mant * 256.0 / np.maximum(m, 1e-32), 0)
    rgbe = np.zeros((H, W, 4), dtype=np.uint8)
    rgbe[..., :3] = np.clip(img * scale[..., None], 0, 255).astype(np.uint8)
    rgbe[..., 3] = np.where(m > 1e-32, ex + 128, 0).astype(np.uint8)
    with open(path, 'wb') as f:
        f.write(b'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n')
        f.write(f'-Y {H} +X {W}\n'.encode())
        f.write(rgbe.tobytes())

# Tone mapping ACES de three.js (ACESFilmicToneMapping), para que el fondo fotográfico y la casa compartan curva.
_IN = np.array([[0.59719, 0.07600, 0.02840], [0.35458, 0.90834, 0.13383], [0.04823, 0.01566, 0.83777]], dtype=np.float32)
_OUT = np.array([[1.60475, -0.10208, -0.00327], [-0.53108, 1.10813, -0.07276], [-0.07367, -0.00605, 1.07602]], dtype=np.float32)

def aces_three(rgb, exposure=1.0):
    c = rgb * (exposure / 0.6)
    # three usa mat3 por columnas: color = M * color con M = mat3(col0, col1, col2)
    c = c @ _IN
    a = c * (c + 0.0245786) - 0.000090537
    b = c * (0.983729 * c + 0.4329510) + 0.238081
    c = a / b
    c = c @ _OUT
    return np.clip(c, 0, 1)

def srgb_oetf(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)
