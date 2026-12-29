// Build-time utility. The Windows Framework compiler can build this without an SDK.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;

internal static class Pack
{
    // Publishing from a source checkout must never sweep up .git, tests or personal files.
    private static readonly string[] WebDirectories = { "app", "assets", "icons", "ocr", "vendor", "licenses", "notices" };
    private static readonly string[] RootFiles = {
        "index.html", "manifest.webmanifest", "favicon.svg", "favicon.ico", "favicon.png",
        "LICENSE", "LICENSE.txt", "LICENSE.md", "NOTICE", "NOTICE.txt", "THIRD_PARTY_NOTICES.md"
    };
    private static readonly SortedDictionary<string, string> Files = new SortedDictionary<string, string>(StringComparer.Ordinal);
    private static readonly StringBuilder Checksums = new StringBuilder();

    private static int Main(string[] args)
    {
        try
        {
            string site = args[0];
            BuildIcon(args[1]);
            if (!File.Exists(Path.Combine(site, "index.html"))) throw new IOException("Missing index.html in " + site);
            foreach (string file in RootFiles)
                if (File.Exists(Path.Combine(site, file))) AddFile(site, file);
            foreach (string directory in WebDirectories)
                if (Directory.Exists(Path.Combine(site, directory))) Scan(site, directory);

            using (ZipArchive sdk = ZipFile.OpenRead(args[2]))
            using (ZipArchive package = ZipFile.Open("Bundle.zip", ZipArchiveMode.Create))
            {
                const string managed = "lib/net462/Microsoft.Web.WebView2.";
                foreach (string name in new string[] { "Core.dll", "WinForms.dll" })
                {
                    string dll = "Microsoft.Web.WebView2." + name;
                    sdk.GetEntry(managed + name).ExtractToFile(dll);
                    AddEntry(package, "sdk/" + dll, File.ReadAllBytes(dll), false);
                }
                AddSdk(package, sdk, "runtimes/win-x64/native/WebView2Loader.dll", "WebView2Loader.dll");
                AddSdk(package, sdk, "LICENSE.txt", "licenses/WebView2-LICENSE.txt");
                AddSdk(package, sdk, "NOTICE.txt", "licenses/WebView2-NOTICE.txt");
                foreach (KeyValuePair<string, string> item in Files)
                    AddEntry(package, "site/" + item.Key, File.ReadAllBytes(item.Value));
                AddEntry(package, "checksums", Encoding.UTF8.GetBytes(Checksums.ToString()), false);
            }
            string key = Digest(File.ReadAllBytes("Bundle.zip")).Substring(0, 24);
            Version version = Version.Parse(args[3]);
            File.WriteAllText("Version.cs", String.Format(CultureInfo.InvariantCulture,
                "using System.Reflection;\n" +
                "[assembly: AssemblyVersion(\"{0}.0\")]\n" +
                "[assembly: AssemblyFileVersion(\"{0}.0\")]\n" +
                "[assembly: AssemblyInformationalVersion(\"{0}\")]\n" +
                "namespace Snipdew {{ internal static class Build {{ internal const string Id = \"{1}\"; }} }}\n",
                version, key), new UTF8Encoding(false));
            Console.WriteLine("Packed {0} site resources. Bundle {1}", Files.Count, key);
            return 0;
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine(ex.Message);
            return 1;
        }
    }

    private static void Scan(string site, string relative)
    {
        string path = Path.Combine(site, relative);
        RejectLink(path);
        foreach (string file in Directory.EnumerateFileSystemEntries(path))
        {
            string name = Path.GetFileName(file);
            if (name.StartsWith(".", StringComparison.Ordinal) || name == "node_modules") continue;
            string item = Path.Combine(relative, name);
            if (Directory.Exists(file)) Scan(site, item);
            else AddFile(site, item);
        }
    }

    private static void AddFile(string site, string relative)
    {
        string file = Path.Combine(site, relative);
        RejectLink(file);
        Files.Add(relative.Replace('\\', '/'), file);
    }

    private static void RejectLink(string path)
    {
        if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
            throw new IOException("Cannot include a link or junction in the package: " + path);
    }

