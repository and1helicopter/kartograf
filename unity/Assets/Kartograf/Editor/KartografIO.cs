// Картограф → Unity: reading the export (a ZIP or an unpacked folder) and its PNG masks.
// Self-contained on purpose: no System.IO.Compression.ZipArchive (not referenced under the .NET Framework profile)
// and no Texture2D.LoadImage (it converts 16-bit and grey PNGs differently between Unity versions).
using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Text;

namespace Kartograf.UnityImport
{
    public interface IKSource
    {
        IEnumerable<string> Names { get; }
        bool Has(string name);
        long Size(string name);   // bytes, known before anything is read
        byte[] Read(string name);
    }

    public sealed class FolderSource : IKSource
    {
        readonly string root;
        readonly HashSet<string> names = new HashSet<string>();

        public FolderSource(string root)
        {
            this.root = root.TrimEnd('/', '\\');
            foreach (var f in Directory.GetFiles(this.root, "*", SearchOption.AllDirectories))
                names.Add(f.Substring(this.root.Length).TrimStart('/', '\\').Replace('\\', '/'));
        }

        public IEnumerable<string> Names { get { return names; } }
        public bool Has(string name) { return names.Contains(name); }
        public long Size(string name) { return new FileInfo(PathOf(name)).Length; }
        public byte[] Read(string name) { return File.ReadAllBytes(PathOf(name)); }
        string PathOf(string name) { return Path.Combine(root, name.Replace('/', Path.DirectorySeparatorChar)); }
    }

    public sealed class ZipSource : IKSource
    {
        struct Entry { public int method; public long comp, size, offset; }

        readonly byte[] buf;
        readonly Dictionary<string, Entry> map = new Dictionary<string, Entry>();

        public ZipSource(string path)
        {
            buf = File.ReadAllBytes(path);
            int eocd = -1;
            for (int i = buf.Length - 22; i >= Math.Max(0, buf.Length - 65557); i--)
                if (U32(i) == 0x06054b50) { eocd = i; break; }
            if (eocd < 0) throw new InvalidDataException(KL.T("Файл не похож на ZIP-архив: ", "The file does not look like a ZIP archive: ") + path);
            int count = U16(eocd + 10);
            long p = U32(eocd + 16);
            for (int k = 0; k < count; k++)
            {
                if (U32(p) != 0x02014b50) throw new InvalidDataException(KL.T("ZIP повреждён (оглавление).", "The ZIP is damaged (its directory)."));
                int method = U16(p + 10);
                long comp = U32(p + 20), size = U32(p + 24);
                int nl = U16(p + 28), el = U16(p + 30), cl = U16(p + 32);
                long off = U32(p + 42);
                string name = Encoding.UTF8.GetString(buf, (int)p + 46, nl).Replace('\\', '/');
                if (!name.EndsWith("/")) map[name] = new Entry { method = method, comp = comp, size = size, offset = off };
                p += 46 + nl + el + cl;
            }
        }

        uint U32(long o) { return (uint)(buf[o] | (buf[o + 1] << 8) | (buf[o + 2] << 16) | (buf[o + 3] << 24)); }
        int U16(long o) { return buf[o] | (buf[o + 1] << 8); }

        public IEnumerable<string> Names { get { return map.Keys; } }
        public bool Has(string name) { return map.ContainsKey(name); }
        public long Size(string name) { return map[name].size; }

        public byte[] Read(string name)
        {
            Entry e;
            if (!map.TryGetValue(name, out e)) throw new FileNotFoundException(KL.T("В архиве нет файла ", "The archive has no file ") + name);
            long o = e.offset;
            if (U32(o) != 0x04034b50) throw new InvalidDataException(KL.T("ZIP повреждён: ", "The ZIP is damaged: ") + name);
            long start = o + 30 + U16(o + 26) + U16(o + 28);
            // a damaged entry must not ask for more memory than its data can fill: deflate packs at most 1032 to 1
            long most = e.method == 0 ? e.comp : e.comp * 1032 + 1024;
            if (start + e.comp > buf.Length || e.size > most || e.size > int.MaxValue) throw new InvalidDataException(KL.T("ZIP повреждён: ", "The ZIP is damaged: ") + name);
            var r = new byte[e.size];
            if (e.method == 0) { Buffer.BlockCopy(buf, (int)start, r, 0, (int)e.size); return r; }
            if (e.method != 8) throw new NotSupportedException(KL.T("Неизвестное сжатие в ZIP: ", "Unknown compression in the ZIP: ") + e.method);
            using (var ms = new MemoryStream(buf, (int)start, (int)e.comp))
            using (var ds = new DeflateStream(ms, CompressionMode.Decompress))
                ReadFully(ds, r);
            return r;
        }

        internal static void ReadFully(Stream s, byte[] r)
        {
            int read = 0;
            while (read < r.Length) { int n = s.Read(r, read, r.Length - read); if (n <= 0) break; read += n; }
            if (read < r.Length) throw new InvalidDataException(KL.T("Данные обрезаны.", "The data is cut short."));
        }
    }

    /// <summary>8-bit view of a PNG: grey, RGB or RGBA (16-bit samples keep their high byte).</summary>
    public sealed class Mask
    {
        public int width, height, channels;
        public byte[] data;

        /// <summary>Full 16-bit samples of a grey 16-bit PNG (the tiled heightmaps).</summary>
        public static ushort[] Png16(byte[] png, out int w, out int h)
        {
            int ch, sb; var lines = Unfilter(png, out w, out h, out ch, out sb);
            if (ch != 1 || sb != 2) throw new InvalidDataException(KL.T("Ожидался серый 16-битный PNG.", "A grey 16-bit PNG was expected."));
            var v = new ushort[w * h];
            for (int i = 0; i < v.Length; i++) v[i] = (ushort)((lines[2 * i] << 8) | lines[2 * i + 1]);
            return v;
        }

