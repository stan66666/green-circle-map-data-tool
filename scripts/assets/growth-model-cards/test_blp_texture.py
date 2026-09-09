import io
import struct
import unittest

from PIL import Image
from blp_texture import decode_texture


def jpeg_blp(alpha=8):
    # Pillow writes inverted CMYK JPEG samples. The BLP consumer must preserve
    # those raw samples as BGRA, including fully transparent coloured texels.
    image = Image.new('CMYK', (16, 8), (225, 195, 165, 255))
    image.paste((225, 195, 165, 0), (8, 0, 16, 8))
    jpeg = io.BytesIO()
    image.save(jpeg, format='JPEG', quality=100, subsampling=0)
    payload = jpeg.getvalue()
    header = bytearray(160)
    struct.pack_into('<4s6I', header, 0, b'BLP1', 0, alpha, 16, 8, 4, 1)
    struct.pack_into('<I', header, 28, 160)
    struct.pack_into('<I', header, 92, len(payload))
    return bytes(header) + payload


class TextureDecoderTests(unittest.TestCase):
    def test_jpeg_alpha_and_colour_survive_independently(self):
        image = decode_texture(jpeg_blp())
        for point, expected_alpha in [((2, 4), 0), ((13, 4), 255)]:
            actual = image.getpixel(point)
            for value, expected in zip(actual, (90, 60, 30, expected_alpha)):
                self.assertLessEqual(abs(value - expected), 2)

    def test_no_alpha_header_is_opaque(self):
        self.assertEqual(decode_texture(jpeg_blp(0)).getchannel('A').getextrema(), (255, 255))

    def test_truncated_mip_is_rejected(self):
        with self.assertRaises(ValueError):
            decode_texture(jpeg_blp()[:-8])

    def test_other_formats_keep_alpha(self):
        data = io.BytesIO()
        Image.new('RGBA', (2, 2), (17, 23, 41, 83)).save(data, format='PNG')
        self.assertEqual(decode_texture(data.getvalue()).getpixel((0, 0)), (17, 23, 41, 83))


if __name__ == '__main__':
    unittest.main()