    private static string Digest(byte[] bytes)
    {
        using (SHA256 sha = SHA256.Create())
            return BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-", "").ToLowerInvariant();
    }

    private static void AddSdk(ZipArchive package, ZipArchive sdk, string source, string name)
    {
        using (Stream input = sdk.GetEntry(source).Open())
        using (MemoryStream content = new MemoryStream())
        {
            input.CopyTo(content);
            AddEntry(package, name, content.ToArray());
        }
    }

    private static void AddEntry(ZipArchive package, string name, byte[] bytes, bool unpack = true)
    {
        ZipArchiveEntry entry = package.CreateEntry(name, CompressionLevel.Optimal);
        entry.LastWriteTime = new DateTimeOffset(2000, 1, 1, 0, 0, 0, TimeSpan.Zero);
        using (Stream output = entry.Open()) output.Write(bytes, 0, bytes.Length);
        if (unpack) Checksums.Append(Digest(bytes)).Append('\t').Append(name).Append('\n');
    }

    private static void BuildIcon(string file)
    {
        int[] sizes = { 16, 20, 24, 32, 40, 48, 64, 96, 128, 256 };
        List<byte[]> images = new List<byte[]>();
        using (Image source = Image.FromFile(file))
        using (ImageAttributes attrs = new ImageAttributes())
        {
            if (source.Width != source.Height || source.Width < 256)
                throw new ArgumentException("Use a square PNG icon of at least 256 pixels.");
            attrs.SetWrapMode(WrapMode.TileFlipXY);
            foreach (int size in sizes)
            using (Bitmap bitmap = new Bitmap(size, size, PixelFormat.Format32bppArgb))
            using (Graphics canvas = Graphics.FromImage(bitmap))
            using (MemoryStream bytes = new MemoryStream())
            {
                canvas.CompositingMode = CompositingMode.SourceCopy;
                canvas.InterpolationMode = InterpolationMode.HighQualityBicubic;
                canvas.PixelOffsetMode = PixelOffsetMode.HighQuality;
                canvas.DrawImage(source, new Rectangle(0, 0, size, size), 0, 0, source.Width, source.Height, GraphicsUnit.Pixel, attrs);
                // WinForms on .NET Framework still expects small ICO frames in DIB format.
                if (size <= 48) WriteDib(bitmap, bytes);
                else bitmap.Save(bytes, ImageFormat.Png);
                if (size == 256) File.WriteAllBytes("Splash.png", bytes.ToArray());
                images.Add(bytes.ToArray());
            }
        }
        using (BinaryWriter writer = new BinaryWriter(File.Create("Snipdew.ico")))
        {
            writer.Write((ushort)0);
            writer.Write((ushort)1);
            writer.Write((ushort)sizes.Length);
            int offset = 6 + 16 * sizes.Length;
            for (int i = 0; i < sizes.Length; i++)
            {
                writer.Write((byte)(sizes[i] % 256));
                writer.Write((byte)(sizes[i] % 256));
                writer.Write((ushort)0);
                writer.Write((ushort)1);
                writer.Write((ushort)32);
                writer.Write(images[i].Length);
                writer.Write(offset);
                offset += images[i].Length;
            }
            foreach (byte[] image in images) writer.Write(image);
        }
    }

    private static void WriteDib(Bitmap image, Stream bytes)
    {
        int size = image.Width;
        int stride = ((size + 31) / 32) * 4;
        byte[] mask = new byte[size * stride];
        using (BinaryWriter writer = new BinaryWriter(bytes, Encoding.UTF8, true))
        {
            writer.Write(40);
            writer.Write(size);
            writer.Write(size * 2);
            writer.Write((ushort)1);
            writer.Write((ushort)32);
            writer.Write(0);
            writer.Write(size * size * 4);
            writer.Write(new byte[16]);
            for (int y = 0; y < size; y++)
            for (int x = 0; x < size; x++)
            {
                Color pixel = image.GetPixel(x, size - y - 1);
                writer.Write(pixel.ToArgb());
                if (pixel.A == 0) mask[y * stride + x / 8] |= (byte)(128 >> (x % 8));
            }
            writer.Write(mask);
        }
    }
}