        public static Mask FromPng(byte[] png)
        {
            int w, h, ch, sb; var lines = Unfilter(png, out w, out h, out ch, out sb);
            var m = new Mask { width = w, height = h, channels = ch, data = new byte[w * h * ch] };
            if (sb == 1) Buffer.BlockCopy(lines, 0, m.data, 0, m.data.Length);
            else for (int i = 0; i < m.data.Length; i++) m.data[i] = lines[i * 2]; // high byte for 16-bit
            return m;
        }

        // decoded, unfiltered rows back to back (w * channels * bytesPerSample per row)
        static byte[] Unfilter(byte[] png, out int w, out int h, out int ch, out int sb)
        {
            if (png.Length < 33 || png[0] != 0x89 || png[1] != 0x50 || png[2] != 0x4E || png[3] != 0x47) throw new InvalidDataException(KL.T("Это не PNG.", "This is not a PNG."));
            int p = 8, colorType = 0, depth = 8, interlace = 0; w = 0; h = 0;
            var idat = new MemoryStream();
            while (p + 8 <= png.Length)
            {
                int len = (png[p] << 24) | (png[p + 1] << 16) | (png[p + 2] << 8) | png[p + 3];
                string type = Encoding.ASCII.GetString(png, p + 4, 4);
                int d = p + 8;
                if (type == "IHDR")
                {
                    w = (png[d] << 24) | (png[d + 1] << 16) | (png[d + 2] << 8) | png[d + 3];
                    h = (png[d + 4] << 24) | (png[d + 5] << 16) | (png[d + 6] << 8) | png[d + 7];
                    depth = png[d + 8]; colorType = png[d + 9]; interlace = png[d + 12];
                }
                else if (type == "IDAT") idat.Write(png, d, len);
                else if (type == "IEND") break;
                p = d + len + 4;
            }
            if (interlace != 0) throw new NotSupportedException(KL.T("Чересстрочный PNG не поддерживается.", "An interlaced PNG is not supported."));
            switch (colorType)
            {
                case 0: ch = 1; break;
                case 2: ch = 3; break;
                case 4: ch = 2; break;
                case 6: ch = 4; break;
                default: throw new NotSupportedException(KL.T("PNG с палитрой не поддерживается.", "A PNG with a palette is not supported."));
            }
            if (depth != 8 && depth != 16) throw new NotSupportedException(KL.T("Глубина PNG ", "A PNG depth of ") + depth + KL.T(" бит не поддерживается.", " bits is not supported."));
            sb = depth / 8; int bpp = ch * sb, stride = w * bpp;
            var raw = new byte[(stride + 1) * h];
            var z = idat.ToArray();
            using (var ms = new MemoryStream(z, 2, z.Length - 2)) // skip the zlib header
            using (var ds = new DeflateStream(ms, CompressionMode.Decompress))
                ZipSource.ReadFully(ds, raw);
            var line = new byte[stride];
            var prev = new byte[stride];
            var outRows = new byte[stride * h];
            for (int y = 0; y < h; y++)
            {
                int f = raw[y * (stride + 1)], src = y * (stride + 1) + 1;
                for (int x = 0; x < stride; x++)
                {
                    int a = x >= bpp ? line[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0, v = raw[src + x];
                    switch (f)
                    {
                        case 1: v += a; break;
                        case 2: v += b; break;
                        case 3: v += (a + b) >> 1; break;
                        case 4: v += Paeth(a, b, c); break;
                    }
                    line[x] = (byte)v;
                }
                Buffer.BlockCopy(line, 0, outRows, y * stride, stride);
                var t = prev; prev = line; line = t;
            }
            return outRows;
        }

        static int Paeth(int a, int b, int c)
        {
            int p = a + b - c, pa = Math.Abs(p - a), pb = Math.Abs(p - b), pc = Math.Abs(p - c);
            return pa <= pb && pa <= pc ? a : (pb <= pc ? b : c);
        }

        /// <summary>Bilinear sample in pixel coordinates (pixel centres at integers), result 0..1.</summary>
        /// <summary>The value of the nearest pixel (0..255): index masks such as zone numbers must not blend across an edge.</summary>
        public int Nearest(float fx, float fy, int c)
        {
            int x = Math.Min(width - 1, Math.Max(0, (int)Math.Round(fx))), y = Math.Min(height - 1, Math.Max(0, (int)Math.Round(fy)));
            return data[(y * width + x) * channels + c];
        }

        public float At(float fx, float fy, int c)
        {
            if (fx < 0) fx = 0; else if (fx > width - 1) fx = width - 1;
            if (fy < 0) fy = 0; else if (fy > height - 1) fy = height - 1;
            int x0 = (int)fx, y0 = (int)fy, x1 = x0 + 1 < width ? x0 + 1 : x0, y1 = y0 + 1 < height ? y0 + 1 : y0;
            float tx = fx - x0, ty = fy - y0;
            float a = data[(y0 * width + x0) * channels + c], b = data[(y0 * width + x1) * channels + c];
            float d = data[(y1 * width + x0) * channels + c], e = data[(y1 * width + x1) * channels + c];
            return ((a + (b - a) * tx) * (1 - ty) + (d + (e - d) * tx) * ty) / 255f;
        }

        public int Max(int c, int step)
        {
            int mx = 0;
            for (int y = 0; y < height; y += step) for (int x = 0; x < width; x += step) { int v = data[(y * width + x) * channels + c]; if (v > mx) mx = v; }
            return mx;
        }
    }
}
