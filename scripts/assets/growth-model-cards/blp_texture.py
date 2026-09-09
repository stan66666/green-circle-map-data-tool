"""Decode BLP1 JPEG raw BGRA channels without CMYK colour conversion."""
import io
import struct

from PIL import Image


def decode_texture(blob: bytes) -> Image.Image:
    if blob[:4] == b'BLP1' and len(blob) < 160:
        raise ValueError('Truncated BLP1 header')
    if blob[:4] != b'BLP1' or struct.unpack_from('<I', blob, 4)[0] != 0:
        with Image.open(io.BytesIO(blob)) as image:
            return image.convert('RGBA')
    alpha, width, height = struct.unpack_from('<III', blob, 8)
    offset = struct.unpack_from('<I', blob, 28)[0]
    length = struct.unpack_from('<I', blob, 92)[0]
    header_length = struct.unpack_from('<I', blob, 156)[0]
    if offset < 160 + header_length or offset + length > len(blob):
        raise ValueError('Invalid BLP1 JPEG mip bounds')
    with Image.open(io.BytesIO(blob[160:160 + header_length] + blob[offset:offset + length])) as image:
        if image.size != (width, height):
            raise ValueError('BLP1 JPEG dimensions differ from header')
        if image.mode == 'CMYK':
            # These are raw B,G,R,A samples, not printing inks. Disable both
            # Pillow's CMYK inversion and its CMYK-to-RGB conversion.
            tile = image.tile[0]
            image.tile = [tile._replace(args=('CMYK', 'CMYK'))]
            image.load()
            b, g, r, a = image.split()
            if not alpha:
                a = Image.new('L', image.size, 255)
            return Image.merge('RGBA', (r, g, b, a))
        if alpha:
            raise ValueError('BLP1 declares alpha but JPEG has no fourth channel')
        r, g, b = image.convert('RGB').split()
        return Image.merge('RGBA', (b, g, r, Image.new('L', image.size, 255)))
